// FASE 3, A2: "Todas as anotações". Domínio real (juntar grifos e marcadores de todos os livros, fixados primeiro, busca sem
// acento, filtros) e a tela real com repositórios simulados: só livros da conta, abrir leva ao livro, vazio dito como vazio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const domainLoad = require('./community-test-loader.cjs')({ 'react-native': { Platform: { OS: 'android' } } });
const { collectAnnotations, filterAnnotations, normalizeSearch } = domainLoad('src/domain/study/allAnnotations.ts');

const hl = (id, bookId, text, createdAt, extra = {}) => ({ id, bookId, chapterId: 'c', startCfi: JSON.stringify({ note: extra.note ?? '', chapterTitle: extra.chapter ?? '' }), endCfi: 's', highlightedText: text, colorLabel: 'green', createdAt, pinned: extra.pinned });
const bm = (id, bookId, text, createdAt, note = null) => ({ id, bookId, chapterId: 'c', cfiPosition: null, textPreview: text, note, createdAt });
const read = highlight => { const value = JSON.parse(highlight.startCfi); return { note: value.note, chapterTitle: value.chapter ?? value.chapterTitle }; };

const items = collectAnnotations([
  { book: { id: 'b1', title: 'Dom Casmurro' }, highlights: [hl('h1', 'b1', 'Olhos de ressaca', 5, { note: 'Capitu', chapter: 'XXXII' }), hl('h2', 'b1', 'Trecho fixado', 1, { pinned: true }), hl('intruso', 'b2', 'De outro livro', 9)], bookmarks: [bm('m1', 'b1', 'Marcador do capítulo', 7, 'voltar aqui')] },
  { book: { id: 'b2', title: 'Quincas Borba' }, highlights: [hl('h3', 'b2', 'Ao vencedor, as batatas', 3)], bookmarks: [] },
], read);
assert.deepEqual(items.map(item => item.key), ['h:h2', 'b:m1', 'h:h1', 'h:h3'], 'fixado primeiro, depois do mais recente ao mais antigo; grifo de outro livro ignorado');
assert.deepEqual({ ...items[2] }, { key: 'h:h1', kind: 'highlight', bookId: 'b1', bookTitle: 'Dom Casmurro', text: 'Olhos de ressaca', note: 'Capitu', chapterTitle: 'XXXII', color: 'green', pinned: false, createdAt: 5 });
assert.equal(items[1].chapterTitle, null, 'marcador sem capítulo inventado');
// B16 (auditoria 08/12/2026): marcador de página do PDF não tem trecho; o cartão diz o nome ou a página, nunca fica vazio.
{ const label = { m1: { sourcePage: 12 }, m2: { name: 'Mapa da cidade', sourcePage: 3 }, m3: null, m4: { name: '', chapterTitle: 'II' } };
  const marks = collectAnnotations([{ book: { id: 'p', title: 'Atlas' }, highlights: [], bookmarks: [bm('m1', 'p', '', 4), bm('m2', 'p', '  ', 3), bm('m3', 'p', '', 2), bm('m4', 'p', 'Trecho', 1)] }], read, bookmark => label[bookmark.id]);
  assert.deepEqual(marks.map(item => [item.text, item.chapterTitle]), [['Página 12', null], ['Mapa da cidade', null], ['Marcador', null], ['Trecho', 'II']]); }
assert.equal(normalizeSearch('  ÁGUA Ação '), 'agua acao');
assert.deepEqual(filterAnnotations(items, 'capítu', 'all').map(i => i.key), ['b:m1', 'h:h1'], 'busca sem acento em trecho e nota');
assert.deepEqual(filterAnnotations(items, 'quincas', 'all').map(i => i.key), ['h:h3'], 'busca pelo título do livro');
assert.deepEqual(filterAnnotations(items, '', 'pinned').map(i => i.key), ['h:h2']);
assert.deepEqual(filterAnnotations(items, '', 'bookmark').map(i => i.key), ['b:m1']);
assert.deepEqual(filterAnnotations(items, '', 'highlight').map(i => i.key), ['h:h2', 'h:h1', 'h:h3']);

