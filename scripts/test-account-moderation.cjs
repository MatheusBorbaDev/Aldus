// Pausar, banir e excluir contas (29/11/2026). Migrations reais no PGlite local + função do servidor com cliente controlado.
// Nunca conecta ao Supabase; sessão, TOTP, Storage e Auth são fixtures e não provam o serviço gerenciado.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');
const { loader } = require('./library-test-utils.cjs');
const { createAccountAdminDeleteHandler } = loader()('supabase/functions/account-admin-delete/handler.ts');
const { removeAccountFiles, PRIVATE_LIBRARY_BUCKET, SCHOOL_FILES_BUCKET } = loader()('supabase/functions/account-delete/handler.ts');

(async () => {
  const f = await fixture({ quota: true }), { db, as, change, ids, id } = f;
  await db.exec(fs.readFileSync('supabase/migrations/20261117120000_account_deletion.sql', 'utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261129120000_account_moderation.sql', 'utf8'));
  await db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, ids.owner]);
  await db.query("update public.profiles set username='leitora_teste' where id=$1", [ids.user]);
  await as('owner'); assert.equal((await change('member', 'admin', 0, { role: 'ADMIN', active: true, permissions: ['users.read', 'users.write'] })).ok, true);

  const one = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.r;
  const raw = async (sql, args = []) => { await db.exec('reset role'); return (await db.query(sql, args)).rows; };
  const moderate = (action, target, revision, o = {}) => one('select public.aldus_account_moderate($1,$2,$3,$4,$5,$6,$7,$8) as r',
    [o.requestId ?? id(), action, ids[target] ?? target, revision, o.until ?? null, o.message ?? '', o.reason ?? 'Motivo interno PRIVADO', o.confirmation ?? null]);
  const authorize = (target, revision, o = {}) => one('select public.aldus_account_delete_authorize($1,$2,$3,$4,$5) as r',
    [o.requestId ?? id(), ids[target] ?? target, revision, o.reason ?? 'Motivo interno PRIVADO', o.confirmation ?? 'EXCLUIR leitora_teste']);
  const own = () => one('select public.aldus_account_restriction() as r');
  const accounts = async (filters = {}) => (await one('select public.aldus_accounts_read($1) as r', [JSON.stringify(filters)])).data;
  const overview = async target => (await one('select public.aldus_account_overview($1) as r', [ids[target]])).data;
  const inDays = days => new Date(Date.now() + days * 86400000).toISOString();
  const status = async target => (await raw('select account_status as s from public.profiles where id=$1', [ids[target]]))[0]?.s;

  // 1. Quem não é da administração não age nem lê, e ninguém acessa a tabela direto.
  await as('user');
  assert.equal((await moderate('pause', 'second', 0)).code, 'forbidden_or_mfa');
  assert.equal((await authorize('second', 0)).code, 'forbidden_or_mfa');
  await assert.rejects(accounts, /denied/); await assert.rejects(() => overview('user'), /denied/);
  await assert.rejects(() => db.exec('select * from aldus_admin_private.account_restrictions'), /permission denied/);
  await assert.rejects(() => db.exec('select aldus_admin_private.release_expired_pauses()'), /permission denied/);
  assert.equal(await own(), null, 'an active account has no restriction');
  await as(null); await assert.rejects(own, /permission denied/);

  // 2. Pausa: MFA, motivo, prazo válido, revisão; o administrador delegado pode; repetir o pedido não duplica.
  await as('admin', false); assert.equal((await moderate('pause', 'user', 0)).code, 'forbidden_or_mfa');
  await as('admin', true, { age: 700 }); assert.equal((await moderate('pause', 'user', 0)).code, 'forbidden_or_mfa', 'old TOTP');
  await as('admin');
  assert.equal((await moderate('pause', 'user', 0, { reason: 'curto' })).code, 'invalid');
  assert.equal((await moderate('pause', 'user', 0, { until: inDays(-1) })).code, 'invalid');
  assert.equal((await moderate('pause', 'user', 0, { until: inDays(4000) })).code, 'invalid');
  assert.equal((await moderate('pause', 'user', 0, { message: 'x'.repeat(501) })).code, 'invalid');
  assert.equal((await moderate('pause', 'user', 5)).code, 'conflict');
  assert.equal((await moderate('reactivate', 'user', 0)).code, 'state');
  for (const target of ['admin', 'owner']) assert.equal((await moderate('pause', target, (await raw('select aldus_admin_private.revision($1) as n', ['user:' + ids[target]]))[0].n)).ok, false);
  await as('admin');
  for (const target of ['admin', 'owner']) assert.equal((await moderate('pause', target, 0)).code, 'forbidden_or_mfa', target + ' is protected');
  const requestId = id(), until = inDays(7), paused = await moderate('pause', 'user', 0, { requestId, until, message: 'Volte em uma semana.' });
  assert.deepEqual(paused, { ok: true, revision: 1 });
  assert.deepEqual(await moderate('pause', 'user', 0, { requestId, until, message: 'Volte em uma semana.' }), paused, 'same request, same answer');
  assert.equal((await moderate('pause', 'user', 0, { requestId, until, message: 'Outra' })).code, 'invalid', 'request id cannot be reused');
  assert.equal(await status('user'), 'disabled', 'existing fences and old apps already block this state');

  // 3. A pessoa vê só situação, prazo e mensagem; nada do motivo interno. Ela continua sem acesso ao resto.
  await as('user'); const seen = await own();
  assert.deepEqual(Object.keys(seen).sort(), ['kind', 'message', 'until']); assert.equal(seen.kind, 'paused'); assert.equal(seen.message, 'Volte em uma semana.');
  assert.ok(!JSON.stringify(seen).includes('PRIVADO'));
  await assert.rejects(() => db.exec('select public.saas_account_snapshot()'), /active account/);
  await as('second'); assert.equal(await own(), null, 'nobody sees another person\'s restriction');

  // 4. Fim do prazo: volta sozinha (ao abrir o app ou pelo agendador), com revisão nova e auditoria sem autor.
  await raw("update aldus_admin_private.account_restrictions set until_at=now()-interval '1 minute' where user_id=$1", [ids.user]);
  await as('second'); assert.equal(await own(), null); assert.equal(await status('user'), 'disabled', 'another person\'s visit never releases it');
  await as('user'); assert.equal(await own(), null); assert.equal(await status('user'), 'active');
  await as('admin'); assert.equal((await moderate('pause', 'user', 1)).code, 'conflict', 'the automatic return bumps the revision');
  assert.equal((await moderate('pause', 'user', 2)).ok, true);
  assert.equal((await raw('select aldus_admin_private.release_expired_pauses() as n'))[0].n, 0, 'a pause without a date never ends by itself');
  await raw("update aldus_admin_private.account_restrictions set until_at=now()-interval '1 minute' where user_id=$1", [ids.user]);
  assert.equal((await raw('select aldus_admin_private.release_expired_pauses() as n'))[0].n, 1); assert.equal(await status('user'), 'active');
  assert.equal((await raw("select count(*)::int as n from public.aldus_admin_audit where action='account_pause_ended' and actor is null"))[0].n, 2);

  // 5. Banir: só o OWNER e com o nome digitado. O administrador não desfaz, nem pela ação antiga, nem trocando por pausa.
  await as('admin'); assert.equal((await moderate('ban', 'user', 4, { confirmation: 'BANIR leitora_teste' })).code, 'forbidden_or_mfa');
  await as('owner');
  assert.equal((await moderate('ban', 'user', 4, { confirmation: 'BANIR outra_conta' })).code, 'confirmation');
  assert.equal((await moderate('ban', 'user', 4, { confirmation: 'BANIR leitora_teste', until: inDays(3) })).code, 'invalid', 'a ban has no end date');
  assert.equal((await moderate('ban', 'user', 4, { confirmation: 'BANIR leitora_teste', message: 'Conta banida por spam.' })).ok, true);
  await as('user'); assert.deepEqual(await own(), { kind: 'banned', until: null, message: 'Conta banida por spam.' });
  await as('admin');
  assert.equal((await moderate('reactivate', 'user', 5)).code, 'state');
  assert.equal((await moderate('pause', 'user', 5)).code, 'state');
  assert.equal((await moderate('unban', 'user', 5)).code, 'forbidden_or_mfa');
  assert.equal((await change('account_status', 'user', 5, { status: 'active' })).code, 'forbidden_or_mfa', 'the old action cannot undo a ban');
  assert.equal(await status('user'), 'disabled');
  await assert.rejects(() => db.query("update public.profiles set account_status='active' where id=$1", [ids.user]), /restricted account/, 'not even a manual write');

  // 6. Painel: filtros iguais no resumo e na lista, ordenação, página e valores desconhecidos recusados. Sem conteúdo da biblioteca.
  await as('admin');
  const all = await accounts();
  assert.equal(all.total, 5); assert.equal(all.rows.length, 5); assert.equal(all.summary.status.banned, 1); assert.equal(all.summary.status.active, 4);
  assert.equal(all.summary.months.length, 12); assert.equal(all.summary.months.at(-1).count, 5); assert.equal(all.summary.access.never, 5);
  assert.deepEqual(all.summary.books, { 0: 4, '1-10': 1 }); assert.equal(all.summary.topBooks[0].id, ids.user);
  const banned = await accounts({ status: 'banned' }); assert.equal(banned.total, 1); assert.equal(banned.rows[0].id, ids.user); assert.equal(banned.rows[0].books, 1);
  assert.equal((await accounts({ search: 'LEITORA_' })).total, 1); assert.equal((await accounts({ search: '%' })).total, 0, 'search text is literal');
  assert.equal((await accounts({ books: '0' })).total, 4); assert.equal((await accounts({ page: 1 })).rows.length, 0);
  assert.equal((await accounts({ sort: 'books' })).rows[0].id, ids.user);
  assert.equal((await accounts()).rows.filter(r => r.is_admin).length, 2);
  for (const bad of [{ status: 'x' }, { sort: 'email; drop' }, { access: 'hoje' }, { page: -1 }]) await assert.rejects(() => accounts(bad), /invalid filter/);
  const view = await overview('user');
  assert.equal(view.handle, 'leitora_teste'); assert.equal(view.situation, 'banned'); assert.equal(view.protected, false); assert.equal(view.library.book, 1);
  assert.equal((await overview('owner')).protected, true);
  assert.ok(!JSON.stringify([all, view]).includes('CANARY'), 'never library content');

  // 7. Excluir: só o OWNER, só conta já pausada ou banida, nome digitado; depois disso ninguém reabre a conta.
  assert.equal((await authorize('user', 5)).code, 'forbidden_or_mfa', 'a delegated admin cannot delete');
  await as('owner', false); assert.equal((await authorize('user', 5)).code, 'forbidden_or_mfa');
  await as('owner');
  assert.equal((await authorize('second', 0, { confirmation: 'EXCLUIR second@example.invalid' })).code, 'state', 'active accounts must be paused or banned first');
  assert.equal((await authorize('user', 5, { confirmation: 'EXCLUIR' })).code, 'confirmation');
  assert.equal((await authorize('user', 4)).code, 'conflict');
  assert.equal((await authorize('admin', 0)).code, 'forbidden_or_mfa');
  assert.equal((await moderate('unban', 'user', 5)).ok, true); assert.equal(await status('user'), 'active');
  await as('owner'); assert.equal((await moderate('pause', 'user', 6, { until: inDays(1) })).ok, true);
  const deletion = id();
  assert.equal((await authorize('user', 7, { requestId: deletion })).ok, true);
  assert.equal((await authorize('user', 7, { requestId: deletion })).ok, true, 'a lost answer can be retried');
  for (const action of ['reactivate', 'pause', 'ban']) assert.equal((await moderate(action, 'user', 8, { confirmation: 'BANIR leitora_teste' })).code, 'deleting');
  await raw("update aldus_admin_private.account_restrictions set until_at=now()-interval '1 minute' where user_id=$1", [ids.user]);
  assert.equal((await raw('select aldus_admin_private.release_expired_pauses() as n'))[0].n, 0, 'an account being deleted never comes back');
  await as('owner'); assert.equal((await change('account_status', 'user', 8, { status: 'active' })).ok, false);
  assert.equal((await overview('user')).deleting, true);

  // 8. Função do servidor sobre o banco real: usa a sessão de quem pede, apaga os arquivos antes do login e aceita nova tentativa.
  const SECRET = 'SERVER_SECRET_CANARY', env = { SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: SECRET, SUPABASE_ANON_KEY: 'public' };
  // TURMA 01 (15/12): the target teaches a class with a file; another teacher's class file must stay.
  const CLASS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', classFile = `${CLASS}/${'1'.repeat(8)}-1111-4111-8111-111111111111.pdf`;
  const otherClassFile = `cccccccc-cccc-4ccc-8ccc-cccccccccccc/${'2'.repeat(8)}-2222-4222-8222-222222222222.epub`;
  const state = { files: new Set([`${ids.user}/legacy/a.epub`, `${ids.user}/legacy/b.pdf`, `${ids.second}/livro/c.epub`]), school: new Set([classFile, otherClassFile]),
    classes: { [ids.user]: [CLASS] }, keep: false, keepSchool: false, authError: false, steps: [] };
  const storageOver = (tree, keep) => ({
    list: async (folder, { offset }) => {
      const names = new Map(); for (const p of tree) if (p.startsWith(folder + '/')) { const [head, ...tail] = p.slice(folder.length + 1).split('/'); names.set(head, tail.length ? null : head); }
      return { data: [...names].map(([name, fileId]) => ({ name, id: fileId })).slice(offset, offset + 1000), error: null };
    },
    remove: async paths => { state.steps.push('files'); if (!keep()) paths.forEach(p => tree.delete(p)); return { error: null }; },
  });
  const makeClient = (_url, key, options) => key === SECRET ? {
    auth: { admin: { deleteUser: async target => {
      state.steps.push('auth'); if (state.authError) return { error: {} };
      await db.exec('reset role'); await db.query('delete from auth.sessions where user_id=$1', [target]); await db.query('delete from auth.users where id=$1', [target]); return { error: null };
    } } },
    from: table => ({ select: () => ({ eq: async (column, value) => {
      assert.deepEqual([table, column], ['school_classes', 'teacher_id']); return { data: (state.classes[value] ?? []).map(id => ({ id })), error: null };
    } }) }),
    storage: { from: bucket => {
      if (bucket === SCHOOL_FILES_BUCKET) return storageOver(state.school, () => state.keepSchool);
      assert.equal(bucket, PRIVATE_LIBRARY_BUCKET); return storageOver(state.files, () => state.keep);
    } },
  } : { rpc: async (name, args) => {
    assert.equal(name, 'aldus_account_delete_authorize'); state.steps.push('authorize');
    const who = /^Bearer (\w+)$/.exec(options.global.headers.Authorization)[1]; await as(who);
    return { data: await authorize(args.p_target, args.p_expected_revision, { requestId: args.p_request_id, reason: args.p_reason, confirmation: args.p_confirmation }), error: null };
  } };
  const call = async (body, o = {}) => {
    state.steps = [];
    const response = await createAccountAdminDeleteHandler(makeClient, name => (o.env ?? env)[name], removeAccountFiles)(new Request('https://example.invalid', {
      method: o.method ?? 'POST', headers: { 'content-type': 'application/json', ...(o.who === null ? {} : { authorization: 'Bearer ' + (o.who ?? 'owner') }) },
      body: o.method ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }));
    const text = response.status === 204 ? '' : await response.text(); assert.ok(!text.includes(SECRET) && !text.includes(ids.user));
    return { status: response.status, ...(text ? JSON.parse(text) : {}) };
  };
  const command = { requestId: deletion, target: ids.user, revision: 7, reason: 'Motivo interno PRIVADO', confirmation: 'EXCLUIR leitora_teste' };
  assert.equal((await call(null, { method: 'OPTIONS' })).status, 204); assert.equal((await call(null, { method: 'GET' })).status, 405);
  assert.equal((await call(command, { who: null })).error, 'session'); assert.equal((await call(command, { env: { SUPABASE_URL: 'x' } })).error, 'unavailable');
  for (const bad of ['{', { ...command, target: '../' + ids.user }, { ...command, revision: '7' }, 'x'.repeat(5000)]) assert.equal((await call(bad)).error, 'body');
  assert.deepEqual([(await call(command, { who: 'admin' })).error, state.steps], ['forbidden_or_mfa', ['authorize']], 'the database refuses: nothing is touched');
  assert.deepEqual([(await call({ ...command, target: ids.second, requestId: id(), revision: 0, confirmation: 'EXCLUIR second@example.invalid' })).error, state.steps], ['state', ['authorize']]);
  state.keep = true; assert.equal((await call(command)).error, 'incomplete'); assert.ok(!state.steps.includes('auth'), 'the login stays while a file is left');
  assert.equal(await status('user'), 'disabled', 'still locked after the failure');
  state.keep = false; state.keepSchool = true; assert.equal((await call(command)).error, 'incomplete'); assert.ok(!state.steps.includes('auth'), 'the login stays while a class file is left');
  assert.equal(await status('user'), 'disabled');
  state.keepSchool = false; state.authError = true; assert.equal((await call(command)).error, 'incomplete'); assert.equal(await status('user'), 'disabled');
  state.authError = false; const done = await call({ ...command, target: ids.user.toUpperCase() });
  assert.deepEqual([done.status, done.deleted], [200, true]);
  assert.deepEqual([...state.files], [`${ids.second}/livro/c.epub`], 'only this account\'s files');
  assert.deepEqual([...state.school], [otherClassFile], 'the class it taught loses its file; another teacher\'s class keeps it');
  assert.equal(await status('user'), undefined);
  assert.equal((await raw('select count(*)::int as n from public.user_library_items where user_id=$1', [ids.user]))[0].n, 0);
  assert.equal((await raw('select count(*)::int as n from aldus_admin_private.account_restrictions'))[0].n, 0);
  const finals = await raw("select actor, request_id, outcome from public.aldus_admin_audit where action='account_deleted'");
  assert.deepEqual(finals, [{ actor: ids.owner, request_id: deletion, outcome: 'success' }], 'the audit outlives the account');
  await as('owner'); assert.equal((await accounts()).total, 4);
  await db.close();
  console.log('PASS account moderation: pause with automatic return (own visit and scheduler), ban/unban/delete only by the OWNER, legacy action cannot undo a ban, protected admins, MFA, revisions, idempotency, private internal reason, literal search and server filters, deletion lock with retry, files before login (private books and the files of the classes it teaches), audit survives. Local PGlite and controlled Storage/Auth only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
