// Estudo 2.0, fase 3 (07/12/2026): Caderno do livro. Domínio (ordem do livro, capítulos desconhecidos depois, "Sem capítulo" por
// último, trechos na ordem do texto, frases do capítulo), repositório (frase gravada, apagada, recusada sem gravar, contas
// separadas) e a tela real com repositórios em memória: contagens, "Revisar N de hoje", tocar no grifo vai ao trecho, escrever,
// editar e apagar a frase, falha que mantém o texto, capítulos vazios, conta sem flashcards e livro que não existe.
process.env.TZ = 'America/Sao_Paulo';
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const no = () => {};
const palette = { background: '#12171A', surface: '#1B2125', surfaceSecondary: '#20292D', text: '#EEF2F4', secondaryText: '#AAB6BA', separator: '#2F383D', border: '#2F383D', accent: '#E59A76', panel: '#1B2125', success: '#86EFAC', danger: '#FCA5A5', onAccent: '#000' };
const mem = new Map(); let failWrite = false;
const memStore = { getItem: async k => mem.get(k) ?? null, setItem: async (k, v) => { if (failWrite) throw new Error('disco cheio'); mem.set(k, v); } };
const routes = [], books = new Map(), chapters = new Map(), highlights = new Map();
const focusCallbacks = new Set();
let params = { bookId: 'dom' }, canFlashcards = true, generation = 0, studyRepository = null;
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', ScrollView: 'ScrollView', ActivityIndicator: 'Spinner', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Platform: { OS: 'android', select: o => o.android ?? o.default }, useWindowDimensions: () => ({ width: 390, height: 844 }), StyleSheet: { create: x => x, hairlineWidth: 1, absoluteFill: {} }, AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Animated: { View: 'AnimatedView', Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } }, timing: () => ({ start: no, stop: no }) } },
  'expo-router': { useFocusEffect: callback => { const React = require('../.expo/auth-test-tools/node_modules/react'); React.useEffect(() => { focusCallbacks.add(callback); callback(); return () => { focusCallbacks.delete(callback); }; }, [callback]); }, useLocalSearchParams: () => params, router: { push: route => routes.push(route), back: no, canGoBack: () => true, replace: no } },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Icon' },
  '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: '00000000-0000-4000-8000-000000000001' }, canUse: () => canFlashcards }) },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: 'HighlightExportModal' },
  '@/src/presentation/components/StudyPanelControls': { studyColorSwatches: { yellow: '#F2D66F', green: '#A6D8AF', blue: '#A5CEEF', pink: '#F0B7CE', purple: '#C7B6E6' } },
  '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => { const at = generation; return { userId: 'u', check: () => { if (at !== generation) throw new Error('A conta mudou. Reabra a operação.'); } }; } } },
  '@/src/presentation/services/dependencies': { libraryOrganization: { list: async () => orgRecords }, appDependencies: {
    bookRepository: { findById: async id => books.get(id) ?? null },
    chapterRepository: { listByBookId: async id => { if (!chapters.has(id)) throw new Error('sem capítulos'); return chapters.get(id); } },
    highlightRepository: { listByBookId: async id => { const list = highlights.get(id) ?? []; generation += pendingSwitch; pendingSwitch = 0; return list; } },
  } },
  './flashcardStorage': { flashcardStorage: memStore },
};
let pendingSwitch = 0;
const orgRecords = {};
const load = require('./community-test-loader.cjs')(overrides);
const nb = load('src/domain/study/bookNotebook.ts');
const { LocalFlashcardRepository } = load('src/data/local/FlashcardRepository.ts');
overrides['@/src/data/local/FlashcardRepository'] = { flashcardsForUser: () => studyRepository };
const D = 86_400_000, now = new Date(2026, 11, 7, 10).getTime();
const anchor = (chapterId, start, quote) => ({ version: 1, kind: 'epub-text', chapterId, start, end: start + quote.length, quote, prefix: '', suffix: '', path: [0] });
const hl = (id, chapterId, start, quote, extra = {}) => ({ id, text: quote, note: null, color: 'yellow', pinned: false, createdAt: now - D, chapterTitle: null, anchor: anchor(chapterId, start, quote), ...extra });
const deck = (id, title, bookIds = []) => ({ id, title, description: '', category: '', bookIds, isGenerated: false, createdAt: 0, updatedAt: 0 });
const card = (id, deckId, extra = {}) => ({ id, deckId, kind: 'question', statement: `Pergunta ${id}?`, explanation: 'Resposta.', front: '', back: '', difficulty: 'MEDIUM', tags: [], status: 'approved', interval: 1, repetition: 0, easeFactor: 2.5, dueAt: now + 5 * D, createdAt: now - D, updatedAt: now - D, source: { kind: 'manual', bookId: null, chapterId: null, chapterTitle: null, quote: null, prefix: null, suffix: null, sourcePage: null }, ...extra });
const src = (chapterId, chapterTitle = null) => ({ kind: 'highlight', bookId: 'dom', chapterId, chapterTitle, quote: 'q', prefix: '', suffix: '', sourcePage: null });

