// Painel "Hoje" (plano Bitlab, Onda 3, B4): todo número vem de um registro; ilegível (undefined), nunca medido (null) e zero são
// frases diferentes; nada de páginas nem velocidade; "Ocultar porcentagem e páginas" esconde minutos e progresso; cada linha leva ao lugar.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
const at = (day, hour) => new Date(2026, 11, day, hour).getTime();
const session = (id, startedAt, activeSeconds) => ({ id, bookId: 'a', format: 'epub', startedAt, endedAt: startedAt + activeSeconds * 1000, activeSeconds, focusGoalMinutes: null, focusGoalReached: null });
const book = (id, extra) => ({ id, title: 'Livro ' + id, author: 'Autora', progress: 0, lastOpenedDate: 0, ...extra });
const card = (id, dueAt, extra) => ({ id, deckId: 'd', title: 't', statement: 's', isTrue: true, explanation: 'e', front: 'Pergunta', back: 'Resposta', difficulty: 'easy', tags: [], status: 'approved', interval: 1, repetition: 0, easeFactor: 2.5, dueAt, createdAt: 1, updatedAt: 1, ...extra });
const snapshot = (cards, reviews = []) => ({ version: 1, decks: [{ id: 'd', title: 'Deck', bookIds: [] }], cards, reviews });

