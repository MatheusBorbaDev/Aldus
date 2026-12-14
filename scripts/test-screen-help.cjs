// A2 (plano Bitlab → Aldus, 09/12/2026): ajuda de cada tela. Os textos só citam rótulos que existem na tela (conferido no código),
// cada link vai a um destino da paleta, o F1 abre a ajuda da rota atual (fora do leitor), o botão ? do cabeçalho abre a da tela,
// a busca acha sem acento, Esc fecha e devolve o foco. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const listeners = new Map();
global.window = {
  addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
  removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? []).filter(other => other !== fn)),
};
let focused = null;
global.document = { get activeElement() { return focused; } };
const press = init => { let prevented = false; const event = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init, preventDefault() { prevented = true; } }; for (const fn of listeners.get('keydown') ?? []) fn(event); return prevented; };

const palette = { text: '#222', secondaryText: '#555', border: '#ddd', panel: '#fff', overlay: '#0008', accent: '#854', input: '#fff' };
const tokens = { elevation: { floating: {} }, layout: { sidebarBreakpoint: 768 }, radius: { md: 10, pill: 999 }, space: { xs: 4, sm: 8, md: 12, lg: 16 }, touchTarget: 44, typography: { body: {} } };
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 1280, height: 800 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/ui/Text': { AppText: 'AppText' },
  '@/src/ui/tokens': tokens,
};
const load = require('./community-test-loader.cjs')(overrides);
const help = load('src/help/screenHelp.ts');
const { PALETTE_DESTINATIONS } = load('src/domain/navigation/commandPalette.ts');
const panel = load('src/presentation/components/HelpPanel.tsx');
const contextModule = load('src/presentation/contexts/ScreenHelpContext.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

(async () => {
  // 1. A ajuda só promete o que a tela tem: cada rótulo citado existe no código da tela.
  const sources = {
    library: ['app/(tabs)/library.tsx'],
    discover: ['src/presentation/screens/CatalogScreen.tsx'],
    study: ['app/(tabs)/study.tsx'],
    annotations: ['src/presentation/screens/AllAnnotationsScreen.tsx', 'src/presentation/components/DataGrid.tsx'],
    account: ['src/presentation/screens/SettingsScreen.tsx'],
    admin: ['src/admin/presentation/AdminScreen.tsx'],
  };
  for (const topic of help.HELP_TOPICS) {
    if (topic.key === 'general') continue;
    const code = sources[topic.key].map(read).join('\n');
    for (const label of topic.mentions) assert.ok(code.includes(label), `${topic.key}: a tela tem "${label}"`);
    assert.ok(topic.steps.length >= 3 && topic.steps.length <= 5, `${topic.key}: de 3 a 5 passos`);
    assert.ok(topic.purpose.length <= 120, `${topic.key}: propósito de uma linha`);
    for (const step of topic.steps) assert.ok(step.length <= 170, `${topic.key}: passo curto (${step.length})`);
  }
  // Os links da ajuda só levam a telas que qualquer conta abre (nada de Admin, Comunidade ou tela só do Android).
  for (const topic of help.HELP_TOPICS) for (const id of topic.related) {
    const destination = PALETTE_DESTINATIONS.find(d => d.id === id);
    assert.ok(destination, `destino existe: ${id}`);
    assert.equal(destination.requires, undefined, `link da ajuda sem permissão especial: ${id}`);
  }
  // Nenhum texto promete levar ao trecho: das telas cobertas, nenhuma vai ao trecho ao tocar.
  assert.doesNotMatch(help.HELP_TOPICS.flatMap(t => t.steps).join(" "), /(vai|leva|abre|volta)[^.]{0,25}trecho/i);
  assert.equal(new Set(help.HELP_TOPICS.map(t => t.key)).size, help.HELP_TOPICS.length);
  // Formatos da exportação citados na ajuda = os da janela de exportação.
  const exportModal = read('src/presentation/components/HighlightExportModal.tsx');
  for (const format of ['Markdown', 'CSV para o Readwise', 'Texto simples', 'Word', 'PDF']) assert.ok(exportModal.includes(`"${format}"`), `exportação tem ${format}`);
  assert.match(help.helpTopic('annotations').steps.join(' '), /Markdown, CSV para o Readwise, texto simples, Word ou PDF/);
  // Tocar numa anotação abre o livro (não o trecho): a ajuda não promete o trecho.
  assert.match(read('src/presentation/screens/AllAnnotationsScreen.tsx'), /pathname: "\/reader\/\[bookId\]", params: \{ bookId: item\.bookId \} \}/);
  assert.doesNotMatch(help.helpTopic('annotations').steps.join(' '), /trecho dela|vai ao trecho/);
  // O F1 do leitor continua sendo dos atalhos de leitura; a ajuda geral diz isso sem prometer outra coisa.
  assert.match(read('src/domain/reader/readerShortcuts.ts'), /keys: \["\?"\], text: "Mostrar estes atalhos"/);
  // "Sem IA" e "Gerar do livro" citados batem com a ferramenta do Estudo.
  assert.match(read('app/(tabs)/study.tsx'), /title="Gerar do livro" description="Rascunhos editáveis a partir de capítulos, sem IA"/);
  // Nada em inglês nos textos de ajuda.
  const allText = help.HELP_TOPICS.flatMap(t => [t.title, t.purpose, ...t.steps]).join(' ');
  assert.doesNotMatch(allText, /\b(the|and|click|settings|help|screen)\b/i);

  // 2. Qual ajuda o F1 abre em cada rota.
  assert.equal(help.helpKeyForRoute(['(tabs)', 'library']), 'library');
  assert.equal(help.helpKeyForRoute(['(tabs)', 'search']), 'discover');
  assert.equal(help.helpKeyForRoute(['(tabs)', 'study']), 'study');
  assert.equal(help.helpKeyForRoute(['study', '[deckId]']), 'general', 'sessão de estudo não é a aba Estudo');
  assert.equal(help.helpKeyForRoute(['(tabs)', 'settings']), 'account');
  assert.equal(help.helpKeyForRoute(['annotations']), 'annotations');
  assert.equal(help.helpKeyForRoute(['admin']), 'admin');
  assert.equal(help.helpKeyForRoute(['diary']), 'general');
  assert.equal(help.helpTopic('nada').key, 'general');

  // 3. Busca: sem acento, várias palavras, a tela atual primeiro, nada inventado.
  assert.deepEqual(help.searchHelp('', 'study').map(t => t.key)[0], 'study', 'sem busca, a tela atual primeiro');
  assert.equal(help.searchHelp('', 'study').length, help.HELP_TOPICS.length);
  assert.ok(help.searchHelp('exportar', 'library').some(t => t.key === 'annotations'));
  assert.ok(help.searchHelp('sincronizacao', 'library').some(t => t.key === 'account'), 'sem acento');
  assert.deepEqual(help.searchHelp('sortear livro', 'library').map(t => t.key), ['discover'], 'várias palavras');
  assert.deepEqual(help.searchHelp('xyzzy', 'library'), []);

  // 4. Atalho: F1 puro.
  assert.ok(help.isHelpShortcut({ key: 'F1', ctrlKey: false, metaKey: false }));
  assert.ok(!help.isHelpShortcut({ key: 'F1', ctrlKey: true, metaKey: false }));
  assert.ok(!help.isHelpShortcut({ key: 'F1', ctrlKey: false, metaKey: false, shiftKey: true }));
  assert.ok(!help.isHelpShortcut({ key: 'F2', ctrlKey: false, metaKey: false }));

  // 5. O painel montado.
  const navigations = [];
  let probe = null;
  const Probe = () => { probe = React.useContext(contextModule.ScreenHelpContext); return null; };
  const tree = props => React.createElement(panel.ScreenHelpProvider, { routeKey: 'library', navigate: href => navigations.push(href), enabled: true, ...props }, React.createElement(Probe));
  let renderer;
  await act(async () => { renderer = create(tree({})); });
  const dialog = () => renderer.root.findAll(node => node.type === panel.HelpPanel)[0] ?? null;
  const regions = () => renderer.root.findAllByProps({ role: 'region' }).map(node => node.props['aria-label']);
  assert.equal(dialog(), null);
  assert.ok(probe.available);
  const opener = { isConnected: true, focus() { focused = this; } };
  focused = opener;
  let prevented;
  await act(async () => { prevented = press({ key: 'F1' }); });
  assert.ok(prevented, 'F1 não abre a ajuda do navegador');
  assert.equal(dialog().props.current, 'library', 'F1 abre a ajuda da rota atual');
  assert.deepEqual(regions(), ['Biblioteca'], 'só a tela atual aberta; as outras recolhidas');
  assert.ok(renderer.root.findAll(node => node.type === 'AppText' && node.props.children === 'Esta tela').length === 1);
  const steps = renderer.root.findAllByProps({ role: 'listitem' });
  assert.equal(steps.length, help.helpTopic('library').steps.length, 'passos numerados');
  const collapsed = renderer.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityState?.expanded === false);
  assert.equal(collapsed.length, help.HELP_TOPICS.length - 1);
  await act(async () => collapsed.find(node => node.props.accessibilityLabel.startsWith('Estudo:')).props.onPress());
  assert.deepEqual(regions(), ['Estudo'], 'tocar abre outra tela da ajuda');
  const input = () => renderer.root.findByType('TextInput');
  await act(async () => input().props.onChangeText('exportar'));
  assert.ok(regions().includes('Todas as anotações'), 'a busca mostra os achados abertos');
  await act(async () => input().props.onChangeText('xyzzy'));
  assert.equal(regions().length, 0);
  assert.ok(renderer.root.findAll(node => node.type === 'AppText' && String(node.props.children).startsWith('Nada encontrado na ajuda')).length === 1);
  focused = null;
  await act(async () => input().props.onKeyPress({ nativeEvent: { key: 'Escape' } }));
  assert.equal(dialog(), null, 'Esc fecha');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  assert.equal(focused, opener, 'o foco volta');

  await act(async () => probe.open('annotations'));
  assert.equal(dialog().props.current, 'annotations', 'o botão da tela abre a ajuda dela');
  const link = renderer.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'Abrir Biblioteca')[0];
  await act(async () => link.props.onPress());
  assert.deepEqual(navigations, ['/library'], 'o link abre a tela');
  assert.equal(dialog(), null, 'e fecha a ajuda');
  await act(async () => { press({ key: 'F1' }); });
  await act(async () => { press({ key: 'F1' }); });
  assert.equal(dialog(), null, 'F1 de novo fecha');

  // Leitor (enabled falso): F1 fica com o leitor, a ajuda aberta fecha.
  await act(async () => probe.open());
  await act(async () => { renderer.update(tree({ enabled: false })); });
  assert.equal(dialog(), null);
  await act(async () => { prevented = press({ key: 'F1' }); });
  assert.ok(!prevented, 'no leitor, o F1 continua do leitor');
  assert.equal(dialog(), null);
  await act(async () => probe.open('library'));
  assert.equal(dialog(), null);
  assert.equal(probe.available, false);
  await act(async () => renderer.unmount());
  assert.equal((listeners.get('keydown') ?? []).length, 0);

  // 6. Cabeçalho de tela: o botão ? só aparece com a ajuda disponível e abre a ajuda da tela.
  const opened = [];
  const screenLoad = require('./community-test-loader.cjs')({
    ...overrides,
    'expo-router': { router: { canGoBack: () => false, back() {}, replace() {} } },
    './Button': { IconButton: 'IconButton' },
    './Text': { AppText: 'AppText' },
    './tokens': { layout: { content: 1120, narrow: 640, gutter: () => 16 }, space: { xs: 4, sm: 8, md: 12, lg: 16, xxs: 2, xxl: 24 }, touchTarget: 44, typography: { display: { fontSize: 32 }, title: { fontSize: 26 } } },
    '@/src/presentation/contexts/ScreenHelpContext': contextModule,
  });
  const { ScreenHeader } = screenLoad('src/ui/Screen.tsx');
  const withHelp = (available, props) => React.createElement(contextModule.ScreenHelpContext.Provider, { value: { available, open: key => opened.push(key) } }, React.createElement(ScreenHeader, props));
  let header;
  await act(async () => { header = create(withHelp(true, { title: 'Biblioteca', help: 'library' })); });
  const button = header.root.findAll(node => node.type === 'IconButton' && node.props.icon === 'help-circle-outline');
  assert.equal(button.length, 1);
  assert.equal(button[0].props.label, 'Ajuda: o que a tela Biblioteca faz');
  await act(async () => button[0].props.onPress());
  assert.deepEqual(opened, ['library']);
  await act(async () => header.update(withHelp(false, { title: 'Biblioteca', help: 'library' })));
  assert.equal(header.root.findAll(node => node.type === 'IconButton' && node.props.icon === 'help-circle-outline').length, 0, 'sem ajuda disponível, sem botão');
  await act(async () => header.update(withHelp(true, { title: 'Diário' })));
  assert.equal(header.root.findAll(node => node.type === 'IconButton' && node.props.icon === 'help-circle-outline').length, 0, 'tela sem chave, sem botão');

  // 7. Ligações: cada tela-chave tem a chave da ajuda; a raiz monta o provider fora do leitor.
  assert.match(read('app/(tabs)/library.tsx'), /title="Biblioteca"\s+help="library"/);
  assert.equal((read('app/(tabs)/study.tsx').match(/large help="study"/g) ?? []).length, 2, 'Estudo com e sem flashcards');
  assert.match(read('src/presentation/screens/AllAnnotationsScreen.tsx'), /back help="annotations"/);
  assert.match(read('src/presentation/screens/CatalogScreen.tsx'), /large help="discover"/);
  assert.match(read('src/presentation/screens/SettingsScreen.tsx'), /<SettingsLayout title="Conta" back=\{false\} help="account"/);
  assert.match(read('src/presentation/components/SettingsLayout.tsx'), /large=\{!back\} help=\{help\}/);
  assert.match(read('src/admin/presentation/AdminScreen.tsx'), /screenHelp\.available\?<Button title="Ajuda" icon="help-circle-outline" onPress=\{\(\)=>screenHelp\.open\('admin'\)\}\/>/);
  assert.match(read('app/_layout.tsx'), /<ScreenHelpProvider enabled=\{paletteEnabled\} routeKey=\{helpKeyForRoute\(segments\.map\(String\)\)\}/);

  console.log(`PASS screen help: ${help.HELP_TOPICS.length} tópicos (6 telas e o geral) que só citam rótulos existentes; links para destinos da paleta; F1 abre a ajuda da rota (fora do leitor) e fecha; botão ? no cabeçalho só com ajuda disponível; busca sem acento; Esc devolve o foco.`);
})().catch(error => { console.error(error); process.exit(1); });
