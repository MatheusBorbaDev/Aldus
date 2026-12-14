// Comunidade: tópico e clube com mais de 500 mensagens mostram as 500 mais recentes (auditoria 08/12/2026, confirmado em 14/12).
// Migrations reais num Postgres local (PGlite), com contas fictícias. Não conecta ao Supabase e não comprova a implantação.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');
const load = require('./community-test-loader.cjs')({});
(async () => {
  const f = await fixture({ quota: true }), { db, as, ids } = f;
  const migrate = async name => { await db.exec('reset role'); await db.exec(fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8')); };
  for (const name of ['20261117120000_account_deletion', '20261129120000_account_moderation', '202610130001_community_foundation', '20261112120000_community_social_graph', '20261116120000_community_clubs_forums', '20261130180000_community_moderation', '20261201120000_community_reading_together']) await migrate(name);
  for (const name of ['user', 'second', 'admin']) await db.query('update public.profiles set username=$1 where id=$2', [name + '_ficticio', ids[name]]);
  const raw = async (sql, args = []) => { await db.exec('reset role'); return (await db.query(sql, args)).rows; };
  const call = async (name, ...args) => Object.values((await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0])[0];
  const functions = () => raw("select p.oid::regprocedure::text as f, p.proowner::text as o, p.prosecdef, p.provolatile::text as v, p.proconfig::text as c, coalesce(array_to_string(array(select a::text from unnest(p.proacl) a order by 1), ','), '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname like 'community_%' order by 1");

  await as('user');
  const club = (await db.query("select * from public.community_create_club('Clube fictício', '', 'Livro', array['Parte 1', 'Parte 2'])")).rows[0];
  await call('community_set_club_milestone', club.club_id, 1);
  const thread = await call('community_create_thread', 'Tópico fictício', 'Texto', false);
  await as('second'); await call('community_join_club', club.invite_code); await call('community_set_club_milestone', club.club_id, 2);
  const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => 'm' + (from + i));
  // 600 mensagens, uma por minuto: no clube, as 300 primeiras no trecho 2 e as outras alternadas.
  await raw("insert into public.community_posts(thread_id, author_id, body, contains_spoilers, created_at) select $1, $2, 'm' || n, false, now() - interval '1 day' + n * interval '1 minute' from generate_series(1, 600) n order by n % 7", [thread, ids.user]);
  await raw("insert into public.community_club_comments(club_id, author_id, milestone, body, created_at) select $1, $2, case when n <= 300 then 2 else 1 + n % 2 end, 'm' || n, now() - interval '1 day' + n * interval '1 minute' from generate_series(1, 600) n order by n % 7", [club.club_id, ids.second]);
  const posts = async (name = 'user') => { await as(name); return (await call('community_thread_detail', thread)).posts.map(item => item.body); };
  const comments = async name => { await as(name); return await call('community_list_club_comments', club.club_id); };

  assert.deepEqual(await posts(), numbers(1, 500), 'o defeito: voltavam as 500 mais antigas');
  const before = await functions(); await migrate('20261214120000_community_latest_messages');
  assert.deepEqual(await functions(), before, 'mesmo dono, parâmetros, segurança e permissões em todas as funções da Comunidade');

  assert.deepEqual(await posts(), numbers(101, 600), 'as 500 mais recentes, da mais antiga para a mais nova');
  const seen = await comments('second'), wanted = Array.from({ length: 500 }, (_, i) => i + 101).map(n => ({ n, part: n <= 300 ? 2 : 1 + n % 2 }));
  assert.deepEqual(seen.map(item => [item.milestone, item.body]), wanted.sort((a, b) => a.part - b.part || a.n - b.n).map(item => [item.part, 'm' + item.n]), 'no clube, as 500 mais recentes, por trecho');
  // Quem só chegou ao trecho 1 não perde lugar para o que não pode ver.
  const first = await comments('user'); assert.equal(first.length, 150); assert.ok(first.every(item => item.milestone === 1), 'nada do trecho 2');

  // A mensagem escrita agora aparece no fim; removida ou escondida não ocupa lugar.
  await as('second'); await call('community_add_post', thread, 'nova', false); assert.deepEqual((await posts()).slice(-2), ['m600', 'nova']); assert.equal((await posts()).length, 500);
  await raw("update public.community_posts set removed_at = now() where body = 'm600'"); await raw("update public.community_posts set hidden_at = now() where body = 'm599'");
  assert.deepEqual([(await posts())[0], (await posts()).slice(-2)], ['m100', ['m598', 'nova']]);
  // Mesma hora: a ordem é sempre a mesma.
  await raw("update public.community_posts set created_at = now() - interval '2 hours'"); assert.deepEqual(await posts(), await posts());
  // Bloqueio, conta sem acesso e anônimo como antes.
  await as('second'); await call('community_block', ids.user); await assert.rejects(call('community_thread_detail', thread), /community:target/);
  await as('admin'); await assert.rejects(call('community_list_club_comments', club.club_id), /community:target/, 'quem não é do clube não vê');
  await as(null); for (const [name, target] of [['community_thread_detail', thread], ['community_list_club_comments', club.club_id]]) await assert.rejects(call(name, target), /permission denied/);

  const { MESSAGE_LIMIT, messageLimitNotice } = load('src/community/domain/clubs.ts');
  assert.ok(fs.readFileSync('supabase/migrations/20261214120000_community_latest_messages.sql', 'utf8').match(new RegExp(`limit ${MESSAGE_LIMIT}\\)`, 'g')).length === 2, 'o aviso usa o mesmo limite do servidor');
  assert.deepEqual([messageLimitNotice(0), messageLimitNotice(499), messageLimitNotice(500)], [null, null, 'Aparecem aqui até as 500 mensagens mais recentes.']);
  console.log('PASS community latest messages: topics and clubs over 500 messages return the 500 newest in reading order, unread parts never count, permissions unchanged. Local Postgres only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