(async () => {
  const navigations = [], focusCallbacks = new Set();
  let account = 'A';
  const library = {
    A: { books: [{ id: 'b1', title: 'Dom Casmurro', isDeleted: false }, { id: 'apagado', title: 'Removido', isDeleted: true }], highlights: { b1: [hl('h1', 'b1', 'Olhos de ressaca', 5, { note: 'Capitu' })], apagado: [hl('x', 'apagado', 'Não deve aparecer', 9)] }, bookmarks: { b1: [] } },
    B: { books: [], highlights: {}, bookmarks: {} },
  };
  // B15: o título editado em Organizar é o que aparece (o mesmo da Biblioteca).
  const records = { A: { b1: { bookId: 'b1', title: 'Dom Casmurro (edição comentada)' } }, B: {} };
  const deps = { libraryOrganization: { list: async () => records[account] }, appDependencies: {
    bookRepository: { listActive: async () => library[account].books },
    highlightRepository: { listByBookId: async id => library[account].highlights[id] ?? [] },
    bookmarkRepository: { listByBookId: async id => library[account].bookmarks[id] ?? [] },
  } };
  const ui = {
    ActionMenu: () => null, radius: {}, space: {}, touchTarget: 44,
    Button: props => React.createElement('Pressable', { accessibilityLabel: props.accessibilityLabel ?? props.label, onPress: props.onPress }),
    AppText: ({ children }) => React.createElement('Text', null, children), Screen: ({ header, children }) => React.createElement('View', null, header, children),
    ScreenHeader: ({ title }) => React.createElement('Text', null, title), EmptyState: ({ title, description }) => React.createElement('Text', null, `${title} ${description ?? ''}`),
    SearchField: props => React.createElement('TextInput', props), Chip: props => React.createElement('Pressable', { accessibilityLabel: props.label, onPress: props.onPress }), ChipRow: ({ children }) => React.createElement('View', null, children),
  };
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: x => x, hairlineWidth: 1 }, Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 390 }) },
    'expo-router': { router: { push: target => navigations.push(target) }, useFocusEffect: callback => { React.useEffect(() => { focusCallbacks.add(callback); callback(); return () => { focusCallbacks.delete(callback); }; }, [callback]); } },
    '@/src/ui': ui, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/layout/useFormFactor': { useFormFactor: () => 'mobile' },
    '@/src/data/local/GridStateStore': { gridStateStore: { get: async () => null, set: async () => {} } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { border: '#ddd', surface: '#fff' } }) },
    '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: 'HighlightExportModal' },
    '@/src/presentation/services/dependencies': deps,
    '@/src/presentation/components/StudyPanelControls': { studyColorSwatches: { green: '#0f0', yellow: '#ff0', blue: '#00f', pink: '#f0f', purple: '#80f' } },
    '@/src/domain/usecases/StudyHighlights': { readHighlightLocation: read },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ check: () => undefined }) } },
    // Vistas salvas têm suíte própria (`saved-views`); aqui só a lista.
    '@/src/presentation/components/SavedViewsBar': { SavedViewsBar: () => null, useSavedViews: () => ({}) },
  });
  const { AllAnnotationsScreen } = load('src/presentation/screens/AllAnnotationsScreen.tsx');
  let tree;
  const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  await act(async () => { tree = create(React.createElement(AllAnnotationsScreen)); }); await flush();
  const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  assert.match(text(), /Olhos de ressaca/); assert.match(text(), /Capitu/); assert.match(text(), /Dom Casmurro \(edição comentada\)/, 'B15: título editado em Organizar'); assert.ok(!text().includes('Não deve aparecer'), 'livro excluído não entra');
  const open = tree.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel?.startsWith('Abrir Dom Casmurro'));
  await act(async () => open.props.onPress()); assert.deepEqual(navigations.at(-1), { pathname: '/reader/[bookId]', params: { bookId: 'b1' } });
  await act(async () => tree.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === 'Exportar grifos e notas de todos os livros').props.onPress());
  assert.equal(tree.root.findByType('HighlightExportModal').props.bookId, null, 'exports every book'); assert.equal(tree.root.findByType('HighlightExportModal').props.only, undefined);
  // Grade (B2): no celular, marcar e exportar só o marcado.
  const tap = label => act(async () => tree.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label).props.onPress());
  await tap('Selecionar'); await act(async () => tree.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel?.startsWith('Abrir Dom Casmurro')).props.onPress()); assert.equal(navigations.length, 1, 'marcar não abre o livro');
  assert.match(text(), /1 anotação marcada/); await tap('Exportar marcadas'); assert.deepEqual([...tree.root.findByType('HighlightExportModal').props.only], ['h:h1']); await tap('Cancelar a seleção');
  // B17: voltar do livro (a tela recebe o foco de novo) mostra o grifo feito lá.
  library.A.highlights.b1.push(hl('h9', 'b1', 'Grifo feito agora', 9));
  await act(async () => { for (const callback of [...focusCallbacks]) callback(); }); await flush(); assert.match(text(), /Grifo feito agora/, 'B17: relê ao voltar');
  library.A.highlights.b1.pop();
  const search = tree.root.findByType('TextInput'); await act(async () => search.props.onChangeText('batata')); assert.match(text(), /Nenhuma anotação corresponde/);
  await act(async () => tree.unmount());
  account = 'B'; await act(async () => { tree = create(React.createElement(AllAnnotationsScreen)); }); await flush();
  assert.equal(tree.root.findAllByType('Pressable').some(n => n.props.accessibilityLabel?.startsWith('Exportar')), false, 'nothing to export');
  assert.match(text(), /Nenhuma anotação ainda/, 'conta sem anotações: vazio dito como vazio'); assert.ok(!text().includes('Olhos de ressaca'), 'conta B não vê anotações de A');
  await act(async () => tree.unmount());

  assert.match(fs.readFileSync('app/(tabs)/library.tsx', 'utf8'), /label: "Todas as anotações"[^\n]*router\.push\("\/annotations"/);
  assert.match(fs.readFileSync('app/annotations.tsx', 'utf8'), /<AuthGuard><AllAnnotationsScreen \/><\/AuthGuard>/);
  console.log('PASS all annotations: grifos e marcadores de todos os livros, fixados primeiro, busca sem acento (trecho, nota, capítulo, livro), filtros, livro excluído fora, conta B isolada, abrir leva ao livro. Sem aparelho.');
})().catch(error => { console.error(error); process.exit(1); });
