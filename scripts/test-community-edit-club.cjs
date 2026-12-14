// Comunidade: editar um clube (14/12/2026). Migrations reais num Postgres local (PGlite), contas fictícias; depois o gateway e as telas, com a
// função ligada e desligada. Não conecta ao Supabase e não comprova a implantação.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs'), loader = require('./community-test-loader.cjs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

async function server() {
  const { db, as, ids } = await fixture({ quota: true });
  const migrate = async name => { await db.exec('reset role'); await db.exec(fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8')); };
  for (const name of ['20261117120000_account_deletion', '20261129120000_account_moderation', '202610130001_community_foundation', '20261112120000_community_social_graph', '20261116120000_community_clubs_forums', '20261130180000_community_moderation', '20261201120000_community_reading_together', '20261214120000_community_latest_messages']) await migrate(name);
  for (const name of ['user', 'second', 'admin']) await db.query('update public.profiles set username=$1 where id=$2', [name + '_ficticio', ids[name]]);
  const raw = async (sql, args = []) => { await db.exec('reset role'); return (await db.query(sql, args)).rows; };
  const call = async (name, ...args) => Object.values((await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args)).rows[0])[0];
  const functions = () => raw("select p.oid::regprocedure::text as f, md5(pg_get_functiondef(p.oid)) as body, coalesce(array_to_string(array(select a::text from unnest(p.proacl) a order by 1), ','), '') as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.prokind = 'f' order by 1");

  await as('user'); const club = (await db.query("select * from public.community_create_club('Clube fictício', 'Combinado', 'Livro', array['Parte 1', 'Parte 2'])")).rows[0], id = club.club_id;
  await as('second'); await call('community_join_club', club.invite_code); await call('community_set_club_milestone', id, 2); await call('community_add_club_comment', id, 2, 'Comentário fictício');
  // No Supabase, o anônimo ganha execução de toda função nova: a migration precisa tirar.
  await db.exec('reset role; alter default privileges in schema public grant execute on functions to anon'); const before = await functions(); await migrate('20261214180000_community_edit_club'); const after = await functions();
  assert.deepEqual(after.filter(row => !row.f.startsWith('community_update_club')), before, 'nenhuma função que já existia muda'); assert.equal(after.length, before.length + 1);

  const edit = (...args) => call('community_update_club', id, ...args), detail = async name => { await as(name); return call('community_club_detail', id); };
  await as('user'); await edit('  Clube corrigido ', ' Uma parte por semana ', ' Dom Casmurro ', [' Capítulos 1 a 20 ', 'Capítulos 21 a 60', 'Até o fim']);
  const seen = await detail('second');
  assert.deepEqual([seen.club.name, seen.club.description, seen.club.book_title, seen.club.milestones], ['Clube corrigido', 'Uma parte por semana', 'Dom Casmurro', ['Capítulos 1 a 20', 'Capítulos 21 a 60', 'Até o fim']]);
  assert.equal(seen.me.reached_milestone, 2, 'cada pessoa continua no mesmo ponto'); assert.equal((await call('community_list_club_comments', id))[0].milestone, 2); assert.equal(seen.members.length, 2);
  assert.equal((await detail('user')).club.invite_code, club.invite_code, 'o convite continua o mesmo');
  // O que o servidor recusa, sem gravar nada.
  const good = ['Nome', '', 'Livro', ['a', 'b', 'c']], same = JSON.stringify((await detail('user')).club);
  for (const [why, args] of [['menos trechos', ['Nome', '', 'Livro', ['a', 'b']]], ['trechos demais', ['Nome', '', 'Livro', Array(13).fill('x')]], ['sem trechos', ['Nome', '', 'Livro', null]], ['trecho vazio', ['Nome', '', 'Livro', ['a', ' ', 'c']]], ['trecho longo', ['Nome', '', 'Livro', ['a', 'b', 'x'.repeat(121)]]],
    ['nome curto', ['N', '', 'Livro', ['a', 'b', 'c']]], ['combinado longo', ['Nome', 'x'.repeat(601), 'Livro', ['a', 'b', 'c']]], ['sem livro', ['Nome', '', '  ', ['a', 'b', 'c']]]]) await assert.rejects(edit(...args), /community:text/, why);
  await as('second'); await assert.rejects(edit(...good), /community:target/, 'membro não edita'); await as('admin'); await assert.rejects(edit(...good), /community:target/, 'nem quem é de fora');
  await as(null); await assert.rejects(edit(...good), /permission denied/);
  await raw('update public.community_clubs set hidden_at = now()'); await as('user'); await assert.rejects(edit(...good), /community:target/, 'clube oculto pela moderação'); await raw('update public.community_clubs set hidden_at = null');
  assert.equal(JSON.stringify((await detail('user')).club), same);
  // Quem criou sai: passa a editar quem cuida do clube.
  await as('user'); await call('community_leave_club', id); await assert.rejects(edit(...good), /community:target/); await as('second'); await edit(...good); assert.equal((await detail('second')).club.name, 'Nome');
}

async function app() {
  const A = '00000000-0000-4000-8000-00000000000a', CLUB = '10000000-0000-4000-8000-000000000001', plain = loader(), clubs = plain('src/community/domain/clubs'), real = plain('src/community/domain/serverFeatures');
  const { SupabaseCommunityGateway } = plain('src/community/data/SupabaseCommunityGateway'), sent = [];
  const gateway = new SupabaseCommunityGateway({ auth: { getSession: async () => ({ data: { session: { user: { id: A } } }, error: null }) }, rpc: async (...call) => { sent.push(call); return { data: null, error: null }; } }, A);
  await gateway.updateClub(CLUB, 'Nome', 'Combinado', 'Livro', ['a', 'b']); assert.deepEqual(sent, [['community_update_club', { p_club: CLUB, p_name: 'Nome', p_description: 'Combinado', p_book_title: 'Livro', p_milestones: ['a', 'b'] }]]);
  await assert.rejects(gateway.updateClub('outro', 'Nome', '', 'Livro', ['a', 'b']), error => error.kind === 'target'); assert.equal(sent.length, 1);

  const screen = async (on, role = 'owner') => {
    const log = []; let fail = false, club = { id: CLUB, name: 'Clube de teste', description: 'Combinado', bookTitle: 'Livro de teste', milestones: ['Parte 1', 'Parte 2', 'Parte 3'], ownerId: A, inviteCode: role === 'owner' ? 'ABCDE12345' : null };
    const social = { clubDetail: async () => ({ club, me: { role, reachedMilestone: 1, sharesMilestone: false }, members: [] }), listClubComments: async () => [], createClub: async () => { throw Error('não usado'); },
      updateClub: async (id, name, description, bookTitle, milestones) => { log.push([id, name, description, bookTitle, milestones]); if (fail) throw new (load('src/community/domain/social').SocialError)('network'); club = { ...club, name, description, bookTitle, milestones }; } };
    const context = { loading: false, error: null, refresh: async () => {}, service: {}, social, view: { state: { profile: { userId: A } } } };
    const load = loader({ ...require('./community-ui-mocks.cjs')(React, { navigations: [], params: () => ({ id: CLUB }), palette: new Proxy({}, { get: () => '#123' }), context: () => context }), '../adapters/invite': {}, '../domain/serverFeatures': { ...real, COMMUNITY_CLUB_EDIT_ENABLED: on } });
    let renderer; const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const show = async Component => { await act(async () => { renderer = create(React.createElement(Component)); }); await flush(); };
    const button = label => renderer.root.findAllByType('Pressable').filter(node => node.props.accessibilityLabel === label).at(-1), input = label => renderer.root.findAllByType('TextInput').find(node => node.props.accessibilityLabel === label);
    return { load, show, log, button, input, setFail: value => { fail = value; }, text: () => renderer.root.findAllByType('Text').map(node => [node.props.children].flat().join('')).join('\n'),
      press: async label => { assert.ok(button(label), label); await act(async () => button(label).props.onPress()); await flush(); }, type: async (label, value) => { assert.ok(input(label), label); await act(async () => input(label).props.onChangeText(value)); } };
  };
  assert.equal(real.COMMUNITY_CLUB_EDIT_ENABLED, true, 'ligado em 14/12/2026, com a migração aplicada e conferida');
  for (const [on, role] of [[false, 'owner'], [true, 'member']]) { const page = await screen(on, role); await page.show(page.load('src/community/presentation/CommunityClubScreen').CommunityClubScreen); await page.press('Sobre'); assert.ok(!page.button('Editar o clube')); }

  const page = await screen(true); await page.show(page.load('src/community/presentation/CommunityClubScreen').CommunityClubScreen); await page.press('Sobre'); await page.press('Editar o clube');
  assert.equal(page.input('Título do livro').props.value, 'Livro de teste'); assert.equal(page.input('Nome do trecho 3').props.value, 'Parte 3'); assert.equal(page.button('Salvar alterações').props.disabled, true, 'nada mudou');
  assert.equal(page.button('Menos um trecho').props.disabled, true, 'os trechos gravados não saem'); await page.press('Mais um trecho'); assert.equal(page.input('Nome do trecho 4').props.value, 'Parte 4'); assert.equal(page.button('Menos um trecho').props.disabled, false, 'o que acabou de entrar sai');
  await page.type('Nome do trecho 1', '  '); assert.equal(page.button('Salvar alterações').props.disabled, true); await page.type('Nome do trecho 1', ' Capítulos 1 a 20 '); await page.type('Nome do clube', 'N'); assert.equal(page.button('Salvar alterações').props.disabled, true); await page.type('Nome do clube', ' Clube corrigido ');
  page.setFail(true); await page.press('Salvar alterações'); assert.match(page.text(), /internet|conexão/i); assert.equal(page.input('Nome do clube').props.value, ' Clube corrigido ', 'a falha não apaga o que foi escrito');
  page.setFail(false); await page.press('Salvar alterações'); assert.deepEqual(page.log.at(-1), [CLUB, 'Clube corrigido', 'Combinado', 'Livro de teste', ['Capítulos 1 a 20', 'Parte 2', 'Parte 3', 'Parte 4']]);
  assert.ok(!page.input('Nome do clube')); assert.match(page.text(), /Clube atualizado para todos os membros/); assert.match(page.text(), /Clube corrigido/);

  // A revisão de um clube novo diz o que é verdade em cada caso.
  for (const on of [false, true]) {
    const form = await screen(on); await form.show(form.load('src/community/presentation/CommunityNewClubScreen').CommunityNewClubScreen); await form.type('Título do livro', 'Livro'); await form.type('Nome do clube', 'Clube'); await form.press('Continuar'); await form.press('Continuar');
    assert.equal(/não pode ser editado/.test(form.text()), !on); assert.equal(/acrescentar trechos, mas não tirar/.test(form.text()), on);
  }
}

server().then(app).then(() => console.log('PASS community edit club: only who looks after the club edits it, existing parts keep their number, places and comments, other functions untouched, form keeps the text on failure, hidden while the server lacks it. Local Postgres only.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