(async () => {
  const now = at(14, 15), { todayPanel, todayRows } = require('./community-test-loader.cjs')({})('src/domain/reader/todayPanel.ts');
  const base = { sessions: [], flashcards: null, books: [], organization: {}, now };
  const rows = (input, hide = false) => Object.fromEntries(todayRows(todayPanel({ ...base, ...input }), hide).map(row => [row.id, row]));

  // Soma só o dia local de hoje; sequência do mesmo cálculo do Diário.
  const days = [session('1', at(14, 0), 600), session('2', at(14, 14), 1200), session('3', at(13, 23), 5000), session('4', at(12, 9), 60)];
  let panel = todayPanel({ ...base, sessions: days });
  assert.equal(panel.secondsToday, 1800); assert.equal(panel.streak, 3);
  assert.equal(rows({ sessions: days }).time.title, '30 min de leitura hoje'); assert.equal(rows({ sessions: days }).streak.title, '3 dias seguidos de leitura'); assert.equal(rows({ sessions: days }).streak.description, 'Com a leitura de hoje.');
  assert.equal(rows({ sessions: days }, true).time.title, 'Você leu hoje', 'minutos ocultos'); assert.ok(!JSON.stringify(rows({ sessions: days }, true)).includes('30 min'));
  // Ilegível, nunca medido e zero: três coisas diferentes.
  panel = todayPanel({ ...base, sessions: undefined, flashcards: undefined });
  assert.deepEqual([panel.streak, panel.secondsToday, panel.reviews], [undefined, undefined, undefined]);
  panel = todayPanel(base); assert.deepEqual([panel.streak, panel.secondsToday, panel.reviews], [null, null, null]);
  panel = todayPanel({ ...base, sessions: [session('5', at(2, 9), 60)] }); assert.deepEqual([panel.streak, panel.secondsToday], [0, 0]);
  const titles = ['time', 'streak'].map(id => new Set([rows({ sessions: undefined })[id].title, rows({})[id].title, rows({ sessions: [session('5', at(2, 9), 60)] })[id].title]).size);
  assert.deepEqual(titles, [3, 3]);
  assert.equal(rows({ sessions: days.slice(2) }).streak.description, 'Contados até ontem.');
  // Revisões: sem flashcards na conta ou nenhum pronto, a linha não existe; zero medido aparece e leva ao Estudo.
  assert.equal(rows({}).reviews, undefined); assert.equal(rows({ flashcards: snapshot([card('r', 1, { status: 'draft' })]) }).reviews, undefined);
  assert.equal(rows({ flashcards: undefined }).reviews.title, 'Revisões indisponíveis');
  let reviews = rows({ flashcards: snapshot([card('x', at(20, 1))]) }).reviews; assert.equal(reviews.title, 'Nenhuma revisão vence hoje'); assert.equal(reviews.href, '/study');
  reviews = rows({ flashcards: snapshot([card('x', at(14, 23)), card('y', at(1, 1))], [{ cardId: 'x', reviewedAt: at(14, 8), rating: 3, durationMs: 0 }]) }).reviews;
  assert.equal(reviews.title, '2 flashcards vencem hoje'); assert.equal(reviews.description, '1 revisão feita hoje.'); assert.equal(reviews.href, '/study/today');
  // Em andamento: situação marcada vence o progresso; o mais recente primeiro.
  const books = [book('a', { progress: 0.2, lastReadAt: 5 }), book('b', { progress: 0.4, lastReadAt: 9 }), book('c', { progress: 1, lastReadAt: 10 }), book('d', {}), book('e', { progress: 0.5, lastReadAt: 11 })];
  panel = todayPanel({ ...base, books, organization: { e: { readingStatus: 'completed' }, d: { readingStatus: 'reading' } } });
  assert.deepEqual(panel.reading.map(item => item.id), ['b', 'a', 'd']);

  // Tela real.
  const routes = []; let list = async () => days, hide = false, allowed = true, focus, flash = async () => snapshot([card('x', at(1, 1))]), active = async () => books;
  const realNow = Date.now; Date.now = () => now;
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    'expo-router': { router: { push: to => routes.push(to) }, useFocusEffect: run => { focus = run; React.useEffect(run, [run]); } },
    '@/src/ui': { AppText: props => h('Text', props, props.children), Button: props => h('Button', props), EmptyState: props => h('EmptyState', props, props.children), Screen: props => h('Screen', props, props.header, props.children),
      ScreenHeader: props => h('Header', props), ListGroup: props => h('Group', props, props.children), ListRow: props => h('Row', props) },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: 'conta-a' } }), useFeatureAccess: () => ({ allowed, loading: false }) },
    '@/src/presentation/contexts/ReaderSettingsContext': { useHideReadingCounts: () => hide },
    '@/src/presentation/services/dependencies': { appDependencies: { readingSessions: { list: id => { assert.equal(id, 'conta-a'); return list(); } }, bookRepository: { listActive: () => active() } }, libraryOrganization: { list: async () => ({}) } },
    '@/src/presentation/services/bookDisplay': { readableBookTitle: item => item.title, catalogBookFor: item => item.id === 'a' ? { author: 'Autora do acervo' } : undefined },
    '@/src/data/local/FlashcardRepository': { flashcardsForUser: id => { assert.equal(id, 'conta-a'); return { load: () => flash() }; } },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ check() {} }) } },
  });
  const { TodayScreen } = load('src/presentation/screens/TodayScreen.tsx');
  let tree; await act(async () => { tree = create(h(TodayScreen)); });
  const find = title => tree.root.findAllByType('Row').find(node => node.props.title === title);
  const dump = () => tree.root.findAll(node => ['Row', 'Group', 'EmptyState', 'Text'].includes(node.type)).map(({ props }) => [props.title, props.description, props.footer, typeof props.children === 'string' ? props.children : ''].join(' ')).join('\n');
  assert.equal(tree.root.findAllByType('Group')[0].props.title, 'Livros em andamento: 3');
  assert.equal(find('Livro b').props.description, 'Autora · 40%');
  assert.equal(find('Livro a').props.description, 'Autora do acervo · 20%', 'mesmo autor da Biblioteca');
  find('Livro b').props.onPress(); assert.deepEqual(routes.pop(), { pathname: '/reader/[bookId]', params: { bookId: 'b' } });
  find('1 flashcard vence hoje').props.onPress(); assert.equal(routes.pop(), '/study/today');
  hide = true; await act(async () => tree.update(h(TodayScreen))); assert.equal(find('Livro b').props.description, 'Autora'); assert.ok(!/\d%|30 min/.test(dump()));
  // Sessões ilegíveis não derrubam os livros nem viram zero.
  hide = false; list = async () => { throw new Error('Histórico ilegível'); }; flash = async () => { throw new Error('x'); };
  await act(async () => { focus(); }); assert.ok(find('Tempo de hoje indisponível') && find('Sequência indisponível') && find('Revisões indisponíveis') && find('Livro b'));
  active = async () => { throw new TypeError('Failed to fetch'); }; await act(async () => { focus(); });
  assert.equal(tree.root.findAllByType('EmptyState').length, 1); assert.ok(!dump().includes('Failed to fetch'));
  active = async () => []; list = async () => []; await act(async () => tree.root.findByType('Button').props.onPress());
  find('Nenhum livro em andamento').props.onPress(); assert.equal(routes.pop(), '/library'); assert.ok(find('Tempo de leitura ainda não medido'));
  await act(async () => tree.unmount()); Date.now = realNow;
  console.log('PASS today panel: tempo e sequência das sessões, revisões dos flashcards, livros em andamento; ilegível, nunca medido e zero são diferentes; sem páginas nem velocidade; ocultar contagens vale; links diretos.');
})().catch(error => { console.error(error); process.exit(1); });
