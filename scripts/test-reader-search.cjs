// Busca no livro (14/12/2026): o painel lista os trechos do livro inteiro e tocar em um leva a ele. A procura e a marca na página são
// provadas no Chromium, com o documento de verdade (`npm run test:reader:browser`); aqui, o painel e a ligação com a tela. Aparelho: NÃO TESTADO.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const host = name => props => React.createElement(name, props, props.children);
const palette = { background: '#fff', text: '#000', secondaryText: '#555', accent: '#a00', panel: '#fff', separator: '#ddd', onAccent: '#fff' };
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: host('View'), Text: host('Text'), Pressable: host('Pressable'), TextInput: host('TextInput'), ScrollView: host('ScrollView'), Switch: host('Switch'), ActivityIndicator: host('ActivityIndicator'),
    Modal: props => props.visible ? React.createElement('Modal', props, props.children) : null, Platform: { OS: 'android', select: x => x.default }, StyleSheet: { create: x => x, hairlineWidth: 1, absoluteFill: {}, flatten: x => x }, useWindowDimensions: () => ({ width: 320, height: 700 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }, '@expo/vector-icons': { Ionicons: host('Icon') }, 'expo-font': { useFonts: () => [true] },
  '@/src/presentation/components/ReaderSettingsSlider': { ReaderSettingsSlider: host('Slider') }, './ReaderSettingsSlider': { ReaderSettingsSlider: host('Slider') }, './MotionCuesControl': { MotionCuesControl: host('Motion') },
  '@/src/presentation/services/readerFonts': { READER_FONT_SAMPLES: {} }, '@/src/utils/readerUiDiagnostics': { readerUiDiagnostic() {} },
  '@/src/presentation/contexts/ReaderSettingsContext': { useReaderSettings: () => ({ palette, theme: 'paper', font: 'Georgia', fontSize: 16, brightness: 1, resolveTheme: x => x }) },
  '@/src/presentation/layout/useFormFactor': { useFormFactor: () => 'phone' },
});
const { ReaderSettingsPanel, searchSummary } = load('src/presentation/components/ReaderSettingsPanel.tsx');
const match = (n, chapterTitle) => ({ section: n, chapterId: 'c' + n, start: 10 * n, end: 10 * n + 4, before: '…antes do ', match: 'Trem', after: ' depois…', chapterTitle });
const base = { query: 'trem', status: 'done', total: 2, results: [match(1, 'Do título'), match(2, null)], opened: null };

// O que o painel diz em cada caso.
assert.equal(searchSummary({ ...base, status: 'searching', total: 0, results: [] }), 'Buscando no livro…');
assert.equal(searchSummary({ ...base, total: 0, results: [] }), 'Nenhum trecho com “trem”.');
assert.equal(searchSummary(base), '2 trechos. Toque para abrir.'); assert.equal(searchSummary({ ...base, total: 1, results: [match(1)] }), '1 trecho. Toque para abrir.');
assert.equal(searchSummary({ ...base, total: 900 }), '900 trechos. Aqui estão os primeiros 2; para ver outros, busque por mais palavras.');
assert.equal(searchSummary({ ...base, message: 'O leitor não respondeu.' }), 'O leitor não respondeu.');

(async () => {
  const opened = [], searched = []; let tree;
  const panel = search => React.createElement(ReaderSettingsPanel, { visible: true, panelMode: 'search', onClose() {}, searchText: 'trem', onSearchTextChange() {}, onSearch: () => searched.push(1), search, onOpenMatch: index => opened.push(index) });
  await act(async () => { tree = create(panel(null)); });
  const items = () => tree.root.findAll(node => node.type === 'Pressable' && /^Trecho \d+ de/.test(node.props.accessibilityLabel ?? ''));
  assert.equal(items().length, 0);
  await act(async () => tree.update(panel({ ...base, opened: 1 })));
  assert.deepEqual(items().map(node => node.props.accessibilityLabel), ['Trecho 1 de 2, Do título: …antes do Trem depois…', 'Trecho 2 de 2: …antes do Trem depois…']);
  assert.deepEqual(items().map(node => node.props.accessibilityState.selected), [false, true], 'the last one opened is marked');
  items()[1].props.onPress(); assert.deepEqual(opened, [1]);
  tree.root.findByProps({ accessibilityLabel: 'Buscar no livro' }).props.onSubmitEditing(); assert.equal(searched.length, 1);

  // Ligação: pedidos pelo canal das marcações, resposta reconhecida pelo número do pedido, painel fechado só quando o trecho abre.
  const screen = fs.readFileSync('src/presentation/screens/ReaderScreen.tsx', 'utf8');
  assert.match(screen, /bookSearchRequest\.current = \+\+studySequence\.current;\s*setBookSearch\(\{ query, status: "searching"/);
  assert.match(screen, /if \(result\.id === bookSearchRequest\.current\) \{\s*if \(result\.status === "found"\) \{ setReaderPanel\(null\); setControlsVisible\(false\); return; \}/);
  assert.match(screen, /type: "studySearchGo", section: match\.section, start: match\.start, end: match\.end/);
  assert.match(screen, /setBookSearchText\(""\);\s*setBookSearch\(null\);/, 'another book starts without the list');
  console.log('PASS busca no livro: lista com capítulo e trecho, o aberto marcado, contagem honesta e erro dito. Procura e marca: test:reader:browser; aparelho NÃO TESTADO.');
})().catch(error => { console.error(error); process.exitCode = 1; });
