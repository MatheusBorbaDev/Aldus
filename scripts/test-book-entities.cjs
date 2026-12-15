// Personagens e conceitos (Estudo 2.0, ideia L2, 15/12/2026): fichas do leitor sobre um livro, ligadas aos grifos, que viram flashcard.
// Domínio (validação, nome repetido por tipo, limites, trecho sem duplicar, ordem, dado ilegível), repositório (contas separadas, falha de
// gravação sem meia ficha, flashcard sem duplicar) e a tela real: criar com rascunho mantido na falha, ligar trecho, ver no livro, criar
// flashcard, editar, desligar, apagar depois de confirmar, lista de livros, livro fora da biblioteca e troca de conta no meio.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, no = () => {}, plain = value => JSON.parse(JSON.stringify(value));
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002';

(async () => {
  const storage = new Map(), routes = [], books = new Map(), highlights = new Map();
  let params = {}, failWrite = false, userId = A, generation = 0, switchOnRead = false, failHighlights = false;
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Switch: 'Switch', ScrollView: 'ScrollView', KeyboardAvoidingView: 'View', ActivityIndicator: 'Spinner', StatusBar: 'StatusBar', Linking: {},
      FlatList: ({ data, renderItem, ListHeaderComponent, ListEmptyComponent }) => h('List', null, ListHeaderComponent, data.length ? data.map(item => h(React.Fragment, { key: item.id }, renderItem({ item }))) : ListEmptyComponent),
      Modal: ({ visible, children, ...props }) => visible ? h('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default },
      useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }), StyleSheet: { create: x => x, flatten: x => Object.assign({}, ...[x].flat(9).filter(Boolean)), hairlineWidth: 1, absoluteFill: {} },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Keyboard: { addListener: () => ({ remove: no }) } },
    'expo-router': { useLocalSearchParams: () => params, useFocusEffect: callback => React.useEffect(() => callback(), [callback]), router: { back: no, canGoBack: () => false, push: to => routes.push(to), replace: to => routes.push(to) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: userId }, canUse: () => true }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: new Proxy({}, { get: () => '#123456' }) }) },
    '@/src/presentation/services/bookDisplay': { organizedBookTitle: book => book.title },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => { const at = generation; return { userId, check: () => { if (at !== generation) throw new Error('A conta mudou. Reabra a operação.'); } }; } } },
    '@/src/presentation/services/dependencies': { libraryOrganization: { list: async () => ({}) }, appDependencies: {
      bookRepository: { findById: async id => books.get(id) ?? null },
      highlightRepository: { listByBookId: async id => { if (switchOnRead) { generation++; switchOnRead = false; } if (failHighlights) throw new Error('banco'); return highlights.get(id) ?? []; } },
    } },
    './flashcardStorage': { flashcardStorage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { if (failWrite) throw new Error('disco'); storage.set(key, value); } } },
  });
  const e = load('src/domain/study/bookEntities.ts'), { flashcardsForUser, FLASHCARD_STORAGE_KEY } = load('src/data/local/FlashcardRepository.ts'), cardsDomain = load('src/domain/types/flashcards.ts');
  const { takeReaderJump } = load('src/presentation/services/readerJump.ts');
  const anchor = (chapterId, start, quote) => ({ version: 1, kind: 'epub-text', chapterId, start, end: start + quote.length, quote, prefix: 'antes ', suffix: ' depois', path: [0] });
  const dom = { id: 'dom', title: 'Dom Casmurro' };
  const draft = (name, description = '', kind = 'character') => ({ kind, name, description });

  // ---- Domínio ------------------------------------------------------------------------------------------------------------
  assert.equal(e.entityDraftError(draft('  ')), 'Escreva o nome.');
  assert.match(e.entityDraftError(draft('x'.repeat(81))), /80/);
  assert.match(e.entityDraftError(draft('Capitu', 'x'.repeat(1001))), /1\.000/);
  assert.match(e.entityDraftError({ kind: 'lugar', name: 'Rio', description: '' }), /personagem ou um conceito/);
  assert.equal(e.entityDraftError(draft('Capitu')), null);
  let list = e.withNewEntity(undefined, dom, draft('  Capitu\n de  olhos ', ' Filha do Pádua. \r\n\r\nCasa com Bento.  '), 'e1', 10);
  assert.deepEqual(plain(list[0]), { id: 'e1', bookId: 'dom', bookTitle: 'Dom Casmurro', kind: 'character', name: 'Capitu de olhos', description: 'Filha do Pádua.\n\nCasa com Bento.', passages: [], createdAt: 10, updatedAt: 10 });
  assert.throws(() => e.withNewEntity(list, dom, draft('capitu DE ólhos'), 'e2', 11), /Já há um personagem “capitu DE ólhos” neste livro/, 'sem acento nem maiúscula, é o mesmo nome');
  list = e.withNewEntity(list, dom, draft('Capitu de olhos', '', 'concept'), 'e2', 11);
  list = e.withNewEntity(list, { id: 'outro', title: 'Outro' }, draft('Capitu de olhos'), 'e3', 12);
  assert.equal(list.length, 3, 'mesmo nome em outro tipo ou outro livro');
  assert.throws(() => e.withNewEntity(list, dom, draft('Bento'), 'e1', 13), /repetida/);
  assert.throws(() => e.withNewEntity('quebrado', dom, draft('Bento'), 'e9', 13), /ilegíveis/);
  const many = Array.from({ length: e.ENTITY_LIMITS.perBook }, (_, i) => ({ ...list[0], id: `m${i}`, name: `P${i}` }));
  assert.throws(() => e.withNewEntity(many, dom, draft('Mais um'), 'n', 1), /200 fichas/);
  assert.equal(e.withNewEntity(many, { id: 'outro', title: 'Outro' }, draft('Mais um'), 'n', 1).length, e.ENTITY_LIMITS.perBook + 1);
  assert.throws(() => e.withEditedEntity(list, 'e2', draft('capitu de olhos'), 20), /um personagem/, 'editar também não repete');
  const passage = { highlightId: 'h1', text: '  olhos de\n ressaca ', chapterTitle: ' XXXII ', anchor: anchor('c32', 10, 'olhos de ressaca') };
  list = e.withEntityPassage(list, 'e1', passage, 30);
  assert.deepEqual(plain(list[0].passages), [{ highlightId: 'h1', text: 'olhos de ressaca', chapterTitle: 'XXXII', anchor: anchor('c32', 10, 'olhos de ressaca'), linkedAt: 30 }]);
  assert.equal(e.withEntityPassage(list, 'e1', passage, 31), list, 'o mesmo grifo não entra duas vezes');
  list = e.withEditedEntity(list, 'e1', draft('Capitu', 'Filha do Pádua.'), 40);
  assert.deepEqual([list[0].name, list[0].description, list[0].passages.length, list[0].createdAt, list[0].updatedAt], ['Capitu', 'Filha do Pádua.', 1, 10, 40], 'editar mantém os trechos');
  const long = e.withEntityPassage(list, 'e2', { highlightId: 'h2', text: 'a'.repeat(3000), chapterTitle: null, anchor: { version: 1, kind: 'pdf-page', sourcePage: 3 } }, 50);
  assert.equal(long[1].passages[0].text.length, e.ENTITY_LIMITS.passageText); assert.ok(long[1].passages[0].text.endsWith('…')); assert.equal(long[1].passages[0].anchor, null, 'só âncora de texto');
  let full = list;
  for (let i = 0; i < e.ENTITY_LIMITS.passages; i++) full = e.withEntityPassage(full, 'e2', { highlightId: `p${i}`, text: `t${i}`, chapterTitle: null, anchor: null }, 60);
  assert.throws(() => e.withEntityPassage(full, 'e2', { highlightId: 'px', text: 'x', chapterTitle: null, anchor: null }, 61), /30 trechos/);
  assert.throws(() => e.withEntityPassage(list, 'e2', { highlightId: 'h9', text: '  ', chapterTitle: null, anchor: null }, 61), /inválido/);
  assert.throws(() => e.withEntityPassage(list, 'nao', passage, 61), /não existe mais/);
  assert.equal(e.withoutEntityPassage(list, 'e1', 'h1', 70)[0].passages.length, 0);
  assert.equal(e.withoutEntityPassage(list, 'e1', 'nenhum', 70), list);
  assert.deepEqual(e.withoutEntity(list, 'e2').map(x => x.id), ['e1', 'e3']);
  const snapshot = { entities: [...list, { id: 'ruim' }, { ...list[0], id: 'e4', name: 'Álvaro' }, { ...list[0], id: 'e5', name: 'bento' }] };
  assert.deepEqual(e.entityList(snapshot, 'dom').map(x => x.name), ['Álvaro', 'bento', 'Capitu', 'Capitu de olhos'], 'personagens primeiro, pelo nome; a malformada não aparece');
  assert.equal(snapshot.entities.length, 6, 'e não é apagada');
  assert.deepEqual(plain(e.entityBooks(snapshot)), [{ bookId: 'dom', bookTitle: 'Dom Casmurro', characters: 3, concepts: 1 }, { bookId: 'outro', bookTitle: 'Outro', characters: 1, concepts: 0 }]);
  assert.deepEqual(e.entityList({ entities: 'quebrado' }), []);
  const card = e.entityFlashcard(list[0], 'k1', 'd1', 99);
  assert.deepEqual([card.kind, card.statement, card.explanation, card.deckId, card.dueAt], ['question', 'Quem é Capitu em Dom Casmurro?', 'Filha do Pádua.', 'd1', 99]);
  assert.deepEqual(plain(card.tags), ['personagem']); assert.equal(cardsDomain.isPlayableFlashcard(card), true);
  assert.deepEqual([card.source.kind, card.source.bookId, card.source.chapterId, card.source.quote], ['highlight', 'dom', 'c32', 'olhos de ressaca']); assert.deepEqual(plain(card.source.anchor), anchor('c32', 10, 'olhos de ressaca'));
  assert.equal(e.entityQuestion({ kind: 'concept', name: 'Humanitismo', bookTitle: 'Quincas Borba' }), 'O que é “Humanitismo” em Quincas Borba?');
  assert.throws(() => e.entityFlashcard(list[1], 'k2', 'd1', 99), /Escreva a descrição/, 'sem descrição não há resposta');
  const bare = e.entityFlashcard({ ...list[1], description: 'Ideia.' }, 'k3', 'd1', 99);
  assert.deepEqual([bare.source.kind, bare.source.bookId, bare.source.anchor ?? null], ['manual', 'dom', null]);

  // ---- Repositório --------------------------------------------------------------------------------------------------------
  const repo = flashcardsForUser(A), other = flashcardsForUser(B);
  const id = await repo.createEntity(dom, draft('Bento', 'Narrador.'));
  assert.deepEqual((await repo.load()).entities.map(x => [x.id, x.name]), [[id, 'Bento']]);
  assert.equal((await other.load()).entities, undefined, 'a outra conta não vê');
  failWrite = true; await assert.rejects(repo.createEntity(dom, draft('Escobar')), /disco/); failWrite = false;
  assert.equal((await repo.load()).entities.length, 1, 'falha não deixa meia ficha');
  await assert.rejects(repo.createEntity(dom, draft(' ')), /Escreva o nome/);
  await repo.linkEntityPassage(id, passage); await repo.linkEntityPassage(id, passage);
  assert.equal((await repo.load()).entities[0].passages.length, 1);
  const deck = { id: 'dk', title: 'Grifos: Dom Casmurro', description: '', category: 'book-passages', bookIds: ['dom'], isGenerated: false, createdAt: 1, updatedAt: 1 };
  const entity = (await repo.load()).entities[0];
  await repo.createEntityCard(id, deck, e.entityFlashcard(entity, 'c1', 'dk', 5));
  await repo.createEntityCard(id, deck, e.entityFlashcard(entity, 'c2', 'dk', 6));
  let saved = await repo.load();
  assert.deepEqual([saved.cards.map(c => c.id), saved.decks.length, saved.entities[0].cardId], [['c1'], 1, 'c1'], 'pedir de novo não duplica');
  await repo.removeCard('c1'); await repo.createEntityCard(id, deck, e.entityFlashcard(entity, 'c3', 'dk', 7));
  assert.deepEqual((await repo.load()).cards.map(c => c.id), ['c3'], 'flashcard apagado libera criar de novo');
  await repo.removeEntity(id);
  saved = await repo.load(); assert.equal('entities' in saved, false); assert.deepEqual(saved.cards.map(c => c.id), ['c3'], 'o flashcard continua');
  const keyB = `${FLASHCARD_STORAGE_KEY}:${B}`;
  storage.set(keyB, JSON.stringify({ version: 1, decks: [], cards: [], reviews: [], entities: 'quebrado' }));
  await assert.rejects(other.createEntity(dom, draft('Bento')), /ilegíveis/);
  assert.equal(JSON.parse(storage.get(keyB)).entities, 'quebrado', 'dado ilegível não é sobrescrito');
  storage.delete(keyB);
  await repo.removeCard('c3');

  // ---- Tela ---------------------------------------------------------------------------------------------------------------
  const stored = (hid, chapterId, start, quote, chapterTitle) => ({ id: hid, bookId: 'dom', chapterId, startCfi: JSON.stringify({ format: 'kindle-study-highlight', version: 1, anchor: anchor(chapterId, start, quote), note: '', chapterTitle }), endCfi: '', highlightedText: quote, colorLabel: 'green', createdAt: 1 });
  books.set('dom', { id: 'dom', title: 'Dom Casmurro', isDeleted: false });
  highlights.set('dom', [stored('h1', 'c32', 10, 'olhos de ressaca', 'XXXII · Olhos de ressaca'), stored('h2', 'c1', 3, 'Dom Casmurro', 'I · Do título'),
    { id: 'antigo', bookId: 'dom', chapterId: 'c1', startCfi: 'epubcfi(/6/2)', endCfi: '', highlightedText: 'antigo', colorLabel: 'yellow', createdAt: 0 }]);
  const { BookEntitiesScreen } = load('src/presentation/screens/BookEntitiesScreen.tsx');
  let tree = null;
  const wait = () => act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); });
  const open = async () => { await act(async () => { if (tree) tree.unmount(); tree = create(h(BookEntitiesScreen)); await flush(); }); await wait(); };
  const flat = () => tree.root.findAll(n => n.type === 'Text').map(n => n.children.filter(c => typeof c === 'string').join('')).join('\n');
  const button = label => tree.root.findAll(n => n.type === 'Pressable' && n.props.accessibilityLabel === label)[0];
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const press = async label => { assert.ok(button(label), `botão: ${label}`); await act(async () => { button(label).props.onPress(); await flush(); }); await wait(); };
  const input = label => tree.root.findAll(n => n.type === 'TextInput' && n.props.accessibilityLabel === label)[0];
  const type = async (label, text) => { assert.ok(input(label), `campo: ${label}`); await act(async () => input(label).props.onChangeText(text)); };
  const modal = () => tree.root.findAll(n => n.type === 'Modal' && !n.props.title);

  params = { bookId: 'dom' }; await open();
  assert.match(flat(), /Nenhuma ficha neste livro/);
  await press('Nova ficha');
  assert.equal(button('Salvar').props.disabled, true, 'sem nome não salva');
  await type('Nome', 'Capitu'); await type('Descrição', 'Filha do Pádua; casa com Bento.');
  failWrite = true; await press('Salvar'); failWrite = false;
  assert.match(flat(), /Nada foi gravado|disco/); assert.equal(input('Nome').props.value, 'Capitu', 'o rascunho fica');
  await press('Salvar');
  assert.equal(input('Nome'), undefined, 'o editor fecha'); assert.match(flat(), /Ficha “Capitu” criada\./); assert.match(flat(), /Personagens \(1\)/);
  await press('Nova ficha'); await press('Conceito'); await type('Nome', 'Ciúme'); await press('Salvar');
  await press('Nova ficha'); await type('Nome', 'capitu'); await press('Salvar');
  assert.match(flat(), /Já há um personagem “capitu” neste livro\./); await press('Cancelar');
  assert.match(flat(), /Conceitos \(1\)/);

  // Ligar trecho: só os grifos com âncora de texto; marca, grava e mostra.
  await press('Ligar um trecho grifado a Capitu');
  assert.ok(button('Dom Casmurro. I · Do título')); assert.equal(button('antigo'), undefined, 'grifo antigo sem âncora fica de fora');
  await press('olhos de ressaca. XXXII · Olhos de ressaca');
  assert.equal(button('olhos de ressaca. XXXII · Olhos de ressaca').props.accessibilityState.checked, true);
  assert.deepEqual((await repo.load()).entities.find(x => x.name === 'Capitu').passages.map(p => p.highlightId), ['h1']);
  failWrite = true; await press('Dom Casmurro. I · Do título'); failWrite = false;
  assert.match(flat(), /Nada foi gravado|disco/); assert.equal(button('Dom Casmurro. I · Do título').props.accessibilityState.checked, false);
  await press('Pronto');
  assert.match(flat(), /“olhos de ressaca”/);
  await press('Ver no livro: olhos de ressaca');
  assert.deepEqual(plain(takeReaderJump('dom')), anchor('c32', 10, 'olhos de ressaca')); assert.deepEqual(plain(routes.at(-1)), { pathname: '/reader/[bookId]', params: { bookId: 'dom' } });

  // Flashcard: com descrição vira pergunta no deck do livro; sem descrição, avisa e não grava.
  await press('Criar flashcard de Capitu');
  saved = await repo.load(); const made = saved.cards.find(c => c.statement === 'Quem é Capitu em Dom Casmurro?');
  assert.ok(made); assert.equal(made.explanation, 'Filha do Pádua; casa com Bento.'); assert.equal(saved.decks.find(d => d.id === made.deckId).title, 'Grifos: Dom Casmurro');
  assert.deepEqual(plain(made.source.anchor), anchor('c32', 10, 'olhos de ressaca')); assert.ok(button('Ver o flashcard de Capitu'));
  const cardsBefore = saved.cards.length;
  await press('Criar flashcard de Ciúme');
  assert.match(flat(), /Escreva a descrição da ficha/); assert.equal((await repo.load()).cards.length, cardsBefore);
  await press('Mais opções de Ciúme'); await press('Editar');
  assert.equal(input('Nome').props.value, 'Ciúme'); await type('Descrição', 'O que move Bento.'); await press('Salvar');
  assert.equal((await repo.load()).entities.find(x => x.name === 'Ciúme').description, 'O que move Bento.');
  await press('Criar flashcard de Ciúme');
  assert.ok((await repo.load()).cards.some(c => c.statement === 'O que é “Ciúme” em Dom Casmurro?'));

  // Desligar o trecho e apagar a ficha (só depois de confirmar); grifos e flashcards ficam.
  await press('Desligar este trecho de Capitu');
  assert.equal((await repo.load()).entities.find(x => x.name === 'Capitu').passages.length, 0); assert.equal(highlights.get('dom').length, 3);
  await press('Mais opções de Ciúme'); await press('Apagar ficha');
  assert.equal((await repo.load()).entities.length, 2, 'o primeiro toque só pergunta');
  await press('Apagar a ficha');
  assert.deepEqual((await repo.load()).entities.map(x => x.name), ['Capitu']); assert.equal((await repo.load()).cards.length, cardsBefore + 1);
  assert.equal(modal().length, 0);

  // Sem livro: os livros que têm fichas. Livro fora da biblioteca: lê e edita, sem criar nem ligar. Conta B não vê.
  params = {}; await open();
  assert.ok(button('Dom Casmurro')); assert.match(flat(), /1 personagem(?!s)/);
  await press('Dom Casmurro'); assert.deepEqual(plain(routes.at(-1)), { pathname: '/study/entities', params: { bookId: 'dom' } });
  books.delete('dom'); params = { bookId: 'dom' }; await open();
  assert.match(flat(), /não está mais na biblioteca/); assert.equal(button('Nova ficha'), undefined); assert.equal(button('Ligar um trecho grifado a Capitu'), undefined); assert.ok(button('Mais opções de Capitu'));
  params = { bookId: 'sumiu' }; await open(); assert.match(flat(), /Livro não encontrado/);
  books.set('dom', { id: 'dom', title: 'Dom Casmurro', isDeleted: false });
  failHighlights = true; params = { bookId: 'dom' }; await open(); failHighlights = false;
  await press('Ligar um trecho grifado a Capitu'); assert.match(flat(), /Não foi possível ler os grifos deste livro/); await press('Pronto');
  switchOnRead = true; await open(); assert.match(flat(), /A conta mudou/); assert.equal(button('Mais opções de Capitu'), undefined, 'não mostra a conta anterior');
  userId = B; await open(); assert.match(flat(), /Nenhuma ficha neste livro/); userId = A;
  await act(async () => tree.unmount());
  console.log('PASS Personagens e conceitos: ficha validada (nome por livro e tipo, limites), trechos sem duplicar, ordem e dado ilegível preservado; contas separadas, falha sem meia ficha, flashcard sem duplicar; tela cria, liga, vai ao trecho, faz o flashcard, edita, desliga e apaga só depois de confirmar.');
})().catch(error => { console.error(error); process.exit(1); });
