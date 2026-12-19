// Telas de conta com a marca (19/12/2026, item 2 do levantamento de 18/12): dentro do AuthForm as cores são as da paleta Clássico
// (verde-tinta, creme e terracota) no claro ou no escuro escolhido, qualquer que seja a paleta do app; fora dele o app segue a escolha
// da pessoa, e nada é gravado por isso. A medalha da marca substitui o ícone genérico de livro.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
let stored = {}; const writes = [];
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image', useColorScheme: () => 'light', StyleSheet: { create: x => x, hairlineWidth: 1 } },
  '@react-native-async-storage/async-storage': (() => { const storage = { getItem: async key => stored[key] ?? null, setItem: async (key, value) => { writes.push([key, value]); } }; return { __esModule: true, default: storage, ...storage }; })(),
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'expo-router': { router: { push: () => undefined } },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@/src/ui': { AppText: 'AppText', Button: 'Button', radius: { md: 8 }, space: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 }, touchTarget: 44, typography: { body: {} } },
};
const load = require('./community-test-loader.cjs')(overrides);
const theme = load('src/presentation/contexts/AppThemeContext.tsx');
const { AuthForm } = load('src/presentation/components/AuthForm.tsx');
const { appPalettes } = load('src/theme/tokens.ts');

(async () => {
  for (const name of Object.keys(appPalettes)) for (const mode of ['light', 'dark']) {
    stored = { '@kindle/appTheme': mode, '@aldus/app-palette.v1': name }; writes.length = 0;
    const seen = {};
    const Probe = ({ at }) => { seen[at] = theme.useAppTheme().palette; return null; };
    let tree;
    await act(async () => { tree = create(h(theme.AppThemeProvider, null, h(Probe, { at: 'app' }), h(AuthForm, { title: 'Entrar' }, h(Probe, { at: 'auth' })))); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.equal(seen.app, appPalettes[name][mode], `${name}/${mode}: fora das telas de conta vale a paleta escolhida`);
    assert.equal(seen.auth, appPalettes.classic[mode], `${name}/${mode}: tela de conta com as cores da marca no mesmo claro/escuro`);
    const screen = tree.root.findAll(node => node.type === 'View')[0];
    assert.equal(Object.assign({}, ...[screen.props.style].flat(Infinity).filter(Boolean)).backgroundColor, appPalettes.classic[mode].background, `${name}/${mode}: fundo da tela`);
    assert.equal(tree.root.findAll(node => node.props.testID === 'auth-brand-medal').length, 1, 'medalha da marca');
    assert.equal(tree.root.findAll(node => node.type === 'Ionicons' && node.props.name === 'book-outline').length, 0, 'sem o ícone genérico');
    assert.ok(!writes.some(([key]) => key === '@aldus/app-palette.v1'), `${name}/${mode}: abrir a tela de conta não grava paleta`);
    await act(async () => tree.unmount());
  }
  console.log('PASS auth brand: paleta Clássico nas 12 combinações (6 paletas × claro/escuro), app fora segue a escolha, medalha, nada gravado');
})().catch(error => { console.error(error); process.exit(1); });