(async () => {
  // ---- Domínio ------------------------------------------------------------------------------------------------------------
  assert.equal(nb.normalizeChapterSentence('  Bentinho\n conhece   Capitu. '), 'Bentinho conhece Capitu.');
  assert.throws(() => nb.normalizeChapterSentence('x'.repeat(301)), /300/);
  let list = nb.withChapterSentence(undefined, 'dom', 'c2', 'Primeira.', 1);
  list = nb.withChapterSentence(list, 'dom', 'c2', 'Segunda.', 2); list = nb.withChapterSentence(list, 'outro', 'c2', 'De outro livro.', 3);
  assert.deepEqual(list.map(s => [s.bookId, s.text]).sort(), [['dom', 'Segunda.'], ['outro', 'De outro livro.']]);
  assert.equal(nb.chapterSentenceFor(list, 'dom', 'c2').text, 'Segunda.', 'Uma frase por capítulo: a nova substitui');
  assert.equal(nb.chapterSentenceFor(nb.withChapterSentence(list, 'dom', 'c2', '   ', 4), 'dom', 'c2'), null, 'Vazia apaga');
  assert.throws(() => nb.withChapterSentence(list, '', 'c2', 'x', 1), /inválido/);
  const chapterList = [{ id: 'c1', title: 'I · Do título', index: 0 }, { id: 'c2', title: 'II · Do livro', index: 1 }, { id: 'c3', title: '  ', index: 2 }, { id: 'c4', title: 'IV · Vazio', index: 3 }];
  const snapshot = { version: 1, decks: [deck('grifos', 'Grifos: Dom Casmurro', ['dom']), deck('solto', 'Solto')], reviews: [],
    cards: [card('k1', 'grifos', { source: src('c2'), dueAt: now - D }), card('k2', 'solto', { source: src('reflow-1', 'Leitura Livre 2'), createdAt: now - 3 * D }), card('k3', 'grifos'), card('k4', 'gone', { source: src('c1') }), card('k5', 'solto')],
    chapterSentences: [{ bookId: 'dom', chapterKey: 'c2', text: 'Bentinho conta como começou o livro.', updatedAt: 1 }, { bookId: 'dom', chapterKey: 'c4', text: 'Ainda sem grifos.', updatedAt: 1 }, { bookId: 'outro', chapterKey: 'c1', text: 'Outro livro.', updatedAt: 1 }] };
  const notebook = nb.buildNotebook({ bookId: 'dom', chapters: chapterList, now, snapshot,
    highlights: [hl('h2', 'c2', 50, 'segundo trecho'), hl('h1', 'c2', 10, 'primeiro trecho', { note: 'nota', pinned: true }), hl('h0', 'c1', 5, 'no título'), hl('hr', 'reflow-9', 0, 'da Leitura Livre', { chapterTitle: 'Página 9', createdAt: now - 10 * D })] });
  assert.deepEqual(notebook.sections.map(s => [s.key, s.title]), [['c1', 'I · Do título'], ['c2', 'II · Do livro'], ['c4', 'IV · Vazio'], ['reflow-9', 'Página 9'], ['reflow-1', 'Leitura Livre 2'], ['', 'Sem capítulo']],
    'Ordem do livro; fora da lista, pela primeira anotação; "Sem capítulo" por último');
  const c2 = notebook.sections[1];
  assert.deepEqual(c2.highlights.map(h => h.id), ['h1', 'h2'], 'Trechos na ordem do texto'); assert.equal(c2.sentence, 'Bentinho conta como começou o livro.'); assert.deepEqual(c2.cards.map(c => c.id), ['k1']);
  assert.equal(notebook.sections[2].sentence, 'Ainda sem grifos.', 'Frase sozinha mantém o capítulo no caderno');
  assert.deepEqual(notebook.sections.at(-1).cards.map(c => c.id), ['k3'], 'Flashcard manual do deck do livro fica em "Sem capítulo"; de deck solto sem origem e de deck apagado, fora');
  assert.deepEqual(notebook.emptyChapters.map(s => [s.key, s.title]), [['c3', 'Capítulo sem título']], 'Capítulos sem nada, para escrever a frase');
  assert.deepEqual([notebook.highlightCount, notebook.noteCount, notebook.cardCount, notebook.dueToday], [4, 1, 3, 1]);
  const shelf = nb.notebookShelf([{ id: 'dom', highlights: [{ createdAt: 5 }] }, { id: 'vazio', highlights: [] }, { id: 'outro', highlights: [] }, { id: 'recente', highlights: [{ createdAt: now }] }], snapshot, now);
  assert.deepEqual(shelf.map(i => i.bookId), ['recente', 'dom', 'outro'], 'Só livros com algo; o mexido por último no topo; frase sozinha conta');
  assert.deepEqual([shelf[1].highlights, shelf[1].cards, shelf[1].dueToday], [1, 3, 1]);

  // ---- Repositório ----------------------------------------------------------------------------------------------------------
  const repo = new LocalFlashcardRepository(memStore, 'acc-A'), other = new LocalFlashcardRepository(memStore, 'acc-B');
  await repo.setChapterSentence('dom', 'c2', '  Uma   frase. ');
  assert.deepEqual((await repo.load()).chapterSentences.map(s => s.text), ['Uma frase.']);
  const before = mem.get('acc-A');
  await assert.rejects(() => repo.setChapterSentence('dom', 'c2', 'x'.repeat(301)), /300/); assert.equal(mem.get('acc-A'), before, 'Frase longa recusada sem gravar');
  failWrite = true; await assert.rejects(() => repo.setChapterSentence('dom', 'c2', 'Outra.'), /disco cheio/); failWrite = false;
  assert.equal((await repo.load()).chapterSentences[0].text, 'Uma frase.', 'Falha de gravação mantém a frase anterior');
  await repo.setChapterSentence('dom', 'c2', ''); assert.equal((await repo.load()).chapterSentences, undefined, 'Apagar a última remove o campo');
  assert.equal((await other.load()).chapterSentences, undefined, 'Conta B não vê as frases da conta A');

  // ---- Tela real -----------------------------------------------------------------------------------------------------------
  const realNow = Date.now; Date.now = () => now;
  books.set('dom', { id: 'dom', title: 'dom-casmurro.epub', fileName: 'dom-casmurro.epub', author: 'Machado de Assis', isDeleted: false });
  chapters.set('dom', chapterList.map((c, i) => ({ id: c.id, bookId: 'dom', chapterIndex: c.index, title: c.title, startCfi: null, endCfi: null, characterCount: 1, html: '<p>…</p>' })));
  const stored = (id, chapterId, start, quote, note = '') => ({ id, bookId: 'dom', chapterId, startCfi: JSON.stringify({ format: 'kindle-study-highlight', version: 1, anchor: anchor(chapterId, start, quote), note, chapterTitle: '' }), endCfi: '', highlightedText: quote, colorLabel: 'green', createdAt: now - D });
  highlights.set('dom', [stored('h1', 'c2', 10, 'olhos de ressaca', 'Capitu'), stored('h2', 'c1', 3, 'Dom Casmurro'), { id: 'legacy', bookId: 'dom', chapterId: 'c1', startCfi: 'epubcfi(/6/2)', endCfi: '', highlightedText: 'antigo', colorLabel: 'yellow', createdAt: 0 }]);
  studyRepository = new LocalFlashcardRepository(memStore, 'screen');
  await studyRepository.createDeck(deck('grifos', 'Grifos: Dom Casmurro', ['dom']));
  await studyRepository.createCards([card('due', 'grifos', { source: src('c2'), dueAt: now - D }), card('cloze', 'grifos', { kind: 'cloze', statement: 'Capitu tinha olhos de ressaca.', clozes: [{ start: 13, end: 29 }], source: src('c2') })]);
  const { BookNotebookScreen } = load('src/presentation/screens/BookNotebookScreen.tsx');
  const { takeReaderJump } = load('src/presentation/services/readerJump.ts');
  const text = node => typeof node === 'string' ? node : (node.children ?? []).map(text).join('');
  const pressables = r => r.root.findAllByType('Pressable');
  const byLabel = (r, label) => pressables(r).find(n => n.props.accessibilityLabel === label);
  const press = async (node, what) => { assert.ok(node, 'Missing control ' + what); await act(async () => { await node.props.onPress(); }); };
  let r; await act(async () => { r = create(React.createElement(BookNotebookScreen)); });
  let all = text(r.root);
  assert.equal(r.root.findAll(n => typeof n.props.subtitle === 'string')[0].props.subtitle, 'Dom casmurro', 'Título legível do livro, não o nome do arquivo');
  // B15: com o título editado em Organizar, o caderno mostra o mesmo da Biblioteca.
  orgRecords.dom = { bookId: 'dom', title: 'Dom Casmurro, edição anotada' };
  { let edited; await act(async () => { edited = create(React.createElement(BookNotebookScreen)); }); assert.equal(edited.root.findAll(n => typeof n.props.subtitle === 'string')[0].props.subtitle, 'Dom Casmurro, edição anotada', 'B15: título editado'); await act(async () => edited.unmount()); }
  delete orgRecords.dom; assert.ok(all.includes('2 grifos · 1 nota · 2 flashcards'), all.slice(0, 200));
  assert.ok(all.indexOf('I · Do título') < all.indexOf('II · Do livro'), 'Capítulos na ordem do livro'); assert.ok(!all.includes('antigo'), 'Grifo sem posição legível não entra');
  assert.ok(all.includes('Capitu tinha [ … ].'), 'Lacuna aparece escondida'); assert.ok(!all.includes('III'), 'Capítulos vazios escondidos');
  // Ideia L2 (15/12): o Caderno abre as fichas de Personagens e conceitos deste livro.
  await press(byLabel(r, 'Personagens e conceitos deste livro'), 'personagens e conceitos'); assert.deepEqual(routes.at(-1), { pathname: '/study/entities', params: { bookId: 'dom' } });
  // B38: o grifo feito no leitor aparece quando o caderno volta a ter o foco.
  const refocus = () => act(async () => { for (const callback of [...focusCallbacks]) callback(); await new Promise(resolve => setTimeout(resolve, 0)); });
  const domBefore = highlights.get('dom'); highlights.set('dom', [...domBefore, stored('h9', 'c1', 40, 'mais um trecho')]);
  await refocus(); assert.ok(text(r.root).includes('mais um trecho'), 'B38: voltar relê os grifos'); assert.ok(text(r.root).includes('3 grifos'));
  highlights.set('dom', domBefore); await refocus();
  await press(byLabel(r, 'Revisar 1 flashcard deste livro que vencem hoje'), 'Revisar');
  assert.deepEqual(routes.at(-1), { pathname: '/study/today', params: { bookId: 'dom' } }, 'Revisar abre a fila só deste livro');
  await press(byLabel(r, 'Ver no livro: olhos de ressaca'), 'grifo');
  assert.deepEqual(routes.at(-1), { pathname: '/reader/[bookId]', params: { bookId: 'dom' } }); assert.equal(takeReaderJump('dom').quote, 'olhos de ressaca', 'O leitor recebe o trecho pela memória');
  await press(byLabel(r, 'Exportar grifos e notas deste livro'), 'Exportar'); assert.equal(r.root.findByType('HighlightExportModal').props.bookId, 'dom');
  const exportedSentences = () => r.root.findByType('HighlightExportModal').props.sentences; assert.deepEqual(exportedSentences(), [], 'sem frase escrita, nada a mais na exportação');
  await act(async () => r.root.findByType('HighlightExportModal').props.onClose());
  // Escrever, falhar, salvar, editar e apagar a frase.
  await press(byLabel(r, 'Escrever o capítulo em uma frase: II · Do livro'), 'escrever');
  const input = () => r.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'O capítulo em uma frase: II · Do livro');
  assert.equal(input().props.maxLength, 300);
  await act(async () => input().props.onChangeText('Bentinho  vê os olhos de Capitu.'));
  failWrite = true; await press(r.root.findAll(n => n.props.label === 'Salvar frase')[0], 'Salvar'); failWrite = false;
  assert.ok(text(r.root).includes('disco cheio')); assert.equal(input().props.value, 'Bentinho  vê os olhos de Capitu.', 'Falha mantém o texto no campo');
  await press(r.root.findAll(n => n.props.label === 'Salvar frase')[0], 'Salvar');
  all = text(r.root); assert.ok(all.includes('Frase do capítulo salva.')); assert.ok(all.includes('Bentinho vê os olhos de Capitu.'), 'Frase normalizada no caderno');
  await press(byLabel(r, 'Exportar grifos e notas deste livro'), 'Exportar'); assert.deepEqual(exportedSentences(), [{ chapter: 'II · Do livro', text: 'Bentinho vê os olhos de Capitu.' }], 'a frase vai na exportação do livro');
  await act(async () => r.root.findByType('HighlightExportModal').props.onClose());
  assert.equal((await studyRepository.load()).chapterSentences[0].chapterKey, 'c2');
  await press(byLabel(r, 'Editar a frase do capítulo: Bentinho vê os olhos de Capitu.'), 'editar'); await act(async () => input().props.onChangeText(''));
  await press(r.root.findAll(n => n.props.label === 'Salvar frase')[0], 'Salvar'); assert.ok(text(r.root).includes('Frase do capítulo apagada.'));
  assert.equal((await studyRepository.load()).chapterSentences, undefined);
  await press(pressables(r).find(n => text(n).includes('Mostrar capítulos sem anotações (2)')), 'mostrar vazios');
  assert.ok(text(r.root).includes('IV · Vazio')); assert.ok(byLabel(r, 'Escrever o capítulo em uma frase: Capítulo sem título'), 'Capítulo sem título também ganha frase');
  await act(async () => r.unmount());
  // Conta sem flashcards: grifos e frases continuam; flashcards e revisão somem.
  canFlashcards = false; await act(async () => { r = create(React.createElement(BookNotebookScreen)); });
  all = text(r.root); assert.ok(all.includes('2 grifos · 1 nota') && !all.includes('flashcard'), all.slice(0, 200)); assert.equal(byLabel(r, 'Revisar 1 flashcard deste livro que vencem hoje'), undefined);
  assert.equal(byLabel(r, 'Personagens e conceitos deste livro'), undefined, 'sem estudo liberado, sem fichas');
  await act(async () => r.unmount()); canFlashcards = true;
  // Livro sem capítulos guardados: ordem pelos grifos, sem erro.
  chapters.delete('dom'); await act(async () => { r = create(React.createElement(BookNotebookScreen)); });
  all = text(r.root); assert.ok(all.includes('olhos de ressaca')); assert.ok(!all.includes('Não foi possível'), 'Sem capítulos guardados não é erro');
  await act(async () => r.unmount());
  // Troca de conta no meio da leitura e livro que não existe.
  pendingSwitch = 1; await act(async () => { r = create(React.createElement(BookNotebookScreen)); });
  assert.ok(text(r.root).includes('A conta mudou'), 'Dados de outra conta são descartados'); await act(async () => r.unmount());
  params = { bookId: 'nao-existe' }; await act(async () => { r = create(React.createElement(BookNotebookScreen)); });
  assert.ok(text(r.root).includes('Este livro não está na sua biblioteca.')); await act(async () => r.unmount());
  const study = require('node:fs').readFileSync('app/(tabs)/study.tsx', 'utf8');
  assert.match(study, /<ListGroup title="Seus livros">/); assert.match(study, /router\.push\(`\/notebook\/\$\{item\.bookId\}` as never\)/, '"Seus livros" abre o caderno');
  assert.ok(require('node:fs').existsSync('app/notebook/[bookId].tsx'));
  Date.now = realNow;
  console.log('PASS caderno do livro: chapters in book order (unknown after, "Sem capítulo" last), passages in text order, one sentence per chapter (normalized, 300 chars, empty deletes, refused/failed writes keep the old one, accounts isolated), book cards by source or linked deck; real screen (counts, cloze hidden, Revisar only this book, highlight opens the passage through memory, export of this book, write/fail/save/edit/delete sentence, empty chapters on request, account without flashcards, no stored chapters, account switch discarded, missing book). Not Android/browser proof.');
})().catch(e => { console.error(e); process.exitCode = 1; });
