// Leitura em conjunto (30/11/2026, tarefa 8): permissão para mostrar o trecho e saída de quem criou o clube, nas migrations reais sobre um
// PostgreSQL local (PGlite), com duas contas artificiais apagadas no fim. Também a tela e o gateway, com a chave desligada e ligada.
// Nunca fala com o Supabase; não comprova Auth, PostgREST, RLS gerenciada nem a aplicação da migration.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { localServer } = require('./reading-together-local.cjs');

async function server() {
  const s = await localServer({ readingTogether: false }), { raw, as, db, ids, id } = s;
  const call = async (name, ...args) => Object.values((await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0])[0];
  const create = async name => (await db.query("select * from public.community_create_club($1, '', 'Cinco Minutos', array['Capítulo I', 'Capítulo II', 'Capítulo III'])", [name])).rows[0];
  const grants = () => raw("select p.oid::regprocedure::text as f, coalesce(array_to_string(array(select a::text from unnest(p.proacl) a order by 1), ','), '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'aldus_admin_private')");
  const { a, b } = await s.createAccounts(), member = (detail, person) => detail.members.find(item => item.user_id === person.id);
  await raw("update public.profiles set username='terceira_ficticia' where id=$1", [ids.second]); await raw("update public.profiles set username='quarta_ficticia' where id=$1", [ids.user]);

  // --- O servidor de hoje: envia o trecho de todos e não deixa quem criou sair. É o que a migration corrige ---
  await as(a.id); const old = await create('Clube antigo'); await as(b.id); await call('community_join_club', old.invite_code); await call('community_set_club_milestone', old.club_id, 2);
  await as(a.id); assert.equal(member(await call('community_club_detail', old.club_id), b).reached_milestone, 2, 'hoje o servidor envia o trecho sem permissão'); await assert.rejects(call('community_leave_club', old.club_id), /community:owner/);

  // --- Migration: mesmos nomes, parâmetros e permissões; clubes antigos ganham quem criou e ninguém passa a mostrar o trecho ---
  const before = await grants(); await s.migrate(); const after = new Map((await grants()).map(row => [row.f, row.acl]));
  for (const row of before) assert.equal(after.get(row.f), row.acl, 'mesma função e permissão: ' + row.f);
  assert.deepEqual([...after.keys()].filter(f => !before.some(row => row.f === f)).sort(), ['community_club_creator()', 'community_set_milestone_sharing(uuid,boolean)']);
  assert.deepEqual(await raw('select owner_id, created_by from public.community_clubs where id=$1', [old.club_id]), [{ owner_id: a.id, created_by: a.id }]);
  assert.deepEqual(await raw('select distinct shares_milestone from public.community_club_members'), [{ shares_milestone: false }]);

  // --- O trecho: só com permissão de cada pessoa, por clube, e desligar vale na hora ---
  const detail = (who, club = old.club_id) => as(who.id).then(() => call('community_club_detail', club));
  assert.deepEqual([member(await detail(a), b).reached_milestone, member(await detail(b), b).reached_milestone], [0, 2], 'só a própria pessoa recebe o trecho');
  await as(b.id); await call('community_set_milestone_sharing', old.club_id, true);
  let seen = await detail(a); assert.deepEqual([member(seen, b).reached_milestone, member(seen, b).shares_milestone, seen.me.shares_milestone], [2, true, false]);
  await as(a.id); await call('community_set_club_milestone', old.club_id, 1); assert.equal(member(await detail(b), a).reached_milestone, 0, 'a permissão de uma não vale para a outra');
  await as(b.id); const other = await create('Outro clube'); await call('community_set_club_milestone', other.club_id, 3); await as(a.id); await call('community_join_club', other.invite_code);
  assert.deepEqual(await raw('select created_by from public.community_clubs where id=$1', [other.club_id]), [{ created_by: b.id }], 'um clube novo também guarda quem criou');
  // B já participa dos dois clubes quando muda a permissão de um deles.
  await as(b.id); await call('community_set_milestone_sharing', old.club_id, true);
  assert.deepEqual([member(await detail(a), b).reached_milestone, member(await detail(a, other.club_id), b).reached_milestone], [2, 0], 'vale só no clube em que a pessoa permitiu');
  await as(b.id); await call('community_set_milestone_sharing', old.club_id, false); seen = await detail(a); assert.deepEqual([member(seen, b).reached_milestone, member(seen, b).shares_milestone], [0, false]);
  await as(b.id); await assert.rejects(call('community_set_milestone_sharing', old.club_id, null), /community:text/);
  await as('second'); for (const value of [true, false]) await assert.rejects(call('community_set_milestone_sharing', old.club_id, value), /community:target/, 'quem não é membro');
  await as(null); await assert.rejects(call('community_set_milestone_sharing', old.club_id, true), /permission denied/);
  await as(b.id); await assert.rejects(db.query('update public.community_club_members set shares_milestone = true'), /permission denied/); await assert.rejects(call('community_club_creator'), /permission denied|trigger/);

  // --- Saída de quem cuida: a conversa continua, o membro ATIVO mais antigo assume, e cada um mantém o que era seu ---
  await as('second'); await call('community_join_club', old.invite_code); await as(b.id); await call('community_set_club_milestone', old.club_id, 2);
  await raw("update public.community_club_members set joined_at = now() - interval '2 days' where club_id=$1 and user_id=$2", [old.club_id, b.id]);
  await as(a.id); const comment = await call('community_add_club_comment', old.club_id, 1, 'Comentário de A'); await as(b.id); await call('community_add_club_comment', old.club_id, 1, 'Comentário de B');
  await call('community_report_content', 'club', old.club_id, 'spam', '');
  await raw("update public.profiles set account_status='disabled' where id=$1", [b.id]); await as(a.id);
  const tx = async work => { await db.exec('begin'); try { await work(); } finally { await db.exec('rollback'); } };
  await tx(async () => { await call('community_leave_club', old.club_id); await db.exec('reset role'); assert.equal((await db.query('select owner_id from public.community_clubs where id=$1', [old.club_id])).rows[0].owner_id, ids.second, 'uma conta pausada não assume'); });
  await raw("update public.profiles set account_status='active' where id=$1", [b.id]);
  await as(a.id); await call('community_leave_club', old.club_id);
  await assert.rejects(call('community_club_detail', old.club_id), /community:target/, 'A não vê mais o clube'); await assert.rejects(call('community_list_club_comments', old.club_id), /community:target/);
  seen = await detail(b); assert.deepEqual([seen.me.role, seen.me.reached_milestone, seen.club.owner_id, seen.club.invite_code], ['owner', 2, b.id, old.invite_code]); assert.equal(member(seen, a), undefined);
  assert.deepEqual((await call('community_list_club_comments', old.club_id)).map(item => [item.id === comment, item.body]), [[true, 'Comentário de A'], [false, 'Comentário de B']], 'o histórico continua');
  assert.equal((await raw("select count(*)::int as n from public.community_club_members where club_id=$1 and role='owner'", [old.club_id]))[0].n, 1);
  assert.deepEqual(await raw('select created_by from public.community_clubs where id=$1', [old.club_id]), [{ created_by: a.id }]);
  await as('owner'); const queue = await call('aldus_community_reports_read', 'open', 0), club = queue.rows.find(row => row.kind === 'club');
  assert.equal(club.author.username, 'leitor_a', 'o Admin vê quem escreveu o nome do clube, não quem cuida dele agora');
  // Sem privilégio depois de sair: A volta só como membro.
  await as(a.id); for (const work of [() => call('community_delete_club', old.club_id), () => call('community_regenerate_invite', old.club_id), () => call('community_remove_club_member', old.club_id, b.id)]) await assert.rejects(work(), /community:target/);
  await call('community_join_club', old.invite_code); assert.deepEqual([(await detail(a)).me.role, (await detail(a)).me.reached_milestone, (await detail(a)).me.shares_milestone], ['member', 0, false], 'voltar não recupera nada antigo');
  await as(a.id); await call('community_leave_club', old.club_id); assert.equal((await detail(b)).me.role, 'owner', 'a saída de um membro não troca quem cuida');

  // Sozinha, ou só com contas pausadas: não sai, e nada muda. Clube oculto pela moderação: não passa adiante, mas um membro ainda sai.
  await as('user'); const alone = await create('Sozinha'); await assert.rejects(call('community_leave_club', alone.club_id), /community:owner/);
  await as('second'); await call('community_join_club', alone.invite_code); await raw("update public.profiles set account_status='disabled' where id=$1", [ids.second]);
  await as('user'); await assert.rejects(call('community_leave_club', alone.club_id), /community:owner/); assert.equal((await call('community_club_detail', alone.club_id)).me.role, 'owner');
  await raw("update public.profiles set account_status='active' where id=$1", [ids.second]); await raw('update public.community_clubs set hidden_at = now() where id=$1', [alone.club_id]);
  await as('user'); await assert.rejects(call('community_leave_club', alone.club_id), /community:target/); await assert.rejects(call('community_set_milestone_sharing', alone.club_id, true), /community:target/);
  assert.deepEqual(await raw('select owner_id from public.community_clubs where id=$1', [alone.club_id]), [{ owner_id: ids.user }]);
  await as('second'); await call('community_leave_club', alone.club_id);

  // Quem criou exclui a conta depois de sair: o clube de B continua; na fila, o autor fica vazio em vez de virar B.
  await as(a.id); const kept = await create('Continua'); await as('second'); await call('community_join_club', kept.invite_code); await call('community_report_content', 'club', kept.club_id, 'other', '');
  await as(a.id); await call('community_leave_club', kept.club_id); await as('owner');
  assert.equal((await call('aldus_community_reports_read', 'open', 0)).rows.find(row => row.target === kept.club_id).author.username, 'leitor_a');
  const removed = await s.removeAccounts({ a, b }); assert.equal(removed.accounts, 2); assert.ok(removed.content >= 3);
  assert.deepEqual(await raw('select owner_id, created_by from public.community_clubs where id=$1', [kept.club_id]), [{ owner_id: ids.second, created_by: null }]);
  await as('owner'); assert.equal((await call('aldus_community_reports_read', 'open', 0)).rows.find(row => row.target === kept.club_id).author, null);
  assert.deepEqual(await raw("select email from auth.users where email like '%@teste.local'"), []);
  await db.close();
}

