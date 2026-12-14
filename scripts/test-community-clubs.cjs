// Community Etapa 3 no app: domínio de clubes/fóruns, gateway com cliente simulado e as telas (Clubes, Clube, Fóruns, Tópico)
// com gateway falso. Regras do servidor (marcos, bloqueio, limites) ficam em test-community-clubs-schema.cjs. Sem rede.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const CLUB = '10000000-0000-4000-8000-000000000001', THREAD = '20000000-0000-4000-8000-000000000001', POST = '30000000-0000-4000-8000-000000000001', COMMENT = '40000000-0000-4000-8000-000000000001';
const iso = '2026-11-16T10:00:00+00:00';
const domainLoad = require('./community-test-loader.cjs')();
const clubs = domainLoad('src/community/domain/clubs');
const { SupabaseCommunityGateway } = domainLoad('src/community/data/SupabaseCommunityGateway');
const name = (id, username, display = null) => ({ user_id: id, username, display_name: display });
const detailRow = (extra = {}) => ({ club: { id: CLUB, name: 'Clube de teste', description: 'Leitura combinada', book_title: 'Livro de teste', milestones: ['Parte 1', 'Parte 2', 'Parte 3'], owner_id: A, invite_code: 'ABCDE12345', ...extra.club },
  me: { role: 'owner', reached_milestone: 1, ...extra.me }, members: extra.members ?? [{ ...name(A, 'alice', 'Alice'), role: 'owner', reached_milestone: 1 }, { ...name(B, 'bob'), role: 'member', reached_milestone: 2 }] });

