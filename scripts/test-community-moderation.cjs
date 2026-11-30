// Community moderation (30/11/2026), prepared but OFF: the migration is NOT applied to the real project. Real migrations, access rules and
// the existing account moderation on a local Postgres (PGlite), fictitious accounts; then the Admin queue screen with a controlled server.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');
const MIGRATION = 'supabase/migrations/20261130180000_community_moderation.sql';

async function server() {
  const f = await fixture({ quota: true }), { db, as, change, ids, id } = f;
  for (const file of ['20261117120000_account_deletion', '20261129120000_account_moderation', '202610130001_community_foundation', '20261112120000_community_social_graph', '20261116120000_community_clubs_forums'])
    await db.exec(fs.readFileSync(`supabase/migrations/${file}.sql`, 'utf8'));
  await db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, ids.owner]);
  for (const name of ['owner', 'admin', 'user', 'second', 'unverified']) await db.query('update public.profiles set username=$1 where id=$2', [name + '_ficticio', ids[name]]);
  const raw = async (sql, args = []) => { await db.exec('reset role'); return (await db.query(sql, args)).rows; };
  const call = async (name, ...args) => Object.values((await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0])[0];
  const grants = () => raw("select p.oid::regprocedure::text as f, coalesce(array_to_string(array(select a::text from unnest(p.proacl) a order by 1), ','), '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname like 'community_%' order by 1");

  // Content that exists before the migration, with a report already recorded: it must appear in the queue.
  await as('user');
  const club = (await db.query("select * from public.community_create_club('Clube fictício', 'Descrição', 'Livro', array['Parte 1', 'Parte 2'])")).rows[0];
  await call('community_set_club_milestone', club.club_id, 1); const comment = await call('community_add_club_comment', club.club_id, 1, 'COMENTARIO DENUNCIADO'), other = await call('community_add_club_comment', club.club_id, 1, 'COMENTARIO PRIVADO NAO DENUNCIADO');
  const thread = await call('community_create_thread', 'Titulo denunciado', 'Texto', true), post = await call('community_add_post', thread, 'Resposta', false);
  await as('second'); await call('community_join_club', club.invite_code); await call('community_set_club_milestone', club.club_id, 2); await call('community_report_content', 'club_comment', comment, 'harassment', 'Detalhe da denuncia');
  const before = await grants();
  await db.exec('reset role'); await db.exec(fs.readFileSync(MIGRATION, 'utf8'));
  const after = new Map((await grants()).map(row => [row.f, row.acl])); for (const row of before) assert.equal(after.get(row.f), row.acl, 'same name, parameters and permissions: ' + row.f);

  await as('owner'); assert.equal((await change('member', 'admin', 0, { role: 'ADMIN', active: true, permissions: ['users.write'] })).ok, true);
  const reports = (status = 'open', page = 0) => call('aldus_community_reports_read', status, page);
  const find = async (kind, target, status) => (await reports(status)).rows.find(row => row.kind === kind && row.target === target);
  const decide = (row, action, o = {}) => call('aldus_community_moderate', o.request ?? id(), o.kind ?? row.kind, o.target ?? row.target, action, o.revision ?? row.revision, 'seen' in o ? o.seen : row.latest, o.reason ?? 'Motivo interno');
  const audit = () => raw("select actor, resource, action, outcome, reason, changes from public.aldus_admin_audit where resource like 'community:%' or action like 'community%' order by id");

  // --- Who can read and decide ---
  for (const [name, mfa] of [['user', true], ['second', true], ['unverified', true]]) { await as(name, mfa); await assert.rejects(reports(), /denied/); assert.equal((await decide({ kind: 'thread', target: thread, revision: 0, latest: new Date().toISOString() }, 'hide')).code, 'forbidden_or_mfa'); }
  await as(null); await assert.rejects(reports(), /permission denied/); await assert.rejects(call('community_preview_club', club.invite_code), /permission denied/);
  for (const name of ['owner', 'admin']) { await as(name, false); await assert.rejects(reports(), /MFA/, name + ' also needs the second factor to read'); }
  await as('owner'); assert.equal((await change('member', 'admin', 1, { role: 'ADMIN', active: true, permissions: ['users.read', 'metrics.read', 'audit.read', 'subscriptions.manage'] })).ok, true); await as('admin'); await assert.rejects(reports(), /denied/, 'reading accounts is not enough');
  await as('owner'); assert.equal((await change('member', 'admin', 2, { role: 'ADMIN', active: true, permissions: ['users.write'] })).ok, true);
  await as('admin'); for (const sql of ['select * from aldus_admin_private.community_cases', 'select * from aldus_admin_private.community_all_reports', `select aldus_admin_private.community_content('thread', '${thread}')`, 'select * from public.community_content_reports', `select public.community_author_active('${ids.user}')`]) await assert.rejects(db.query(sql), /permission denied/, sql);
  for (const args of [['all', 0], [null, 0], ['open', -1], ['open', null]]) await assert.rejects(reports(...args), /invalid filter/);

  // --- The queue: only what was reported, never who reported it ---
  let row = await find('club_comment', comment);
  assert.deepEqual([row.total, row.revision, row.content.body, row.content.hidden, row.author.username, row.author.status, row.author.protected, row.reports.map(item => [item.reason, item.details])], [1, 0, 'COMENTARIO DENUNCIADO', false, 'user_ficticio', 'active', false, [['harassment', 'Detalhe da denuncia']]]);
  const text = JSON.stringify(await reports()); for (const secret of [ids.second, 'second_ficticio', 'NAO DENUNCIADO', 'example.invalid', club.invite_code]) assert.ok(!text.includes(secret), secret);

  // Wrong commands change nothing.
  for (const [action, options, code] of [['hide', { reason: 'curto' }, 'invalid'], ['ban', {}, 'invalid'], [null, {}, 'invalid'], ['hide', { kind: 'other' }, 'invalid'], ['hide', { revision: 9 }, 'conflict'], ['hide', { target: other }, 'invalid'], ['hide', { seen: null }, 'invalid'], ['close', { seen: new Date(Date.now() + 60000).toISOString() }, 'invalid'], ['restore', {}, 'state']])
    assert.deepEqual(await decide(row, action, options), { ok: false, code }, JSON.stringify([action, options]));
  await as('admin', false); assert.equal((await decide(row, 'hide')).code, 'forbidden_or_mfa'); await as('second'); assert.equal((await call('community_list_club_comments', club.club_id)).length, 2);

  // Hide, repeat the same request, and a request identity reused for something else.
  await as('admin'); const request = id(); const done = await decide(row, 'hide', { request }); assert.deepEqual(done, { ok: true, revision: 1 }); assert.deepEqual(await decide(row, 'hide', { request }), done, 'a lost answer does not repeat the action');
  assert.equal((await decide(row, 'restore', { request })).code, 'invalid'); assert.equal((await decide(row, 'hide')).code, 'conflict');
  assert.equal(await find('club_comment', comment), undefined); row = await find('club_comment', comment, 'closed'); assert.deepEqual([row.revision, row.content.hidden], [1, true]);
  for (const name of ['second', 'user']) { await as(name); assert.deepEqual((await call('community_list_club_comments', club.club_id)).map(item => item.body), ['COMENTARIO PRIVADO NAO DENUNCIADO'], name); }
  await as('admin'); assert.equal((await decide(row, 'restore')).ok, true); await as('second'); assert.equal((await call('community_list_club_comments', club.club_id)).length, 2);

  // A report that arrives while the person decides keeps the case open.
  await as('second'); await call('community_report_content', 'thread', thread, 'spam', ''); await as('admin'); const seen = await find('thread', thread);
  await raw("insert into public.community_content_reports (reporter_id, kind, content_id, reason, created_at) values ($1, 'thread', $2, 'other', clock_timestamp() + interval '1 second')", [ids.unverified, thread]);
  await as('admin'); assert.equal((await decide(seen, 'close')).ok, true); row = await find('thread', thread); assert.ok(row, 'still open'); assert.equal(row.total, 2); assert.equal((await decide(row, 'close')).ok, true); assert.equal(await find('thread', thread), undefined);
  // Hidden topic: gone from the list, the page and the replies; a removal by the author is not undone by restoring.
  row = await find('thread', thread, 'closed'); assert.equal((await decide(row, 'hide')).ok, true);
  await as('second'); assert.deepEqual(await call('community_list_threads', ''), []); await assert.rejects(call('community_thread_detail', thread), /community:target/); await assert.rejects(call('community_add_post', thread, 'x', false), /community:target/);
  await as('user'); await call('community_remove_thread', thread); await as('admin'); row = await find('thread', thread, 'closed'); assert.deepEqual([row.content.removed, row.content.hidden], [true, true]); assert.equal((await decide(row, 'restore')).ok, true); await as('second'); assert.deepEqual(await call('community_list_threads', ''), [], 'still removed by its author');
  await raw('update public.community_threads set removed_at = null where id = $1', [thread]);

  // Reply, club and profile.
  await as('second'); await call('community_report_content', 'post', post, 'spam', ''); await as('admin'); assert.equal((await decide(await find('post', post), 'hide')).ok, true); await as('second'); assert.deepEqual((await call('community_thread_detail', thread)).posts, []);
  await as('unverified'); await assert.rejects(call('community_report_content', 'club', club.club_id, 'spam', ''), /community:target/, 'only members'); await as('user'); await assert.rejects(call('community_report_content', 'club', club.club_id, 'spam', ''), /community:target/, 'not the own club');
  for (const bad of [['club', club.club_id, null], [null, club.club_id, 'spam'], ['book', club.club_id, 'spam']]) { await as('second'); await assert.rejects(call('community_report_content', ...bad, ''), /community:report/); }
  await as('unverified'); assert.deepEqual(await call('community_preview_club', ' ' + club.invite_code.toLowerCase() + ' '), { name: 'Clube fictício', book_title: 'Livro' }, 'nothing else before joining'); await assert.rejects(call('community_preview_club', 'ERRADO0000'), /community:target/); await assert.rejects(call('community_preview_club', null), /community:target/);
  await as('user'); await call('community_block', ids.unverified); await as('unverified'); await assert.rejects(call('community_preview_club', club.invite_code), /community:target/, 'same answer for a blocked person'); await as('user'); await call('community_unblock', ids.unverified);
  await as('second'); await call('community_report_content', 'club', club.club_id, 'other', ''); await as('admin'); row = await find('club', club.club_id); assert.deepEqual([row.content.title, row.content.body], ['Clube fictício · Livro', 'Descrição\nParte 1\nParte 2']); assert.ok(!JSON.stringify(row).includes('COMENTARIO')); assert.equal((await decide(row, 'hide')).ok, true);
  for (const name of ['user', 'second']) {
    await as(name); assert.deepEqual((await db.query('select * from public.community_list_my_clubs()')).rows, []);
    for (const [fn, ...args] of [['community_club_detail'], ['community_list_club_comments'], ['community_set_club_milestone', 1], ['community_add_club_comment', 1, 'x'], ['community_regenerate_invite']]) await assert.rejects(call(fn, club.club_id, ...args), /community:target/, `${name} ${fn}`);
  }
  await as('unverified'); await assert.rejects(call('community_join_club', club.invite_code), /community:target/); await assert.rejects(call('community_preview_club', club.invite_code), /community:target/);
  await as('admin'); assert.equal((await decide(await find('club', club.club_id, 'closed'), 'restore')).ok, true); await as('second'); assert.equal((await call('community_club_detail', club.club_id)).club.name, 'Clube fictício'); assert.equal((await call('community_list_club_comments', club.club_id)).length, 2, 'nothing was deleted');
  await call('community_report', ids.user, 'impersonation', 'Perfil'); await as('admin'); row = await find('profile', ids.user); assert.equal(row.content.title, 'user_ficticio'); assert.equal((await decide(row, 'hide')).code, 'invalid', 'a person is handled in Accounts'); assert.equal((await decide(row, 'close')).ok, true);

  // What someone from the administration wrote: only the OWNER decides.
  await as('admin'); const adminThread = await call('community_create_thread', 'Tópico do admin', 'x', false); await as('second'); await call('community_report_content', 'thread', adminThread, 'spam', '');
  await as('admin'); row = await find('thread', adminThread); assert.equal(row.author.protected, true); for (const action of ['hide', 'close']) assert.equal((await decide(row, action)).code, 'forbidden_or_mfa'); await as('owner'); assert.equal((await decide(row, 'hide')).ok, true);
  await as('second'); await call('community_remove_thread', await call('community_create_thread', 'Outro', 'x', false));

  // --- Paused and banned accounts, with the existing account moderation ---
  const moderate = (action, target, revision, confirmation = null) => call('aldus_account_moderate', id(), action, ids[target], revision, null, '', 'Motivo interno', confirmation);
  const visible = async () => { await as('second'); return [(await call('community_list_threads', '')).length, (await call('community_list_club_comments', club.club_id)).length]; };
  assert.deepEqual(await visible(), [1, 2]);
  await as('admin'); assert.equal((await moderate('pause', 'user', 0)).ok, true); assert.deepEqual(await visible(), [0, 0], 'hidden while paused'); await assert.rejects(call('community_thread_detail', thread), /community:target/); await assert.rejects(call('community_add_post', thread, 'x', false), /community:target/);
  await as('user'); await assert.rejects(call('community_list_threads', ''), /community:account/); await as('second'); assert.equal((await call('community_club_detail', club.club_id)).club.name, 'Clube fictício', 'the club of the other members stays open');
  await call('community_report', ids.user, 'other', 'De novo'); await as('admin'); assert.equal((await find('profile', ids.user)).author.status, 'paused', 'a new report reopens the case and shows the account');
  assert.equal((await moderate('reactivate', 'user', 1)).ok, true); assert.deepEqual(await visible(), [1, 2], 'back as before'); assert.deepEqual((await call('community_thread_detail', thread)).posts, [], 'what moderation hid stays hidden');
  await as('owner'); assert.equal((await moderate('ban', 'user', 2, 'BANIR user_ficticio')).ok, true); assert.deepEqual(await visible(), [0, 0]); await as('owner'); assert.equal((await moderate('unban', 'user', 3)).ok, true); assert.deepEqual(await visible(), [1, 2]);
  assert.equal((await raw('select count(*)::int as n from public.community_club_comments'))[0].n, 2, 'nothing was deleted');

  // Something deleted for good: the case says so and can only be closed. Deleting an account takes its content and reports along.
  await as('user'); await call('community_delete_club', club.club_id); await as('admin'); row = await find('club_comment', comment, 'closed'); assert.deepEqual([row.content, row.author], [null, null]); assert.equal((await decide(row, 'hide')).code, 'state'); assert.equal((await decide(row, 'close')).ok, true);

  // Audit: every decision and refusal, with no text of anybody; pages of 25; the limit per minute.
  const trail = await audit(); assert.ok(trail.some(item => item.outcome === 'success' && item.action === 'community_hide' && item.reason === 'Motivo interno') && trail.some(item => item.outcome === 'denied'));
  for (const secret of ['COMENTARIO', 'Detalhe', 'Titulo', ids.second, 'ficticio']) assert.ok(!JSON.stringify(trail.map(({ actor, ...item }) => item)).includes(secret), secret);
  await assert.rejects(raw('delete from public.aldus_admin_audit'), /immutable/);
  await raw(`insert into public.community_threads (id, author_id, title, body) select gen_random_uuid(), $1, 'Lote ' || n, 'x' from generate_series(1, 30) n`, [ids.user]);
  await raw(`insert into public.community_content_reports (reporter_id, kind, content_id, reason, created_at) select $1, 'thread', id, 'spam', now() + interval '1 minute' from public.community_threads where title like 'Lote %'`, [ids.second]);
  await as('owner'); const first = await reports(), second = await reports('open', 1); assert.deepEqual([first.rows.length, first.more, second.more], [25, true, false]); assert.equal(new Set([...first.rows, ...second.rows].map(item => item.target)).size, first.rows.length + second.rows.length, 'no case twice');
  await raw("insert into public.aldus_admin_audit (actor, resource, action, outcome) select $1, 'x', 'x', 'success' from generate_series(1, 60)", [ids.owner]); await as('owner'); assert.equal((await decide(first.rows[0], 'close')).code, 'rate_limit');
  await db.close();
}