/** A tela do clube e o gateway com a chave desligada e ligada (como vai ao ar). */
async function screen() {
  const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer'); global.IS_REACT_ACT_ENVIRONMENT = true;
  const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', CLUB = '10000000-0000-4000-8000-000000000001';
  const plain = require('./community-test-loader.cjs')();
  assert.equal(plain('src/community/domain/serverFeatures').COMMUNITY_READING_TOGETHER_ENABLED, true, 'ligada junto com os textos que explicam a função');
  const legal = fs.readFileSync('src/legal/legalContent.ts', 'utf8');
  for (const text of ['só aparece para os outros membros se você permitir', 'os clubes dos quais você cuida no momento da exclusão', 'O membro ativo que está no clube há mais tempo passa a cuidar dele']) assert.ok(legal.includes(text), 'a função ligada precisa do texto: ' + text);
  assert.ok(!legal.includes('incluindo os clubes criados por você'), 'o texto antigo da exclusão não vale com a função ligada');
  const clubs = plain('src/community/domain/clubs'), row = (me, members) => ({ club: { id: CLUB, name: 'Clube', description: '', book_title: 'Livro', milestones: ['Um', 'Dois', 'SEGREDO'], owner_id: A, invite_code: 'ABCDE12345' }, me, members });
  const person = (user_id, username, extra) => ({ user_id, username, display_name: null, role: 'member', reached_milestone: 0, ...extra });
  const today = clubs.parseClubDetail(row({ role: 'owner', reached_milestone: 1 }, [person(B, 'bob', { reached_milestone: 2 })]));
  assert.deepEqual([today.me.sharesMilestone, today.members[0].sharedMilestone], [false, null], 'o trecho que o servidor de hoje envia não conta como permissão');
  assert.deepEqual([true, false, undefined, 'true'].map(shares_milestone => clubs.parseClubDetail(row({ role: 'owner', reached_milestone: 1 }, [person(B, 'bob', { reached_milestone: 2, shares_milestone })])).members[0].sharedMilestone), [2, null, null, null]);

  const palette = new Proxy({}, { get: () => '#123' }), features = on => ({ COMMUNITY_MODERATION_ENABLED: true, COMMUNITY_READING_TOGETHER_ENABLED: on });
  for (const on of [false, true]) {
    const calls = [], client = { auth: { getSession: async () => ({ data: { session: { user: { id: A } } }, error: null }) }, rpc: async (...args) => { calls.push(args); return { data: null, error: null }; } };
    const { SupabaseCommunityGateway } = require('./community-test-loader.cjs')({ '../domain/serverFeatures': features(on) })('src/community/data/SupabaseCommunityGateway');
    const share = new SupabaseCommunityGateway(client, A).setMilestoneSharing(CLUB, true);
    if (on) { await share; assert.deepEqual(calls, [['community_set_milestone_sharing', { p_club: CLUB, p_share: true }]]); } else { await assert.rejects(share, e => e.kind === 'unavailable'); assert.deepEqual(calls, [], 'desligada, nada é chamado'); }

    const log = []; let fail = false, me = { role: 'owner', reached_milestone: 1, shares_milestone: false };
    let members = [person(A, 'alice', { role: 'owner' }), person(B, 'bob', { reached_milestone: 1, shares_milestone: true }), person(A.replace(/a$/, 'c'), 'carla', { reached_milestone: 3, shares_milestone: true }), person(A.replace(/a$/, 'd'), 'davi', { shares_milestone: true }), person(A.replace(/a$/, 'e'), 'eva', { reached_milestone: 2 })];
    const gateway = { clubDetail: async () => clubs.parseClubDetail(row(me, members)), listClubComments: async () => [], leaveClub: async () => { log.push('leave'); }, deleteClub: async () => { log.push('delete'); },
      setMilestoneSharing: async (_, value) => { log.push(['share', value]); if (fail) throw Error('rede'); me = { ...me, shares_milestone: value }; } };
    const context = { loading: false, error: null, refresh: async () => {}, service: {}, social: gateway, view: { state: { profile: { userId: A } } } };
    const load = require('./community-test-loader.cjs')({ ...require('./community-ui-mocks.cjs')(React, { navigations: [], params: () => ({ id: CLUB }), palette, context: () => context }),
      '../adapters/invite': {}, '../domain/serverFeatures': features(on) });
    const { CommunityClubScreen } = load('src/community/presentation/CommunityClubScreen'); let view;
    const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const render = async () => { if (view) await act(async () => view.unmount()); await act(async () => { view = create(React.createElement(CommunityClubScreen)); }); await flush(); };
    const text = () => view.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
    const buttons = label => view.root.findAllByType('Pressable').filter(n => n.props.accessibilityLabel === label);
    const press = async label => { assert.ok(buttons(label).length, `${label}\n${text()}`); await act(async () => { buttons(label).at(-1).props.onPress(); }); await flush(); };
    const toggle = async value => { await act(async () => { view.root.findByType('Switch').props.onValueChange(value); }); await flush(); };
    await render(); await press('Membros');
    if (!on) {
      assert.equal(view.root.findAllByType('Switch').length, 0); assert.ok(!/Está em|Ainda não começou\n|Cuida do clube/.test(text()), 'desligada, nada novo aparece'); assert.match(text(), /Criou o clube/);
      await press('Sobre'); assert.equal(buttons('Sair do clube').length, 0, 'como no servidor de hoje'); assert.equal(buttons('Excluir o clube').length, 1); assert.match(text(), /Ninguém vê até onde você leu/);
    } else {
      assert.equal(view.root.findByType('Switch').props.value, false, 'começa desligada'); assert.match(text(), /Cuida do clube/);
      assert.deepEqual(text().match(/Está em: .*/g), ['Está em: Um', 'Está em: Trecho 3 de 3'], 'o nome de um trecho que eu ainda não li continua oculto'); assert.equal(text().match(/Ainda não começou/g).length, 1, 'quem não permitiu não aparece como "não começou"');
      fail = true; await toggle(true); assert.equal(view.root.findByType('Switch').props.value, false, 'sem a resposta do servidor, não aparece como ligada'); assert.match(text(), /Não foi possível concluir/);
      fail = false; await toggle(true); assert.equal(view.root.findByType('Switch').props.value, true); assert.match(text(), /agora veem/); await toggle(false); assert.match(text(), /não veem mais/); assert.deepEqual(log, [['share', true], ['share', true], ['share', false]]);
      await press('Sobre'); assert.match(text(), /se você permitir/); await press('Sair do clube'); assert.match(text(), /membro ativo mais antigo passa a cuidar dele/); assert.equal(log.includes('leave'), false, 'pede confirmação');
      await press('Sair do clube'); assert.equal(log.at(-1), 'leave'); assert.equal(log.includes('delete'), false);
      members = members.slice(0, 1); await render(); await press('Sobre'); assert.equal(buttons('Sair do clube').length, 0, 'sozinha, só excluir'); assert.equal(buttons('Excluir o clube').length, 1);
      members = [person(A, 'alice', {}), person(B, 'bob', { role: 'owner' })]; me = { ...me, role: 'member' }; await render(); await press('Sobre'); await press('Sair do clube'); assert.ok(!/cuidar dele/.test(text()), 'membro comum sai como antes'); assert.equal(buttons('Excluir o clube').length, 0);
    }
    await act(async () => view.unmount());
  }
}

(async () => {
  // O roteiro no navegador faz parte do que roda antes de publicar e no CI, sempre depois do export.
  const before = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['verify:publish'], ci = fs.readFileSync('.github/workflows/validate.yml', 'utf8');
  for (const steps of [before, ci]) assert.ok(steps.indexOf('export:web') > 0 && steps.indexOf('npm run test:reading-together:web') > steps.indexOf('export:web'));
  await server(); await screen();
  console.log('PASS reading together (ON, with its texts): progress is sent only with each person\'s permission, per club; when the person in charge leaves, the oldest active member takes over and the conversation stays; the report queue keeps who wrote the club; two artificial accounts created and removed with nothing left. Local PGlite only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
