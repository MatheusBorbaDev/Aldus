// Dicas por tela (plano Bitlab, Onda 3, C4): três por tela, dispensar, voltar por Ajustes com as abas montadas, link para a ajuda, e nada
// prometido que a tela não tenha. Cartão, guarda e Ajustes reais; AsyncStorage controlado.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, store = new Map(), helped = []; let fail = false, help = true;
const storage = { getItem: async key => { if (fail) throw Error('read'); return store.get(key) ?? null; }, setItem: async (key, value) => { store.set(key, value); }, removeItem: async key => { if (fail) throw Error('remove'); store.delete(key); } };
const pass = type => props => h(type, props, props.children), palette = {};
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', StyleSheet: { create: x => x, hairlineWidth: 1 }, Linking: {} }, '@expo/vector-icons': { Ionicons: 'Icon' }, 'expo-router': { router: { push() {} } },
  '@react-native-async-storage/async-storage': { default: storage, ...storage },
  '@/src/ui': { AppText: pass('Text'), Button: pass('Button'), ListRow: pass('Row'), radius: {}, space: {} },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) }, '../contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/contexts/ScreenHelpContext': { useScreenHelp: () => ({ available: help, open: key => helped.push(key) }) },
  '../components/MotionCuesControl': { MOTION_CUES_SUPPORTED: false }, '../contexts/AuthContext': { useAuth: () => ({ profile: null, user: null }) }, '../contexts/PublicSettingsContext': { usePublicSettings: () => ({ settings: {} }) },
  '../components/ReaderSettingsPanel': { ReaderSettingsPanel: () => null }, '../components/SettingsLayout': { SettingsGroup: pass('Group'), SettingsLayout: pass('Layout'), SettingsLink: pass('Link') },
  '@/src/admin/presentation/AdminEntry': { AdminEntry: () => null }, '@/src/domain/schools/schoolsFeature': { SCHOOLS_ENABLED: false }, '@/src/legal/appMetadata': { getAppMetadata: () => ({ version: '1', build: '1' }) },
});
const { SCREEN_TIPS } = load('src/help/screenTips.ts'), { ScreenTips } = load('src/presentation/components/TipsCard.tsx'), { FirstStepsCard } = load('src/presentation/components/FirstStepsCard.tsx');
const Settings = load('src/presentation/screens/SettingsScreen.tsx').default;
const flush = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
const mount = async element => { let tree; await act(async () => { tree = create(element); }); await flush(); return tree; };
const text = tree => tree.root.findAllByType('Text').map(node => [].concat(node.props.children).join('')).join('\n');
const press = async (tree, label, type = 'Button') => { const found = tree.root.findAllByType(type).find(node => node.props.label === label || node.props.title === label); assert.ok(found, label); await act(async () => found.props.onPress()); await flush(); };

(async () => {
  // 1. Três por tela, curtas; cada rótulo citado existe no código da tela.
  const sources = { discover: ['src/presentation/screens/CatalogScreen.tsx', 'src/presentation/components/CatalogBookSheet.tsx'], study: ['app/(tabs)/study.tsx'], annotations: ['src/presentation/screens/AllAnnotationsScreen.tsx', 'src/presentation/components/SavedViewsBar.tsx'] };
  const cited = { discover: ['Sortear um livro'], study: ['Revisar', 'Seus livros', 'Leituras de vestibular'], annotations: ['Exportar marcadas', 'Salvar vista'] };
  assert.deepEqual(Object.keys(SCREEN_TIPS), ['discover', 'study', 'annotations']);
  for (const [screen, tips] of Object.entries(SCREEN_TIPS)) {
    assert.equal(tips.length, 3); for (const tip of tips) assert.ok(tip.title.length <= 40 && tip.body.length <= 110, tip.title);
    const code = sources[screen].filter(file => fs.existsSync(file)).map(file => fs.readFileSync(file, 'utf8')).join('\n'), said = tips.map(tip => tip.body).join(' ');
    for (const label of cited[screen]) { assert.ok(said.includes(label), label); assert.ok(code.includes(label), `${screen}: a tela tem "${label}"`); }
    assert.ok(code.includes(`<ScreenTips screen="${screen}" />`), screen);
  }
  assert.ok(!fs.readFileSync('src/presentation/screens/ReaderScreen.tsx', 'utf8').includes('ScreenTips'), 'o leitor fica sem dicas');
  // 2. Uma de cada vez; a ajuda é a da tela; dispensar vale só para aquela tela.
  const study = await mount(h(ScreenTips, { screen: 'study' })), notes = await mount(h(ScreenTips, { screen: 'annotations' })), first = await mount(h(FirstStepsCard));
  assert.match(text(study), /Dicas · 1 de 3/); assert.match(text(study), /Comece pela fila do dia/); assert.doesNotMatch(text(study), /vestibular/);
  await press(study, 'Abrir a ajuda'); assert.deepEqual(helped, ['study']); assert.match(text(study), /1 de 3/, 'abrir a ajuda não dispensa');
  await press(study, 'Próximo'); await press(study, 'Próximo'); assert.match(text(study), /Vai prestar vestibular/); await press(study, 'Entendi'); assert.equal(text(study), '');
  await press(notes, 'Dispensar'); assert.equal(text(notes), ''); assert.match(text(first), /Primeiros passos · 1 de 3/, 'cada cartão tem a sua marca'); await press(first, 'Pular');
  assert.deepEqual([...store.keys()].sort(), ['@aldus/screen-tips.v1:annotations', '@aldus/screen-tips.v1:study', '@kindle/first-steps-seen.v1']);
  const again = await mount(h(ScreenTips, { screen: 'study' })); assert.equal(text(again), '', 'não volta sozinha');
  // 3. Ajustes: falha é dita e nada muda; depois voltam todas, nas telas já montadas e do começo.
  const settings = await mount(h(Settings)), row = () => settings.root.findAllByType('Link').find(node => node.props.title === 'Mostrar as dicas de novo').props.description;
  assert.match(row(), /Biblioteca, de Descobrir, do Estudo e das anotações/);
  fail = true; await press(settings, 'Mostrar as dicas de novo', 'Link'); assert.match(row(), /Não deu/); assert.equal(text(study), ''); fail = false;
  await press(settings, 'Mostrar as dicas de novo', 'Link'); assert.equal(row(), 'Pronto. As dicas voltaram.'); assert.equal(store.size, 0);
  for (const tree of [study, notes, first]) assert.match(text(tree), /1 de 3/);
  // 4. Leitura falha: não aparece. Sem ajuda disponível: sem botão morto.
  fail = true; const failed = await mount(h(ScreenTips, { screen: 'discover' })); assert.equal(text(failed), ''); fail = false;
  help = false; const plain = await mount(h(ScreenTips, { screen: 'discover' })); assert.equal(plain.root.findAllByType('Button').some(node => node.props.label === 'Abrir a ajuda'), false);
  console.log('PASS screen tips: três por tela, rótulos conferidos no código, uma de cada vez, dispensar por tela, ajuda a um toque, voltar por Ajustes com as telas montadas, falha de leitura não insiste, leitor sem dicas.');
})().catch(error => { console.error(error); process.exit(1); });