(async () => {
  // 1. Domínio.
  const detail = clubs.parseClubDetail(detailRow());
  assert.deepEqual(detail.club.milestones, ['Parte 1', 'Parte 2', 'Parte 3']); assert.equal(detail.members[1].displayName, null);
  assert.throws(() => clubs.parseClubDetail(detailRow({ club: { invite_code: null } })), e => e.kind === 'contract', 'dono sem código é contrato quebrado');
  assert.equal(clubs.parseClubDetail(detailRow({ club: { invite_code: null }, me: { role: 'member' } })).club.inviteCode, null);
  for (const bad of [detailRow({ club: { milestones: ['só um'] } }), detailRow({ me: { reached_milestone: 9 } }), detailRow({ club: { invite_code: 'curto' } }), { club: null }])
    assert.throws(() => clubs.parseClubDetail(bad), e => e.kind === 'contract');
  assert.deepEqual(clubs.parseMilestoneLines(' Parte 1 \n\n Parte 2\r\n'), ['Parte 1', 'Parte 2']);
  assert.throws(() => clubs.parseMilestoneLines('só uma'), e => e.kind === 'text');
  assert.throws(() => clubs.parseMilestoneLines(Array.from({ length: 13 }, (_, i) => `M${i}`).join('\n')), e => e.kind === 'text');
  assert.equal(clubs.normalizeInviteCode(' abcde-12345 '), 'ABCDE12345');
  assert.equal(clubs.publicLabel({ username: 'bob', displayName: null }), '@bob'); assert.equal(clubs.publicLabel({ username: 'alice', displayName: 'Alice' }), 'Alice · @alice');
  const comment = (id, milestone) => clubs.parseClubComment({ id, milestone, body: 'texto', created_at: iso, author: name(B, 'bob'), mine: false });
  assert.deepEqual(clubs.commentsByMilestone([comment(COMMENT, 2), comment('40000000-0000-4000-8000-000000000002', 1)], ['P1', 'P2', 'P3']).map(g => [g.milestone, g.label, g.comments.length]), [[1, 'P1', 1], [2, 'P2', 1]]);
  assert.match(clubs.CLUB_DRM_NOTICE, /própria cópia.*DRM/);

  // 2. Gateway: nomes de RPC, parâmetros, erros novos, sessão da conta.
  const calls = []; let next = { data: null, error: null }; let session = { user: { id: A } };
  const client = { auth: { getSession: async () => ({ data: { session }, error: null }) }, rpc: (fn, params) => { calls.push([fn, params]); return Promise.resolve(next); }, from: () => { throw new Error('sem tabela direta'); } };
  const gateway = new SupabaseCommunityGateway(client, A);
  next = { data: [{ club_id: CLUB, invite_code: 'ABCDE12345' }], error: null };
  assert.deepEqual(await gateway.createClub('Clube', '', 'Livro', ['P1', 'P2']), { clubId: CLUB, inviteCode: 'ABCDE12345' });
  assert.deepEqual(calls.at(-1), ['community_create_club', { p_name: 'Clube', p_description: '', p_book_title: 'Livro', p_milestones: ['P1', 'P2'] }]);
  next = { data: CLUB, error: null }; assert.equal(await gateway.joinClub('abcde 12345'), CLUB); assert.deepEqual(calls.at(-1), ['community_join_club', { p_invite_code: 'ABCDE12345' }]);
  const before = calls.length; await assert.rejects(gateway.joinClub('curto'), e => e.kind === 'target'); assert.equal(calls.length, before, 'código inválido nem chega ao servidor');
  next = { data: detailRow(), error: null }; assert.equal((await gateway.clubDetail(CLUB)).club.name, 'Clube de teste');
  next = { data: detailRow({ club: { id: '10000000-0000-4000-8000-000000000009' } }), error: null }; await assert.rejects(gateway.clubDetail(CLUB), e => e.kind === 'contract', 'servidor devolveu outro clube');
  await assert.rejects(gateway.clubDetail('nao-e-uuid'), e => e.kind === 'target');
  await assert.rejects(gateway.addClubComment(CLUB, 1, '   '), e => e.kind === 'text');
  next = { data: null, error: null }; await gateway.reportContent('post', POST, 'spam', '  algo  ');
  assert.deepEqual(calls.at(-1), ['community_report_content', { p_kind: 'post', p_id: POST, p_reason: 'spam', p_details: 'algo' }]);
  await assert.rejects(gateway.reportContent('livro', POST, 'spam', ''), e => e.kind === 'report');
  for (const [message, kind] of [['community:milestone', 'milestone'], ['community:text', 'text'], ['community:owner', 'owner'], ['community:report', 'report'], ['community:limit', 'limit']]) {
    next = { data: null, error: { code: 'P0001', message } }; await assert.rejects(gateway.setClubMilestone(CLUB, 1), e => e.kind === kind, message);
  }
  next = { data: { code: 'PGRST202' }, error: { code: 'PGRST202', message: 'Could not find the function public.community_list_threads in the schema cache' } };
  await assert.rejects(gateway.listThreads(''), e => e.kind === 'unavailable', 'servidor sem a migration');
  session = { user: { id: B } }; const guarded = calls.length; await assert.rejects(gateway.listMyClubs(), e => e.kind === 'session'); assert.equal(calls.length, guarded);

  // 3. Telas com gateway falso.
  const navigations = []; let params = { id: CLUB }; const shares = [], copies = []; let inviteFails = false;
  const palette = { background: '#f5f5f3', surface: '#fff', surfaceSecondary: '#f0f1f0', text: '#171a1d', secondaryText: '#5f6a70', border: '#d9ded9', accent: '#d97757', input: '#f8f9f8' };
  const fake = () => {
    const state = { log: [], clubs: [], detail: clubs.parseClubDetail(detailRow()), comments: [comment(COMMENT, 1)], threads: [], thread: null };
    return { state, gateway: {
      listMyClubs: async () => state.clubs,
      previewClub: async code => { state.log.push(['preview', code]); return { name: 'Clube de teste', bookTitle: 'Livro de teste' }; },
      joinClub: async code => { state.log.push(['join', code]); return CLUB; },
      createClub: async (n, d, b, m) => { state.log.push(['create', n, b, m]); return { clubId: CLUB, inviteCode: 'ABCDE12345' }; },
      clubDetail: async () => state.detail, listClubComments: async () => state.comments,
      setClubMilestone: async (id, n) => { state.log.push(['milestone', n]); state.detail = { ...state.detail, me: { ...state.detail.me, reachedMilestone: n } }; },
      addClubComment: async (id, m, body) => { state.log.push(['comment', m, body]); return COMMENT; },
      removeClubComment: async id => { state.log.push(['remove-comment', id]); state.comments = []; },
      removeClubMember: async (id, user) => { state.log.push(['remove-member', user]); },
      regenerateInvite: async () => { state.log.push(['regenerate']); return 'ZZZZZ99999'; },
      deleteClub: async () => { state.log.push(['delete']); }, leaveClub: async () => { state.log.push(['leave']); },
      reportContent: async (kind, id, reason, details) => { state.log.push(['report', kind, id, reason, details]); },
      report: async (user, reason) => { state.log.push(['report-person', user, reason]); }, block: async user => { state.log.push(['block', user]); },
      listThreads: async query => { state.log.push(['list-threads', query]); return state.threads; },
      createThread: async (t, b, s) => { state.log.push(['thread', t, b, s]); return THREAD; },
      threadDetail: async () => state.thread, addPost: async (id, body, s) => { state.log.push(['post', body, s]); return POST; },
      removeThread: async () => { state.log.push(['remove-thread']); }, removePost: async id => { state.log.push(['remove-post', id]); },
    } };
  };
  let net = fake();
  const context = { loading: false, error: null, refresh: async () => {}, service: {}, get social() { return net.gateway; }, view: { state: { profile: { userId: A } } } };
  const load = require('./community-test-loader.cjs')({ ...require('./community-ui-mocks.cjs')(React, { navigations, params: () => params, palette, context: () => context }),
    '../adapters/invite': { copyInvite: async value => { if (inviteFails) throw new Error('Não foi possível copiar.'); copies.push(value); }, shareInvite: async value => { shares.push(value); return true; } } });
  let renderer;
  const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const render = async Component => { if (renderer) await act(async () => renderer.unmount()); await act(async () => { renderer = create(React.createElement(Component)); }); await flush(); };
  const text = () => renderer.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  const button = label => renderer.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label);
  const press = async label => { const b = button(label); assert(b, `Botão ${label}\n${text()}`); await act(async () => b.props.onPress()); await flush(); };
  const type = async (label, value) => { const input = renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === label); assert(input, label); await act(async () => input.props.onChangeText(value)); };
  const { CommunityClubsScreen } = load('src/community/presentation/CommunityClubsScreen');
  const { CommunityNewClubScreen } = load('src/community/presentation/CommunityNewClubScreen');
  const { CommunityClubScreen } = load('src/community/presentation/CommunityClubScreen');
  const { CommunityForumsScreen } = load('src/community/presentation/CommunityForumsScreen');
  const { CommunityThreadScreen } = load('src/community/presentation/CommunityThreadScreen');

  // Textos dos trechos e dos avisos.
  const reading = load('src/community/domain/reading'), parts = ['Um', 'Dois', 'SEGREDO'];
  assert.deepEqual([0, 1, 2, 3, 4].map(n => reading.milestoneName(parts, n, 2)), ['Ainda não comecei', 'Um', 'Dois', 'Trecho 3 de 3', 'Ainda não comecei']); assert.equal(reading.milestoneName(parts, 3, 2, true), 'SEGREDO');
  assert.equal(reading.milestoneChange(2, 2), null); assert.match(reading.milestoneChange(0, 3), /3 trechos de uma vez/); assert.match(reading.milestoneChange(1, 2), /deste trecho/); assert.match(reading.milestoneChange(3, 1), /Nada é apagado/); assert.match(reading.milestoneChange(3, 0), /Todas as conversas/);
  assert.deepEqual([reading.readableMilestones(0), reading.readableMilestones(3)], [[], [3, 2, 1]]);
  assert.deepEqual([reading.resizeParts([], 1), reading.resizeParts(['Começo'], 3), reading.resizeParts([], 99).length], [['Parte 1', 'Parte 2'], ['Começo', 'Parte 2', 'Parte 3'], 12]);
  for (const good of ['/community', '/community/forums', '/community/people', '/community/club/' + CLUB, '/community/thread/' + THREAD]) assert.equal(reading.communityParent(good, 'x'), good);
  for (const bad of [undefined, null, ['/community'], '', '//evil', 'https://x', '/settings', '/community/club/../../admin', '/community/reader/a', '/community?x']) assert.equal(reading.communityParent(bad, '/community/people'), '/community/people', String(bad));
  assert.equal(reading.postDate(new Date(2026, 0, 5, 7, 9).getTime()), '05/01/2026 às 07:09');
  const { COMMUNITY_MODERATION_ENABLED } = load('src/community/domain/serverFeatures'); assert.equal(COMMUNITY_MODERATION_ENABLED, true, 'ligado desde a migração de 30/11');
  session = { user: { id: A } }; next = { data: null, error: null }; await gateway.reportContent('club', CLUB, 'spam', ''); assert.deepEqual(calls.at(-1), ['community_report_content', { p_kind: 'club', p_id: CLUB, p_reason: 'spam', p_details: '' }]);
  next = { data: { name: 'Clube de teste', book_title: 'Livro de teste' }, error: null }; assert.deepEqual(await gateway.previewClub('abcde-12345'), { name: 'Clube de teste', bookTitle: 'Livro de teste' }); assert.deepEqual(calls.at(-1), ['community_preview_club', { p_invite_code: 'ABCDE12345' }]);
  const choose = async (menu, item) => { await press(menu); await press(item); };

  // Clubes: primeiro uso, entrar com código e criar em três etapas.
  await render(CommunityClubsScreen); assert.match(text(), /Marque até onde você leu/); assert.match(text(), /própria cópia do livro/);
  await press('Tenho um convite'); assert.equal(button('Ver convite').props.disabled, true, 'sem código completo'); assert.ok(!button('Entrar no clube'), 'ver antes de entrar');
  await type('Código do convite', 'abcde-12345'); await press('Ver convite'); assert.deepEqual(net.state.log.at(-1), ['preview', 'abcde-12345']); assert.ok(!net.state.log.some(l => l[0] === 'join'), 'ver não é entrar'); assert.match(text(), /Livro de teste/); await press('Entrar no clube'); assert.deepEqual(net.state.log.at(-1), ['join', 'abcde-12345']); assert.equal(navigations.at(-1), `/community/club/${CLUB}`);
  await press('Criar um clube'); assert.equal(navigations.at(-1), '/community/new-club');
  await render(CommunityNewClubScreen); assert.equal(button('Continuar').props.disabled, true); await type('Título do livro', 'Livro de teste'); await type('Nome do clube', 'Clube novo'); await press('Continuar');
  await press('Menos um trecho'); await press('Menos um trecho'); assert.equal(button('Menos um trecho').props.disabled, true); await type('Nome do trecho 1', 'Início'); await type('Nome do trecho 2', 'Fim'); await press('Continuar');
  assert.ok(!net.state.log.some(l => l[0] === 'create'), 'nada é enviado antes da revisão'); await press('Criar clube'); assert.deepEqual(net.state.log.at(-1), ['create', 'Clube novo', 'Livro de teste', ['Início', 'Fim']]);
  net.state.clubs = [clubs.parseClubSummary({ club_id: CLUB, name: 'Clube de teste', book_title: 'Livro de teste', role: 'owner', reached_milestone: 1, milestone_count: 3 })];
  await render(CommunityClubsScreen); assert.ok(button('Livro de teste. Clube de teste · você está no trecho 1 de 3')); assert.ok(!/\d+ membros/.test(text()), 'sem contagem de membros');

  // Clube (dono): trecho com confirmação, comentário só até o trecho, menu de segurança, convite, membros sem progresso e exclusão.
  await render(CommunityClubScreen); assert.match(text(), /Você está em: Parte 1/); assert.ok(!/Parte 2|Parte 3/.test(text()), 'nomes dos próximos trechos ocultos');
  await press('Comentar'); assert.ok(button('Parte 1')); assert.ok(!button('Parte 2'), 'não comenta trecho ainda não alcançado');
  await type('Seu comentário', 'Gostei desta parte'); await press('Publicar comentário'); assert.deepEqual(net.state.log.at(-1), ['comment', 1, 'Gostei desta parte']);
  await press('Mudar meu trecho'); await press('Trecho 2 de 3'); await press('Continuar'); assert.ok(!net.state.log.some(l => l[0] === 'milestone'), 'mudar o trecho pede confirmação'); await press('Confirmar mudança'); assert.deepEqual(net.state.log.at(-1), ['milestone', 2]); assert.match(text(), /Você está em: Parte 2/);
  await press('Conversa: Parte 1'); await choose('Opções do comentário de @bob', 'Denunciar comentário'); await press('Assédio ou ofensa'); await press('Enviar denúncia'); assert.deepEqual(net.state.log.at(-1), ['report', 'club_comment', COMMENT, 'harassment', '']);
  await choose('Opções do comentário de @bob', 'Bloquear @bob'); assert.ok(!net.state.log.some(l => l[0] === 'block')); await press('Bloquear @bob'); assert.deepEqual(net.state.log.at(-1), ['block', B], 'bloqueia sem depender de perfil publicado');
  await choose('Opções do comentário de @bob', 'Remover comentário'); assert.ok(!net.state.log.some(l => l[0] === 'remove-comment'), 'remover pede confirmação'); await press('Remover comentário'); assert.deepEqual(net.state.log.at(-1), ['remove-comment', COMMENT]);
  await press('Membros'); assert.match(text(), /@bob/); assert.ok(!/Leu até|Ainda não marcou/.test(text()), 'ninguém vê até onde cada um leu'); assert.ok(!button('Opções de @alice'), 'sem menu para a própria pessoa');
  await choose('Opções de @bob', 'Denunciar @bob'); await press('Spam ou propaganda'); await press('Enviar denúncia'); assert.deepEqual(net.state.log.at(-1), ['report-person', B, 'spam']);
  await choose('Opções de @bob', 'Remover @bob do clube'); assert.ok(!net.state.log.some(l => l[0] === 'remove-member'), 'pede confirmação'); await press('Remover do clube'); assert.deepEqual(net.state.log.at(-1), ['remove-member', B]);
  await press('Sobre'); assert.match(text(), /ABCDE12345/); assert.ok(!button('Denunciar este clube'), 'ninguém denuncia o próprio clube'); await press('Copiar convite'); assert.match(copies.at(-1), /código ABCDE12345.*própria cópia/); assert.match(text(), /Convite copiado/);
  inviteFails = true; await press('Copiar convite'); assert.match(text(), /Não foi possível copiar/, 'nenhum toque fica sem resposta'); await press('Compartilhar convite'); assert.match(shares.at(-1), /ABCDE12345/);
  await press('Gerar outro código'); assert.ok(!net.state.log.some(l => l[0] === 'regenerate')); const confirmCode = renderer.root.findAllByType('Pressable').filter(n => n.props.accessibilityLabel === 'Gerar outro código').at(-1); await act(async () => confirmCode.props.onPress()); await flush(); assert.deepEqual(net.state.log.at(-1), ['regenerate']);
  const confirmLast = async label => { const b = renderer.root.findAllByType('Pressable').filter(n => n.props.accessibilityLabel === label).at(-1); await act(async () => b.props.onPress()); await flush(); };
  await press('Excluir o clube'); assert.ok(!net.state.log.some(l => l[0] === 'delete'), 'excluir pede confirmação'); await confirmLast('Excluir o clube'); assert.deepEqual(net.state.log.at(-1), ['delete']); assert.equal(navigations.at(-1), '/community');
  // Membro: sem código, sai com confirmação; sem trecho não vê nem escreve comentários.
  net = fake(); net.state.detail = clubs.parseClubDetail(detailRow({ club: { invite_code: null }, me: { role: 'member', reached_milestone: 0 } })); net.state.comments = [];
  await render(CommunityClubScreen); assert.match(text(), /Você ainda não começou/); assert.ok(!button('Comentar')); await press('Sobre'); assert.ok(!button('Copiar convite'));
  await press('Denunciar este clube'); await press('Spam ou propaganda'); await press('Enviar denúncia'); assert.deepEqual(net.state.log.at(-1), ['report', 'club', CLUB, 'spam', '']);
  await press('Sair do clube'); assert.ok(!net.state.log.some(l => l[0] === 'leave')); await confirmLast('Sair do clube'); assert.deepEqual(net.state.log.at(-1), ['leave']);

  // Fóruns: lista primeiro, spoiler ligado por padrão, título oculto e busca.
  net = fake(); await render(CommunityForumsScreen); assert.match(text(), /Ainda não há tópicos/);
  await press('Novo tópico'); assert.equal(renderer.root.findByType('Switch').props.value, true, 'spoiler começa ligado'); await type('Título', 'Um tópico'); await type('Texto', 'Conteúdo');
  await press('Publicar tópico'); assert.deepEqual(net.state.log.at(-1), ['thread', 'Um tópico', 'Conteúdo', true]); assert.equal(navigations.at(-1), `/community/thread/${THREAD}`);
  net.state.threads = [clubs.parseThreadSummary({ id: THREAD, title: 'Um tópico', contains_spoilers: true, created_at: iso, author: name(B, 'bob'), mine: false })];
  await type('Buscar pelo título', 'tópico'); await press('Buscar'); assert.deepEqual(net.state.log.at(-1), ['list-threads', 'tópico']);
  assert.match(text(), /Tópico com spoiler/); assert.ok(!text().includes('Um tópico'), 'título oculto'); await press('Mostrar título'); assert.match(text(), /Um tópico/);

  // Tópico: título e texto escondidos até pedir; denunciar sem motivo marcado; remover com confirmação; resposta.
  net.state.thread = clubs.parseThreadDetail({ thread: { id: THREAD, title: 'Um tópico', body: 'O segredo do fim', contains_spoilers: true, created_at: iso, author: name(B, 'bob'), mine: false },
    posts: [{ id: POST, body: 'Minha resposta', contains_spoilers: false, created_at: iso, author: name(A, 'alice'), mine: true }] });
  params = { id: THREAD }; await render(CommunityThreadScreen);
  assert.ok(!text().includes('O segredo do fim') && !text().includes('Um tópico'), 'spoiler escondido'); await press('Contém spoiler · mostrar'); assert.match(text(), /O segredo do fim/); assert.match(text(), /Um tópico/);
  await choose('Opções do tópico de @bob', 'Denunciar tópico'); assert.equal(button('Enviar denúncia').props.disabled, true, 'sem motivo não envia'); await press('Spam ou propaganda'); await press('Enviar denúncia'); assert.deepEqual(net.state.log.at(-1), ['report', 'thread', THREAD, 'spam', '']);
  await choose('Opções da sua resposta', 'Remover resposta'); assert.ok(!net.state.log.some(l => l[0] === 'remove-post')); await press('Remover resposta'); assert.deepEqual(net.state.log.at(-1), ['remove-post', POST]);
  await press('Responder'); await type('Sua resposta', 'Nova resposta'); await press('Publicar resposta'); assert.deepEqual(net.state.log.at(-1), ['post', 'Nova resposta', true]);
  for (const b of renderer.root.findAllByType('Pressable')) assert.ok(b.props.accessibilityLabel, 'todo botão tem rótulo');
  // Mais de 500 mensagens no servidor: a tela avisa que as antigas ficaram de fora (14/12/2026).
  assert.doesNotMatch(text(), /mais recentes/); const reply = net.state.thread.posts[0] ?? { id: POST, body: 'x', containsSpoilers: false, createdAt: 1, author: clubs.parsePublicName(name(A, 'alice')), mine: true };
  net.state.thread = { ...net.state.thread, posts: Array.from({ length: 500 }, (_, n) => ({ ...reply, id: 'p' + n })) }; await render(CommunityThreadScreen); assert.match(text(), /até as 500 mensagens mais recentes/);
  await act(async () => renderer.unmount());

  // Rotas e início da Comunidade.
  const layout = fs.readFileSync('app/(tabs)/community/_layout.tsx', 'utf8');
  for (const route of ['index', 'clubs', 'new-club', 'club/[id]', 'forums', 'thread/[id]', 'people', 'reader/[username]']) { assert.ok(layout.includes(`name="${route}"`), route); assert.ok(fs.existsSync(`app/(tabs)/community/${route}.tsx`), route); }
  console.log('PASS community clubs/forums app: contrato validado, gateway com RPCs e erros novos, sessão da conta; telas de clubes (criar, entrar, marcos, comentários até o marco, código, moderação com confirmação) e fóruns (spoiler escondido, responder, remover, denunciar). Sem rede.');
})().catch(error => { console.error(error); process.exit(1); });
