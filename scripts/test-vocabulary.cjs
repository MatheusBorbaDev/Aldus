// Vocabulário (Estudo 2.0, fase 5): palavra consultada em "Definir" guardada com a frase do livro, desligável, por conta; repetida
// conta em vez de duplicar; vira flashcard (lacuna) em um toque, no deck do livro, numa gravação só. Domínio, repositório e telas reais.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, no = () => {}, plain = value => JSON.parse(JSON.stringify(value));
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002';

(async () => {
  const storage = new Map(), routes = [], opened = []; let params = {}, failWrite = false, allowed = true, userId = A, openedWhen = null;
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Switch: 'Switch', ScrollView: 'ScrollView', KeyboardAvoidingView: 'View', ActivityIndicator: 'Spinner', StatusBar: 'StatusBar', Linking: {},
      FlatList: ({ data, renderItem, ListHeaderComponent, ListEmptyComponent }) => h('List', null, ListHeaderComponent, data.length ? data.map(item => h(React.Fragment, { key: item.id }, renderItem({ item }))) : ListEmptyComponent),
      Modal: ({ visible, children, ...props }) => visible ? h('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default },
      useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }), StyleSheet: { create: x => x, flatten: x => Object.assign({}, ...[x].flat(9).filter(Boolean)), hairlineWidth: 1, absoluteFill: {} },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Keyboard: { addListener: () => ({ remove: no }) } },
    'expo-router': { useLocalSearchParams: () => params, useFocusEffect: callback => React.useEffect(() => callback(), [callback]), router: { back: no, canGoBack: () => false, push: to => routes.push(to), replace: to => routes.push(to) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/services/textLookup': { deviceTranslator: null, isOnline: async () => true, openLookupPage: async url => { opened.push(url); openedWhen = storage.size; return 'opened'; } },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: userId }, canUse: () => allowed }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: new Proxy({}, { get: () => '#123456' }) }) },
    './flashcardStorage': { flashcardStorage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { if (failWrite) throw new Error('disco'); storage.set(key, value); } } },
  });
  const v = load('src/domain/study/vocabulary.ts'), { flashcardsForUser } = load('src/data/local/FlashcardRepository.ts'), cardsDomain = load('src/domain/types/flashcards.ts');
  const { takeReaderJump } = load('src/presentation/services/readerJump.ts');
  const anchor = { version: 1, kind: 'epub-text', chapterId: 'c1', start: 4, end: 7, quote: 'mar', prefix: 'O ar do ', suffix: ' era frio', path: [0] };
  const passage = { bookId: 'b1', bookTitle: 'Dom Casmurro', sentence: 'O ar do mar era mar frio.', at: 16, chapterTitle: 'Olhos', anchor };

  // Domínio: palavra inteira, a ocorrência tocada, hífen invisível e espaço.
  assert.deepEqual(plain(v.wordInSentence('O mar e o ar.', 'ar')), { sentence: 'O mar e o ar.', start: 10 }, 'não acha "ar" dentro de "mar"');
  assert.equal(v.wordInSentence('O mar.', 'ar'), null);
  assert.equal(v.wordInSentence(passage.sentence, 'mar', 16).start, 16, 'a ocorrência tocada, não a primeira');
  assert.equal(v.wordInSentence(passage.sentence, 'mar', 8).start, 8);
  assert.deepEqual(plain(v.wordInSentence('  Olhos de\n res\u00ADsaca aqui ', 'ressaca', 12)), { sentence: 'Olhos de ressaca aqui', start: 9 });
  assert.equal(v.wordInSentence('a '.repeat(400) + 'mar', 'mar'), null, 'frase longa demais fica de fora');
  // PDF Original: só com uma ocorrência; corte sem fim de frase leva reticências e não deixa meia palavra.
  assert.equal(v.sentenceFromContext('Acabou. O mar\nestava frio. Depois', 'mar'), 'O mar estava frio.');
  assert.equal(v.sentenceFromContext('ando longe do mar estava fr', 'mar'), '… longe do mar estava …');
  assert.equal(v.sentenceFromContext('o mar e o mar', 'mar'), null);

  // Guardar: repetida sobe e conta; frase nova só entra onde faltava; limite.
  let list = v.withLookedUpWord(undefined, { ...passage, word: 'mar', sentence: null }, 'w1', 10);
  list = v.withLookedUpWord(list, { ...passage, word: 'frio' }, 'w2', 20);
  list = v.withLookedUpWord(list, { ...passage, word: 'Mar' }, 'w3', 30);
  assert.deepEqual(list.map(e => [e.id, e.word, e.lookups, e.lookedUpAt]), [['w1', 'Mar', 2, 30], ['w2', 'frio', 1, 20]]);
  list = v.withLookedUpWord(list, { ...passage, word: 'frio', sentence: 'Outro frio.' }, 'w4', 40);
  assert.equal(list[0].sentence, passage.sentence, 'a primeira frase fica');
  assert.equal(v.withLookedUpWord(list, { ...passage, bookId: 'b2', word: 'frio' }, 'w5', 50).length, 3, 'outro livro é outra entrada');
  const full = Array.from({ length: v.VOCABULARY_LIMIT }, (_, i) => ({ ...list[0], id: `x${i}`, word: `p${i}` }));
  const capped = v.withLookedUpWord(full, { ...passage, word: 'nova' }, 'n', 99);
  assert.equal(capped.length, v.VOCABULARY_LIMIT); assert.equal(capped[0].id, 'n'); assert.equal(capped.at(-1).id, `x${v.VOCABULARY_LIMIT - 2}`, 'sai a mais antiga');

  // Leitor: abre o dicionário antes de gravar, guarda e avisa; desligado ou sem permissão não guarda; falha não atrapalha.
  const { ReaderLookup } = load('src/presentation/components/reader/ReaderLookup.tsx');
  const palette = new Proxy({}, { get: () => '#123456' });
  let tree; const wait = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
  const texts = () => tree.root.findAll(n => typeof n.type === 'string' && typeof n.props.children === 'string').map(n => n.props.children);
  const reader = async (text, extra) => { await act(async () => { const el = h(ReaderLookup, { passage, text, context: '', target: 'pt', busy: false, palette, ...extra }); if (tree) tree.update(el); else tree = create(el); }); };
  const define = async () => { await act(async () => tree.root.findByProps({ accessibilityLabel: 'Definir no Wikcionário (abre o navegador)' }).props.onPress()); await wait(); };
  const NOTE = 'Guardada no Vocabulário, em Estudo.', repo = flashcardsForUser(A);
  await reader('mar,'); await define();
  assert.equal(opened.length, 1); assert.equal(openedWhen, 0, 'a aba abre antes da gravação');
  assert.ok(texts().includes(NOTE));
  let saved = await repo.load();
  assert.deepEqual(saved.vocabulary.map(e => [e.word, e.sentence, e.wordStart, e.bookTitle, e.chapterTitle]), [['mar', passage.sentence, 16, 'Dom Casmurro', 'Olhos']]);
  await reader('frio'); assert.equal(texts().includes(NOTE), false, 'outro texto limpa o aviso');
  failWrite = true; await define(); failWrite = false;
  assert.equal(texts().includes(NOTE), false); assert.equal(opened.length, 2, 'a consulta abre mesmo com falha ao gravar'); assert.equal((await repo.load()).vocabulary.length, 1);
  await reader('um dois três quatro cinco'); await define(); assert.equal(opened.length, 2); assert.equal((await repo.load()).vocabulary.length, 1, 'texto longo não é palavra');
  allowed = false; await reader('frio'); await define(); allowed = true; assert.equal(opened.length, 3); assert.equal((await repo.load()).vocabulary.length, 1);
  await repo.setVocabularyPaused(true); await reader('frio '); await define(); assert.equal(opened.length, 4); assert.equal((await repo.load()).vocabulary.length, 1, 'desligado não guarda'); assert.equal(texts().includes(NOTE), false);
  await repo.setVocabularyPaused(false); assert.equal('vocabularyPaused' in (await repo.load()), false);
  assert.equal((await flashcardsForUser(B).load()).vocabulary, undefined, 'a outra conta não vê');
  tree.unmount(); tree = null;

  // Tela: lista, desligar, flashcard em um toque, ver no livro, remover, apagar todas.
  await repo.rememberWord({ ...passage, word: 'ressaca', sentence: null, anchor: null, chapterTitle: null });
  await repo.rememberWord({ ...passage, bookId: 'b2', bookTitle: 'Iracema', word: 'jangada', sentence: 'A jangada partiu.' });
  const { VocabularyScreen } = load('src/presentation/screens/VocabularyScreen.tsx');
  const open = async () => { if (tree) tree.unmount(); await act(async () => { tree = create(h(VocabularyScreen)); }); await wait(); };
  const flat = () => tree.root.findAll(n => n.type === 'Text').map(n => n.children.filter(c => typeof c === 'string').join('')).join('\n');
  const button = label => tree.root.findAll(n => n.type === 'Pressable' && n.props.accessibilityLabel === label)[0];
  const press = async label => { assert.ok(button(label), label); await act(async () => button(label).props.onPress()); await wait(); };
  await open();
  assert.match(flat(), /3 palavras/); assert.ok(flat().indexOf('jangada') < flat().indexOf('ressaca'), 'a mais recente primeiro');
  failWrite = true; await press('Criar flashcard de mar'); failWrite = false;
  assert.match(flat(), /Nada foi gravado|disco/); assert.equal((await repo.load()).cards.length, 0); assert.equal((await repo.load()).decks.length, 0);
  await press('Criar flashcard de mar');
  saved = await repo.load(); const card = saved.cards[0];
  assert.equal(saved.decks.length, 1); assert.equal(saved.decks[0].title, 'Grifos: Dom Casmurro');
  assert.equal(card.kind, 'cloze'); assert.equal(card.statement.slice(card.clozes[0].start, card.clozes[0].end), 'mar'); assert.equal(card.clozes[0].start, 16);
  assert.equal(cardsDomain.isPlayableFlashcard(card), true); assert.deepEqual(plain(card.source.anchor), anchor); assert.deepEqual(plain(card.tags), ['vocabulário']);
  assert.ok(button('Ver o flashcard de mar')); assert.equal(button('Criar flashcard de mar'), undefined);
  await press('Criar flashcard de ressaca');
  saved = await repo.load(); assert.equal(saved.decks.length, 1, 'mesmo deck do livro'); assert.equal(cardsDomain.isPlayableFlashcard(saved.cards[1]), false, 'sem frase, a resposta fica para a pessoa'); assert.match(flat(), /Abra-o para escrever a resposta/);
  await repo.removeCard(card.id); await open(); assert.ok(button('Criar flashcard de mar'), 'flashcard apagado libera criar de novo');
  await press('Mais opções de mar'); await press('Ver no livro'); assert.deepEqual(plain(takeReaderJump('b1')), anchor); assert.deepEqual(plain(routes.at(-1)), { pathname: '/reader/[bookId]', params: { bookId: 'b1' } });
  await press('Mais opções de mar'); await press('Remover do vocabulário'); assert.deepEqual((await repo.load()).vocabulary.map(e => e.word), ['jangada', 'ressaca']);
  const toggle = () => tree.root.findByType('Switch'); assert.equal(toggle().props.value, true);
  await act(async () => toggle().props.onValueChange(false)); await wait(); assert.equal(toggle().props.value, false); assert.equal((await repo.load()).vocabularyPaused, true);
  params = { bookId: 'b1' }; await open(); assert.match(flat(), /1 palavra(?!s)/); assert.equal(flat().includes('jangada'), false);
  await press('Apagar todas as palavras deste livro'); await press('Apagar 1 palavra'); assert.deepEqual((await repo.load()).vocabulary.map(e => e.word), ['jangada'], 'só as deste livro');
  assert.equal((await repo.load()).cards.length, 1, 'os flashcards continuam');
  params = {}; tree.unmount();
  console.log('PASS Vocabulário: palavra e frase guardadas ao definir (depois de abrir a aba), desligável, por conta, sem repetir; lista, filtro por livro, flashcard em um toque numa gravação só, ver no livro e apagar.');
})().catch(error => { console.error(error); process.exit(1); });
