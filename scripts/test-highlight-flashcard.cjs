// Grifo → flashcard. Painel real (StudyHighlightsPanel) com repositórios em memória: depois de salvar um grifo aparece o atalho
// "Criar flashcard deste grifo", que abre o editor (aqui um marcador) com o trecho como lacuna e a origem com a âncora (Estudo 2.0,
// fase 2); o deck do livro usa o título legível, só nasce ao salvar e não se duplica numa nova tentativa.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const palette = { text: '#111', secondaryText: '#555', accent: '#a54', panel: '#fff', separator: '#ddd', surface: '#fff', border: '#ddd', background: '#fafafa' };
const highlights = [], decks = [], cards = [];
let id = 0;
const repository = { load: async () => ({ decks: [...decks], cards: [...cards], sessions: [] }), createDeck: async deck => { decks.push(deck); }, createCards: async list => { cards.push(...list); } };
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Platform: { OS: 'android' }, Share: { share: async () => {} }, StyleSheet: { create: x => x } },
  '@expo/vector-icons': { Ionicons: Object.assign(() => null, { glyphMap: {} }) },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: 'u' }, canUse: () => true }) },
  '@/src/presentation/services/dependencies': { appDependencies: { highlightRepository: { save: async h => { const i = highlights.findIndex(x => x.id === h.id); if (i >= 0) highlights[i] = h; else highlights.push(h); }, remove: async () => {}, listByBookId: async () => highlights } } },
  '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: 'HighlightExportModal' },
  '@/src/data/local/FlashcardRepository': { createFlashcardDeckId: () => 'deck-' + (++id), createFlashcardId: () => 'card-' + (++id), flashcardsForUser: () => repository },
  './FlashcardCreateModal': { FlashcardCreateModal: 'FlashcardCreateModal' },
});
const { StudyHighlightsPanel } = load('src/presentation/components/StudyHighlightsPanel.tsx');
const text = node => typeof node === 'string' ? node : (node.children ?? []).map(text).join('');
(async () => {
  const book = { id: 'b1', title: 'sobre-a-vida-feliz', fileName: 'sobre-a-vida-feliz.pdf', author: 'Sêneca' };
  const capture = { version: 1, kind: 'epub-text', chapterId: 'c1', start: 0, end: 25, quote: 'A vida feliz é a virtude.', prefix: '', suffix: '', path: [0] };
  let tree; const props = extra => ({ book, capture, chapterTitle: 'Capítulo I', highlights: [...highlights], onSaved: async () => {}, onSelect: () => {}, onNavigate: () => {}, ...extra });
  await act(async () => { tree = create(React.createElement(StudyHighlightsPanel, props())); });
  const press = async label => { const b = tree.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label); assert.ok(b, 'missing ' + label); await act(async () => { await b.props.onPress(); }); };
  assert.equal(tree.root.findAllByType('Pressable').some(n => n.props.accessibilityLabel === 'Criar flashcard deste grifo'), false, 'no shortcut before saving');
  await press('Exportar grifos e notas'); assert.equal(tree.root.findByType('HighlightExportModal').props.bookId, 'b1', 'exports this book');
  await act(async () => { tree.root.findByType('HighlightExportModal').props.onClose(); }); assert.equal(tree.root.findAllByType('HighlightExportModal').length, 0);
  await press('Salvar grifo');
  assert.equal(highlights.length, 1); assert.ok(text(tree.root).includes('Grifo salvo.'));
  // Estudo 2.0, fase 2 (07/12/2026): o atalho abre o editor já com o trecho como lacuna; nada é gravado antes de salvar.
  const editor = () => tree.root.findAllByType('FlashcardCreateModal')[0];
  await press('Criar flashcard deste grifo');
  assert.ok(editor(), 'editor opens'); const draft = editor().props.initialCard;
  assert.equal(editor().props.draft, true, 'new card, not an edit');
  assert.equal(draft.kind, 'cloze'); assert.equal(draft.statement, capture.quote); assert.deepEqual(draft.clozes, [], 'reader picks the words; nothing invented');
  assert.equal(draft.title, undefined); assert.equal(draft.isTrue, undefined, 'no automatic true/false statement any more');
  assert.equal(draft.source.kind, 'highlight'); assert.equal(draft.source.quote, capture.quote); assert.equal(draft.source.chapterTitle, 'Capítulo I');
  assert.deepEqual(draft.source.anchor, capture, 'origin keeps the reader anchor');
  assert.equal(editor().props.decks[0].title, 'Grifos: Sobre a Vida Feliz', 'book deck uses the readable catalog title, not the file name');
  assert.equal(editor().props.initialDeckId, editor().props.decks[0].id);
  await act(async () => editor().props.onClose());
  assert.equal(tree.root.findAllByType('FlashcardCreateModal').length, 0, 'cancel closes'); assert.equal(decks.length, 0, 'cancel leaves no empty deck behind'); assert.equal(cards.length, 0);
  // Salvar: o deck do livro nasce uma vez, mesmo quando a primeira gravação do flashcard falha e o leitor tenta de novo.
  await press('Criar flashcard deste grifo');
  const chosen = { ...editor().props.initialCard, clozes: [{ start: 2, end: 12 }] };
  const createCards = repository.createCards; repository.createCards = async () => { repository.createCards = createCards; throw new Error('disco cheio'); };
  let failure = null; await act(async () => { await editor().props.onSave(chosen).catch(e => { failure = e; }); }); assert.match(String(failure?.message), /disco cheio/, 'the editor sees the failure and stays open');
  assert.equal(decks.length, 1); assert.equal(cards.length, 0);
  await act(async () => { await editor().props.onSave(chosen); editor().props.onClose(); });
  assert.equal(decks.length, 1, 'retry does not duplicate the book deck'); assert.equal(cards.length, 1); assert.deepEqual(cards[0].clozes, [{ start: 2, end: 12 }]);
  assert.ok(text(tree.root).includes('Flashcard criado no deck “Grifos: Sobre a Vida Feliz”'), 'creation is confirmed');
  assert.equal(tree.root.findAllByType('Pressable').some(n => n.props.accessibilityLabel === 'Criar flashcard deste grifo'), false, 'shortcut disappears after use');
  // O mesmo grifo pelo menu: outro flashcard do mesmo trecho (outras lacunas) vai para o deck que já existe.
  await act(async () => tree.update(React.createElement(StudyHighlightsPanel, props({ capture: null }))));
  await press('Opções do grifo 1'); await press('Criar flashcard');
  assert.equal(editor().props.initialDeckId, decks[0].id, 'existing book deck is reused'); assert.equal(editor().props.decks.filter(d => d.category === 'Grifos').length, 1);
  await act(async () => { await editor().props.onSave({ ...editor().props.initialCard, clozes: [{ start: 17, end: 24 }] }); editor().props.onClose(); });
  assert.equal(decks.length, 1); assert.equal(cards.length, 2);
  await act(async () => tree.unmount());
  // Leitura Livre (18/11): a new highlight from the panel takes the reader's mode; editing keeps the highlight's own mode.
  const { readHighlightLocation } = load('src/domain/usecases/StudyHighlights.ts');
  highlights.length = 0;
  await act(async () => { tree = create(React.createElement(StudyHighlightsPanel, props({ mode: 'pdf-reflow', capture: { ...capture, chapterId: 'b1-reflow-0' } }))); });
  await press('Salvar grifo');
  assert.equal(readHighlightLocation(highlights[0]).mode, 'pdf-reflow');
  await act(async () => tree.update(React.createElement(StudyHighlightsPanel, props({ mode: undefined, capture: null }))));
  await press('Opções do grifo 1'); await press('Editar grifo'); await press('Salvar alterações');
  assert.equal(highlights.length, 1); assert.equal(readHighlightLocation(highlights[0]).mode, 'pdf-reflow', 'editing keeps the mode');
  await act(async () => tree.unmount());
  console.log('PASS highlight → flashcard: shortcut after saving opens the editor prefilled as cloze with the anchor, cancel leaves no deck, book deck created once (retry after a failed write), readable deck title, reused from the menu, Leitura Livre mode kept. Editor is a marker here; not Android.');
})().catch(e => { console.error(e); process.exitCode = 1; });