async function screen() {
  const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer'); global.IS_REACT_ACT_ENVIRONMENT = true;
  const target = '10000000-0000-4000-8000-000000000001', calls = []; let rows = [], fail = null, answer = { ok: true }, more = false, next = 0;
  const entry = (extra = {}) => ({ kind: 'thread', target, total: 2, latest: '2026-11-30T12:00:00.123456+00:00', revision: 3, reports: [{ reason: 'harassment', details: 'Detalhe', createdAt: '2026-11-30T12:00:00Z' }],
    content: { title: 'Título denunciado', body: 'Texto denunciado', createdAt: '2026-11-29T12:00:00Z', removed: false, hidden: false }, author: { id: target, username: 'pessoa_ficticia', status: 'active', protected: false }, ...extra });
  const palette = new Proxy({}, { get: () => '#123' });
  class AdminError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const load = require('./community-test-loader.cjs')({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable', TextInput: 'TextInput', Modal: ({ visible = true, children }) => visible ? children : null, Platform: { OS: 'web' }, StyleSheet: { create: x => x } },
    '@expo/vector-icons/Ionicons': () => null, '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) }, '@/src/domain/entities/libraryId': { newLibraryId: () => 'request-' + ++next },
    '../data/AdminRepository': { AdminError, adminRepository: { communityReports: async (status, page) => { calls.push(['read', status, page]); if (fail) throw fail; return { rows, more, page }; }, communityModerate: async (...args) => { calls.push(['decide', ...args.slice(0, -1)]); if (fail) throw fail; return answer; } } } });
  const contract = load('src/admin/domain/reports.ts');
  assert.ok(contract.isCommunityReports({ version: 1, page: 0, more: false, rows: [entry(), entry({ content: null, author: null })] }));
  for (const bad of [null, {}, { version: 2, page: 0, more: false, rows: [] }, { version: 1, page: 0, more: false, rows: [entry({ kind: 'book' })] }, { version: 1, page: 0, more: false, rows: [entry({ revision: '3' })] }, { version: 1, page: 0, more: false, rows: [entry({ latest: 'ontem' })] }, { version: 1, page: 0, more: false, rows: [entry({ reports: [{ reason: 'x' }] })] }, { version: 1, page: 0, more: false, rows: [entry({ content: { body: 1 } })] }]) assert.equal(contract.isCommunityReports(bad), false, JSON.stringify(bad));
  const { AdminReports } = load('src/admin/presentation/AdminReports.tsx'); let view, denied = 0, opened = null;
  const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const render = async (props = {}) => { if (view) await act(async () => view.unmount()); await act(async () => { view = create(React.createElement(AdminReports, { enabled: true, owner: false, reload: 0, onDenied: () => denied++, onOpenAccount: value => { opened = value; }, ...props })); }); await flush(); };
  const text = () => view.root.findAllByType('Text').map(n => n.children.filter(x => typeof x === 'string').join('')).join('\n');
  const button = label => view.root.findAllByType('Pressable').filter(n => n.props.accessibilityLabel === label).at(-1);
  const press = async label => { const b = button(label); assert.ok(b, label + '\n' + text()); assert.ok(!b.props.disabled, 'disabled ' + label); await act(async () => { b.props.onPress(); }); await flush(); };
  const reason = value => act(async () => view.root.findByType('TextInput').props.onChangeText(value));
  await render({ enabled: false }); assert.deepEqual(calls, [], 'nothing is read without the second factor'); assert.match(text(), /segundo fator/);
  await render(); assert.deepEqual(calls.at(-1), ['read', 'open', 0]); assert.match(text(), /Nenhuma denúncia aberta/);
  rows = [entry()]; await render(); for (const words of ['Título denunciado', 'Texto denunciado', '@pessoa_ficticia', 'Assédio ou ofensa', 'Detalhe', 'Tópico']) assert.ok(text().includes(words), words); assert.ok(!button('Restaurar'));
  await press('Abrir conta de @pessoa_ficticia'); assert.equal(opened, target);
  await press('Ocultar publicação'); assert.equal(button('Confirmar: Ocultar publicação').props.disabled, true); await reason('curto'); assert.equal(button('Confirmar: Ocultar publicação').props.disabled, true); await reason('Motivo interno');
  fail = Error('lost'); await press('Confirmar: Ocultar publicação'); assert.match(text(), /não repete a ação/); const lost = calls.at(-1); fail = null; await press('Confirmar: Ocultar publicação');
  assert.deepEqual(calls.filter(call => call[0] === 'decide'), [lost, lost], 'trying again sends the same request'); assert.deepEqual(lost, ['decide', 'request-1', 'thread', target, 'hide', 3, '2026-11-30T12:00:00.123456+00:00', 'Motivo interno'], 'the time of the last report goes back exactly as it came'); assert.match(text(), /Publicação ocultada/);
  await press('Encerrar sem ocultar'); await reason('Outro motivo'); answer = { ok: false, code: 'conflict' }; await press('Confirmar: Encerrar sem ocultar'); assert.match(text(), /mudou/); await press('Cancelar'); answer = { ok: false, code: 'forbidden_or_mfa' }; await press('Encerrar sem ocultar'); await reason('Outro motivo'); await press('Confirmar: Encerrar sem ocultar'); assert.equal(denied, 0, 'what was typed stays until the window closes'); await press('Cancelar'); assert.equal(denied, 1);
  answer = { ok: true }; rows = [entry({ content: { ...entry().content, hidden: true } })]; await press('Encerradas'); assert.deepEqual(calls.at(-1), ['read', 'closed', 0]); assert.ok(button('Restaurar publicação') && !button('Ocultar publicação')); assert.match(text(), /Oculta pela moderação/);
  rows = [entry({ content: null, author: null })]; await render(); assert.match(text(), /não existe mais/); assert.ok(!button('Ocultar publicação') && button('Encerrar sem ocultar'));
  rows = [entry({ kind: 'profile' })]; await render(); assert.ok(!button('Ocultar publicação')); rows = [entry({ author: { ...entry().author, protected: true } })]; await render(); assert.ok(!button('Ocultar publicação') && !button('Encerrar sem ocultar')); assert.match(text(), /Só o proprietário/); await render({ owner: true }); assert.ok(button('Ocultar publicação'));
  more = true; await render(); await press('Próxima página'); assert.deepEqual(calls.at(-1), ['read', 'open', 1]); await press('Página anterior'); assert.deepEqual(calls.at(-1), ['read', 'open', 0]);
  fail = new AdminError('denied', 'Acesso administrativo negado.'); await render(); assert.equal(denied, 2); assert.ok(!text().includes('Texto denunciado')); fail = null;
  await act(async () => view.unmount());

  // Off: the Admin has no such section and the app calls none of it.
  assert.equal(load('src/community/domain/serverFeatures.ts').COMMUNITY_MODERATION_ENABLED, false);
  assert.match(fs.readFileSync('src/admin/presentation/AdminScreen.tsx', 'utf8'), /\.\.\.\(COMMUNITY_MODERATION_ENABLED\?\[\{id:'reports'/);
  assert.equal(load('src/admin/domain/contracts.ts').SECTION_PERMISSION.reports, 'users.write');
  assert.match(fs.readFileSync(MIGRATION, 'utf8'), /NÃO APLICADA/);
}

(async () => {
  await server(); await screen();
  console.log('PASS community moderation (OFF, migration not applied): queue only for users.write with a recent second factor, only what was reported and never who reported it, hide/restore/close with repeat-safe requests and late reports, club reports, invite preview, OWNER-only for the administration, paused and banned accounts with the existing moderation, same permissions as before, audit without texts; Admin screen. Local Postgres and simulated screen.');
})().catch(error => { console.error(error); process.exitCode = 1; });
