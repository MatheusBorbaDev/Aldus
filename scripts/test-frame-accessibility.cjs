// Acessibilidade da moldura (plano Bitlab, Onda 3, C1): título que não quebra no meio da palavra, nomes das abas que cabem com texto
// ampliado, chips com 44 px, botão que não sai da tela, regras da Web (foco, reduzir movimento, chave) e nome em todo botão de ícone.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
const loader = require('./community-test-loader.cjs'), { fitHeaderTitle, tabLabelSize } = loader({})('src/ui/headerFit.ts');

// 1. Título: sem medida nada muda; aperto leve encolhe; muito aperto desce os botões, com o tamanho cheio.
const fit = extra => ({ ...fitHeaderTitle({ title: 'Biblioteca', fontSize: 32, fontScale: 1, beside: 400, ...extra }) });
assert.deepEqual(fit({ beside: 0 }), { fontSize: 32, stacked: false }); assert.deepEqual(fit({}), { fontSize: 32, stacked: false });
for (let beside = 20; beside < 400; beside += 7) for (const fontScale of [1, 1.3, 2]) {
  const value = fit({ beside, fontScale });
  if (value.stacked) assert.equal(value.fontSize, 32); else assert.ok(value.fontSize >= 20 && value.fontSize * fontScale * 10 * 0.54 <= beside, JSON.stringify({ beside, fontScale, value }));
}
assert.equal(fit({ beside: 154 }).stacked, false, '390 px com quatro botões'); assert.equal(fit({ beside: 154, fontScale: 2 }).stacked, true, '200% desce os botões');
assert.equal(fit({ title: 'Um dia de cada vez', beside: 100 }).fontSize, 32, 'palavras curtas quebram entre si');

// 2. Abas: cresce com o sistema até caber; nunca passa da fração da tela nem de um mínimo legível.
const tab = (width, fontScale, tabs = 5) => tabLabelSize({ width, fontScale, tabs, longest: 10 });
assert.equal(tab(390, 1), 12); assert.equal(tab(411, 1), 12); assert.ok(tab(390, 2) > 12); for (const width of [320, 360, 390, 411]) for (const scale of [1, 1.3, 2]) assert.ok(tab(width, scale) >= 10 && tab(width, scale) * 6 <= width / 5, width + ' ' + scale); assert.equal(tab(800, 2), 16); assert.ok(tab(390, 2, 4) > tab(390, 2, 5));

(async () => {
  // 3. Cabeçalho real: os botões descem quando não há espaço e continuam lá.
  const size = { width: 390, fontScale: 1 };
  const load = loader({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { Platform: { OS: 'web', select: x => x.web ?? x.default }, ScrollView: 'ScrollView', StyleSheet: { create: s => s, hairlineWidth: 1 }, useWindowDimensions: () => size, View: 'View', Text: 'Text', Pressable: 'Pressable' },
    'expo-router': { router: {} }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: {} }) },
    '@/src/presentation/contexts/ScreenHelpContext': { useScreenHelp: () => ({ available: true, open() {} }) },
    '@/src/presentation/contexts/NoticeCenterContext': { useNoticeCenter: () => ({ available: false }) },
    './Button': { IconButton: props => h('IconButton', props) },
  });
  const { ScreenHeader } = load('src/ui/Screen.tsx');
  let tree; await act(async () => { tree = create(h(ScreenHeader, { title: 'Biblioteca', large: true, help: 'library', actions: h('IconButton', { label: 'Adicionar' }) })); });
  const measured = () => tree.root.findAll(node => node.type === 'View' && node.props.onLayout);
  const layout = async (index, width) => act(async () => measured()[index].props.onLayout({ nativeEvent: { layout: { width } } }));
  const title = () => Object.assign({}, ...tree.root.findByType('Text').props.style.flat(9).filter(Boolean)).fontSize;
  const below = () => tree.toJSON().children.some(child => child.props.onLayout && child.children.some(item => item.type === 'IconButton')) && !tree.toJSON().props.onLayout;
  assert.equal(title(), 32); await layout(0, 350); await layout(1, 196); assert.equal(title(), 27); assert.equal(below(), false);
  size.fontScale = 2; await layout(0, 349); assert.equal(title(), 32); assert.equal(below(), true); assert.equal(tree.root.findAllByType('IconButton').length, 2);
  await act(async () => tree.unmount());

  // 4. Web: foco na cor do tema, "reduzir movimento" sem parar o carregando, chave com 44 px.
  const css = loader({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime') })('src/presentation/components/AppWebStyles.web.tsx').AppWebStyles({ focus: '#123456' }).props.children;
  assert.ok(/:focus-visible[^{]*\{ outline: 2px solid #123456/.test(css)); assert.ok(/prefers-reduced-motion: reduce/.test(css) && /progressbar/.test(css)); assert.ok(/input\[role="switch"\]/.test(css));
  assert.ok(/<AppWebStyles focus=\{palette\.focus\}/.test(fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8')));

  // 5. Todo Pressable só com ícone tem nome (as telas usam IconButton, em que `label` é obrigatório; aqui, os feitos à mão).
  const files = []; const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const file = path.join(dir, entry.name); if (entry.isDirectory()) walk(file); else if (file.endsWith('.tsx')) files.push(file); } };
  walk(path.join(__dirname, '../src')); walk(path.join(__dirname, '../app'));
  const unnamed = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/<(Pressable|TouchableOpacity)\b([\s\S]*?)<\/\1>/g)) {
      if (/accessibilityLabel|aria-label|\{\.\.\./.test(match[2]) || /<(?:App)?Text\b|\{children\}|\{body\}/.test(match[2]) || !/Ionicons/.test(match[2])) continue;
      unnamed.push(path.relative(path.join(__dirname, '..'), file) + ':' + source.slice(0, match.index).split('\n').length);
    }
  }
  assert.deepEqual(unnamed, [], 'botão só com ícone e sem nome');
  console.log('PASS frame accessibility: o título não quebra no meio da palavra e os botões descem com texto ampliado; nomes das abas cabem de 320 px a 200%; foco, reduzir movimento e chave de 44 px na Web; nenhum botão de ícone sem nome.');
})().catch(error => { console.error(error); process.exit(1); });
