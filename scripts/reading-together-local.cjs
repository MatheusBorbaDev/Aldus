// Leitura em conjunto (30/11/2026, tarefa 8): servidor LOCAL para as contas de teste. O banco é o PostgreSQL em memória (PGlite) com as
// migrations reais; Auth e a API REST são simulados aqui. Não recebe endereço nem chave: não há como criar contas no projeto remoto.
// As contas nascem em `createAccounts` e saem em `removeAccounts`, que confere todas as colunas do banco.
const assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');

const BASE = ['20261117120000_account_deletion', '20261129120000_account_moderation', '202610130001_community_foundation', '20261112120000_community_social_graph',
  '20261116120000_community_clubs_forums', '20261130180000_community_moderation', '20261214120000_community_latest_messages'];
const READING_TOGETHER = '20261201120000_community_reading_together';
const migration = (db, name) => db.exec(fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8'));

/** `readingTogether: false` deixa o servidor como está no ar, sem a migration nova. */
async function localServer({ readingTogether = true } = {}) {
  const f = await fixture({ quota: true }), { db, ids } = f;
  for (const name of BASE) await migration(db, name);
  if (readingTogether) await migration(db, READING_TOGETHER);
  await db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, ids.owner]);
  await db.query("update public.profiles set username = 'admin_ficticio' where id = $1", [ids.owner]);

  // Uma operação por vez: o papel (RLS) é da conexão.
  let queue = Promise.resolve();
  const locked = task => { const current = queue.then(task); queue = current.catch(() => {}); return current; };
  const raw = (sql, args = []) => locked(async () => { await db.exec('reset role'); return (await db.query(sql, args)).rows; });
  const passwords = new Map([[f.ownerEmail, { id: ids.owner, password: crypto.randomUUID() }]]);

  const TEST_ACCOUNTS = [['a', 'leitor.a@teste.local', 'leitor_a'], ['b', 'leitor.b@teste.local', 'leitor_b']];
  /** As duas contas artificiais, com senha aleatória que só existe na memória deste processo. */
  async function createAccounts() {
    const accounts = {};
    for (const [key, email, username] of TEST_ACCOUNTS) {
      const id = crypto.randomUUID(), password = crypto.randomUUID();
      await raw('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [id, email]);
      await raw("insert into auth.sessions(id,user_id,aal) values($1,$1,'aal1')", [id]);
      await raw('update public.profiles set username=$2 where id=$1', [id, username]);
      assert.equal((await raw('select username from public.profiles where id=$1', [id]))[0]?.username, username, 'o perfil nasce pelo gatilho real');
      passwords.set(email, { id, password }); accounts[key] = { id, email, username, password };
    }
    return accounts;
  }

  /** Onde cada valor ainda aparece, em qualquer tabela e coluna do banco. */
  async function leftovers(values) {
    const columns = await raw(`select n.nspname as schema, t.relname as tbl, a.attname as col from pg_class t join pg_namespace n on n.oid = t.relnamespace
      join pg_attribute a on a.attrelid = t.oid where t.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%'`);
    const found = [];
    for (const { schema, tbl, col } of columns) {
      const quote = name => '"' + name.replace(/"/g, '""') + '"';
      const rows = await raw(`select count(*)::int as n from ${quote(schema)}.${quote(tbl)} t where exists (select 1 from unnest($1::text[]) v where strpos(t.${quote(col)}::text, v) > 0)`, [values]);
      if (rows[0].n) found.push(`${schema}.${tbl}.${col}`);
    }
    return found;
  }

  /** Apaga as contas (o resto sai em cascata, como na exclusão real) e prova que nada delas ficou. */
  async function removeAccounts(accounts) {
    const people = Object.values(accounts), list = people.map(person => person.id);
    const owned = async () => (await raw(`select id::text from public.community_clubs where owner_id = any($1::uuid[]) union select id::text from public.community_threads where author_id = any($1::uuid[])
      union select id::text from public.community_posts where author_id = any($1::uuid[]) union select id::text from public.community_club_comments where author_id = any($1::uuid[])`, [list])).map(row => row.id);
    const content = await owned(), values = [...list, ...people.flatMap(person => [person.email, person.username]), ...content];
    assert.ok((await leftovers(values)).length, 'a busca precisa encontrar os dados antes de apagar');
    for (const person of people) {
      await raw('delete from auth.mfa_factors where user_id=$1', [person.id]); await raw('delete from auth.sessions where user_id=$1', [person.id]);
      await raw('delete from auth.users where id=$1', [person.id]); passwords.delete(person.email);
    }
    const found = await leftovers(values);
    assert.deepEqual(found, [], 'sobraram dados das contas de teste');
    return { accounts: list.length, content: content.length };
  }

  // ===== API simulada: o mesmo formato do Supabase, sobre o banco local e as permissões reais =====
  const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const user = (id, email) => ({ id, aud: 'authenticated', role: 'authenticated', email, email_confirmed_at: new Date().toISOString(), created_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors: id === ids.owner ? [{ id, factor_type: 'totp', status: 'verified' }] : [] });
  const tokens = new Map();
  const signed = (id, email) => {
    const exp = Math.floor(Date.now() / 1000) + 86400, admin = id === ids.owner;
    const token = [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: id, email, session_id: id, aal: admin ? 'aal2' : 'aal1', role: 'authenticated', exp }), crypto.randomBytes(24).toString('base64url')].join('.');
    tokens.set(token, { id, email });
    return { access_token: token, refresh_token: crypto.randomUUID(), token_type: 'bearer', expires_in: 86400, expires_at: exp, user: user(id, email) };
  };
  /** Responde a um pedido do app: `{ status, body }`. Só aceita o token exato que este servidor entregou. */
  async function handle({ method, url, headers, body }) {
    const where = new URL(url), json = () => { try { return JSON.parse(body || '{}'); } catch { return {}; } };
    if (where.pathname === '/auth/v1/token' && where.searchParams.get('grant_type') === 'password') {
      const { email, password } = json(), found = passwords.get(email);
      return found && found.password === password ? { status: 200, body: signed(found.id, email) } : { status: 400, body: { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
    }
    const who = tokens.get((headers.authorization ?? '').replace(/^Bearer /, ''));
    if (where.pathname === '/auth/v1/user') return who ? { status: 200, body: user(who.id, who.email) } : { status: 401, body: { code: 'bad_jwt', msg: 'invalid JWT' } };
    if (where.pathname === '/auth/v1/logout') return { status: 204, body: null };
    if (!who || !passwords.has(who.email)) return { status: 401, body: { code: 'PGRST301', message: 'JWT inválido' } };
    const name = where.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1], table = where.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1];
    return locked(async () => {
      try {
        await db.exec('reset role');
        if (name) {
          const fn = (await db.query("select p.proretset, p.prorettype::regtype::text as type from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1", [name])).rows[0];
          if (!fn) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${name} in the schema cache` } };
          const args = json(), keys = Object.keys(args); assert.ok(keys.every(key => /^p_[a-z_]+$/.test(key)), 'parâmetros');
          await f.as(who.id, who.id === ids.owner);
          const rows = (await db.query(`select * from public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')})`, keys.map(key => args[key] && typeof args[key] === 'object' && !Array.isArray(args[key]) ? JSON.stringify(args[key]) : args[key]))).rows;
          return fn.proretset ? { status: 200, body: rows } : fn.type === 'void' ? { status: 204, body: null } : { status: 200, body: Object.values(rows[0])[0] ?? null };
        }
        // Só leitura de perfis, com as regras de acesso reais. O resto (Sync, arquivos, planos) fica fora deste teste.
        if (method === 'GET' && (table === 'profiles' || table === 'community_profiles')) {
          const filters = [...where.searchParams].filter(([, value]) => value.startsWith('eq.')); assert.ok(filters.every(([key]) => /^[a-z_]+$/.test(key)), 'filtros');
          await f.as(who.id, false);
          const rows = (await db.query(`select * from public.${table}${filters.length ? ' where ' + filters.map(([key], i) => `${key}::text = $${i + 1}`).join(' and ') : ''}`, filters.map(([, value]) => value.slice(3)))).rows;
          if (!(headers.accept ?? '').includes('vnd.pgrst.object')) return { status: 200, body: rows };
          return rows.length === 1 ? { status: 200, body: rows[0] } : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows` } };
        }
        if (method === 'GET' && table) return { status: 200, body: [] };
        return { status: 404, body: { code: 'PGRST205', message: 'fora do teste local' } };
      } catch (error) { return { status: 400, body: { code: error.code ?? 'XX000', message: error.message } }; }
      finally { await db.exec('reset role'); }
    });
  }
  const admin = { id: ids.owner, email: f.ownerEmail, password: passwords.get(f.ownerEmail).password };
  return { ...f, raw, locked, createAccounts, removeAccounts, leftovers, handle, admin, migrate: () => locked(async () => { await db.exec('reset role'); await migration(db, READING_TOGETHER); }), close: () => db.close() };
}

module.exports = { localServer, READING_TOGETHER };
