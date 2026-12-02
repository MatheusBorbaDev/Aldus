// Configurações do painel que valem no app (02/12/2026, pedido do dono): aviso de manutenção, versão mínima do APK, aviso de política e
// Comunidade ligada/desligada. Servidor: a função nova num PostgreSQL local (PGlite) com as migrations reais. App: regras, contexto,
// faixas, abas, Comunidade e Ajustes com o Supabase e o armazenamento simulados. Nenhuma conta ou servidor real.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./admin-test-fixture.cjs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const makeLoader = require('./community-test-loader.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
const MIGRATION = 'supabase/migrations/20261202120000_public_settings.sql';

async function server() {
  const f = await fixture(); await f.db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, f.ids.owner]);
  await f.db.exec('reset role'); await f.db.exec(fs.readFileSync(MIGRATION, 'utf8'));
  const publicRead = async who => { await f.as(who); return (await f.db.query('select public.aldus_public_settings() as v')).rows[0].v; };
  // Sem conta, com conta comum e com a conta pausada: as mesmas quatro chaves, e só elas.
  const expected = { maintenanceNotice: '', supportedVersion: '', policyNotice: '', communityEnabled: true };
  assert.deepEqual(await publicRead(null), expected); assert.deepEqual(await publicRead('user'), expected);
  await f.db.exec('reset role'); await f.db.query("update public.profiles set account_status='disabled' where id=$1", [f.ids.second]);
  assert.deepEqual(await publicRead('second'), expected, 'conta pausada também vê o aviso de manutenção');
  // Mudanças pelo painel chegam à leitura pública; o resto (aviso dos Ajustes, nome do app) não vaza por ela.
  await f.as('owner'); const revisions = {};
  // A revisão é contada por configuração.
  const change = async (key, value) => { const r = await f.change('setting', key, revisions[key] ?? 0, { value }); if (r.ok) revisions[key] = r.revision; return r; };
  for (const [key, value] of [['operation.maintenance_notice', 'Manutenção às 22h'], ['app.policy_notice', 'Política 0.19'], ['features.community_enabled', false], ['operation.supported_version', '22'], ['app.notice', 'SÓ_NOS_AJUSTES'], ['app.public_name', 'NOME_GUARDADO']]) {
    const r = await change(key, value); assert.equal(r.ok, true, `${key}: ${JSON.stringify(r)}`);
  }
  const after = await publicRead(null);
  assert.deepEqual(after, { maintenanceNotice: 'Manutenção às 22h', supportedVersion: '22', policyNotice: 'Política 0.19', communityEnabled: false });
  assert.ok(!JSON.stringify(after).includes('SÓ_NOS_AJUSTES') && !JSON.stringify(after).includes('NOME_GUARDADO'));
  // Versão mínima: só o número do APK (o texto da versão não muda entre APKs). Vazio tira o aviso.
  await f.as('owner');
  for (const bad of ['1.0.0', '0', '022', 'v22', '22 ', '1234567', '-1']) assert.equal((await change('operation.supported_version', bad)).ok, false, bad);
  assert.equal((await change('operation.supported_version', '')).ok, true); assert.equal((await publicRead(null)).supportedVersion, '');
  // As regras antigas continuam: texto onde é texto, verdadeiro/falso onde é recurso, link só https.
  await f.as('owner');
  assert.equal((await change('features.community_enabled', 'false')).ok, false); assert.equal((await change('app.institutional_url', 'javascript:alert(1)')).ok, false); assert.equal((await change('app.public_name', ' ')).ok, false);
  // Quem não é administrador não muda nada, e ninguém grava pela função pública.
  await f.as('user'); assert.equal((await f.change('setting', 'features.community_enabled', revisions['features.community_enabled'], { value: true })).ok, false);
  await f.as(null); await assert.rejects(f.db.query("update public.aldus_system_settings set value='true' where key='features.community_enabled'"));
  await assert.rejects(f.db.query("select aldus_admin_private.validate_setting('app.notice','\"x\"')"));
  // O painel deixa de dizer "depende de publicação" só para as quatro que valem.
  await f.db.exec('reset role');
  const flags = Object.fromEntries((await f.db.query('select key,requires_deploy from public.aldus_system_settings')).rows.map(r => [r.key, r.requires_deploy]));
  assert.deepEqual(flags, { 'app.notice': false, 'app.public_name': true, 'app.institutional_url': true, 'app.policy_notice': false, 'operation.maintenance_notice': false, 'operation.supported_version': false, 'features.community_enabled': false, 'features.battle_enabled': true, 'features.premium_enabled': true, 'features.experimental_enabled': true });
  await f.db.close();
}

// --- App ---
const palette = { text: '#111', secondaryText: '#555', surface: '#fff', background: '#fafafa', border: '#ccc', accent: '#a54', accentSoft: '#fee', tabBar: '#fff' };
let os = 'android', nativeBuild = '21', rpc, storage, appStateListener, pushed;
const storageApi = {
  getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { storage.set(key, value); },
  multiGet: async keys => keys.map(key => [key, storage.get(key) ?? null]),
};
const screens = [];
let screenTop = null; const Probe = () => { screenTop = React.useContext(Insets).top; return null; };
const Tabs = ({ children }) => React.createElement('Tabs', null, children, React.createElement(Probe)); Tabs.Screen = props => { screens.push(props); return null; };
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: s => s }, Platform: { get OS() { return os; } }, useWindowDimensions: () => ({ width: 390, height: 800 }), ColorValue: undefined,
    AppState: { addEventListener: (_, listener) => { appStateListener = listener; return { remove: () => { appStateListener = null; } }; } } },
  'react-native-safe-area-context': { useSafeAreaInsets: () => React.useContext(Insets), SafeAreaInsetsContext: null },
  'expo-constants': { get nativeBuildVersion() { return nativeBuild; } },
  'expo-router': { Tabs, Stack: Object.assign(({ children }) => React.createElement('Stack', null, children), { Screen: () => null }), router: { push: path => { pushed.push(path); } } },
  '@react-native-async-storage/async-storage': storageApi,
  '@expo/vector-icons': { Ionicons: () => null },
  '@/src/data/remote/supabase': { supabase: { rpc: name => { assert.equal(name, 'aldus_public_settings'); return rpc(); } } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/contexts/AuthContext': { useFeatureAccess: () => true },
  '@/src/presentation/components/desktop/DesktopSidebar': { DesktopSidebar: () => null },
  '@/src/ui': { layout: { sidebarBreakpoint: 768 }, typography: { caption: {} } },
  '@/src/community/presentation/CommunityProvider': { CommunityProvider: ({ children }) => React.createElement('CommunityProvider', null, children) },
};
const Insets = React.createContext({ top: 30, bottom: 20, left: 0, right: 0 });
overrides['react-native-safe-area-context'].SafeAreaInsetsContext = Insets;
const load = makeLoader(overrides);
const D = load('src/domain/settings/publicSettings.ts'), C = load('src/presentation/contexts/PublicSettingsContext.tsx');
const { PublicNotices } = load('src/presentation/components/PublicNotices.tsx');
const TabsLayout = load('app/(tabs)/_layout.tsx').default, CommunityLayout = load('app/(tabs)/community/_layout.tsx').default;
const flush = () => act(async () => { for (let n = 0; n < 10; n++) await Promise.resolve(); });
const textOf = view => view.root.findAllByType('Text').map(n => n.children.filter(c => typeof c === 'string').join('')).join('\n');
let view;
const mount = async element => { if (view) await act(async () => view.unmount()); screens.length = 0; await act(async () => { view = create(React.createElement(C.PublicSettingsProvider, null, element)); }); await flush(); };
const lastScreen = name => screens.filter(s => s.name === name).at(-1);
const reply = data => () => Promise.resolve({ data, error: null });
const server22 = { maintenanceNotice: ' Manutenção às 22h ', supportedVersion: '22', policyNotice: 'Política 0.19', communityEnabled: false };
let realNow = Date.now, clock = 1e12; Date.now = () => clock;

async function app() {
  // Regras: valores estranhos viram o padrão, e só um "false" explícito desliga a Comunidade.
  assert.equal(D.readPublicSettings(null), null); assert.equal(D.readPublicSettings([]), null); assert.equal(D.readPublicSettings('x'), null);
  assert.deepEqual(D.readPublicSettings({}), D.DEFAULT_PUBLIC_SETTINGS);
  for (const value of [undefined, null, 'false', 0, true]) assert.equal(D.readPublicSettings({ communityEnabled: value }).communityEnabled, true, String(value));
  assert.equal(D.readPublicSettings({ communityEnabled: false }).communityEnabled, false);
  for (const [raw, build] of [['22', 22], [' 22 ', 22], ['', null], ['1.0.0', null], ['0', null], ['022', null], [22, null]]) assert.equal(D.readPublicSettings({ supportedVersion: raw }).supportedBuild, build, String(raw));
  assert.equal(D.readPublicSettings({ maintenanceNotice: 'x'.repeat(3000) }).maintenanceNotice.length, 2000);
  assert.deepEqual([D.installedBuild('android', '21'), D.installedBuild('web', '21'), D.installedBuild('ios', '21'), D.installedBuild('android', null), D.installedBuild('android', '1.0')], [21, null, null, null, null]);
  const s = D.readPublicSettings(server22);
  assert.deepEqual([D.needsUpdate(21, s), D.needsUpdate(22, s), D.needsUpdate(23, s), D.needsUpdate(null, s), D.needsUpdate(1, D.DEFAULT_PUBLIC_SETTINGS)], [true, false, false, false, false]);
  assert.deepEqual(D.publicNotices(s, 21, null).map(n => n.kind), ['maintenance', 'update', 'policy']);
  assert.deepEqual(D.publicNotices(s, 22, 'Política 0.19').map(n => n.kind), ['maintenance'], 'política fechada some; APK em dia não é avisado');
  assert.deepEqual(D.publicNotices(D.DEFAULT_PUBLIC_SETTINGS, 1, null), []);

  // Celular com APK 21, mínimo 22: as três faixas, Comunidade fora das abas e o topo das telas sem margem dobrada.
  storage = new Map(); pushed = []; os = 'android'; nativeBuild = '21'; rpc = reply(server22);
  await mount(React.createElement(TabsLayout)); let text = textOf(view);
  for (const expected of ['Manutenção: ', 'Manutenção às 22h', 'Atualização: ', 'Política 0.19', 'Ver a Política', 'Fechar']) assert.ok(text.includes(expected), expected + '\n' + text);
  assert.equal(lastScreen('community').options.href, null); for (const name of ['library', 'search', 'study', 'settings']) assert.equal(lastScreen(name).options.href, undefined, name);
  assert.equal(view.root.findAllByType('View').find(v => v.props.style?.paddingTop !== undefined && v.children.length === 3)?.props.style.paddingTop, 30, 'a faixa ocupa o topo');
  assert.equal(view.root.findAll(n => n.props.accessibilityRole === 'alert').length, 2, 'manutenção e atualização são avisos');
  assert.deepEqual(JSON.parse(storage.get(C.PUBLIC_SETTINGS_KEY)), D.readPublicSettings(server22), 'última resposta guardada');
  // Fechar a política guarda o texto fechado; "Ver a Política" abre a Política.
  await act(async () => view.root.findAll(n => n.props.accessibilityLabel === 'Ver a Política de Privacidade')[0].props.onPress()); assert.deepEqual(pushed, ['/legal/privacy']);
  await act(async () => view.root.findAll(n => n.props.accessibilityLabel === 'Fechar o aviso')[0].props.onPress()); await flush();
  assert.ok(!textOf(view).includes('Política 0.19')); assert.equal(storage.get(C.DISMISSED_POLICY_KEY), 'Política 0.19');
  // Com aviso, as telas recebem topo 0 (a faixa já cuidou dele); sem aviso, o topo normal.
  await mount(React.createElement(TabsLayout)); assert.equal(screenTop, 0);
  rpc = reply({}); await mount(React.createElement(TabsLayout)); assert.equal(screenTop, 30); assert.equal(lastScreen('community').options.href, undefined);
  assert.equal(view.root.findAllByType('Text').length, 0, 'sem avisos, sem faixa');

  // Política fechada não volta ao abrir de novo; um texto novo volta.
  rpc = reply({ policyNotice: 'Política 0.19' }); await mount(React.createElement(PublicNotices)); assert.ok(!textOf(view).includes('Política 0.19'));
  rpc = reply({ policyNotice: 'Política 0.20' }); await mount(React.createElement(PublicNotices)); assert.ok(textOf(view).includes('Política 0.20'));
  // Site: nunca pede atualização, mesmo com mínimo alto.
  os = 'web'; rpc = reply({ supportedVersion: '999' }); await mount(React.createElement(PublicNotices)); assert.equal(textOf(view), '');
  os = 'android'; nativeBuild = '999'; rpc = reply({ supportedVersion: '22' }); await mount(React.createElement(PublicNotices)); assert.equal(textOf(view), '', 'APK novo não é avisado');
  nativeBuild = '21';

  // Sem internet: vale a última resposta guardada; um erro nunca esconde a Comunidade nem tira um aviso.
  storage = new Map([[C.PUBLIC_SETTINGS_KEY, JSON.stringify(D.readPublicSettings(server22))]]);
  for (const failing of [() => Promise.resolve({ data: null, error: { message: 'offline' } }), () => Promise.reject(Error('offline')), reply('estranho')]) {
    rpc = failing; clock += 120_000; await mount(React.createElement(TabsLayout));
    assert.equal(lastScreen('community').options.href, null); assert.ok(textOf(view).includes('Manutenção às 22h'));
  }
  storage = new Map([[C.PUBLIC_SETTINGS_KEY, '{estragado']]); rpc = () => Promise.reject(Error('offline')); await mount(React.createElement(TabsLayout));
  assert.equal(lastScreen('community').options.href, undefined, 'cópia estragada: padrão, Comunidade ligada');
  // A resposta do servidor vence a cópia guardada, mesmo que a cópia termine de carregar depois.
  storage = new Map([[C.PUBLIC_SETTINGS_KEY, JSON.stringify({ ...D.DEFAULT_PUBLIC_SETTINGS, communityEnabled: false })]]);
  const slow = storageApi.multiGet; let releaseCache; storageApi.multiGet = keys => { const snapshot = slow(keys); return new Promise(resolve => { releaseCache = () => resolve(snapshot); }); };
  rpc = reply({ communityEnabled: true }); clock += 120_000; await mount(React.createElement(TabsLayout));
  assert.equal(typeof releaseCache, 'function', 'a cópia ainda não chegou'); await act(async () => { releaseCache(); }); await flush();
  assert.equal(lastScreen('community').options.href, undefined, 'a cópia atrasada não desfaz a resposta do servidor'); storageApi.multiGet = slow;

  // Ao voltar para o app, consulta de novo (no máximo uma por minuto): o dono desliga a Comunidade e ela some sem reabrir o app.
  storage = new Map(); let calls = 0; rpc = () => { calls++; return Promise.resolve({ data: { communityEnabled: calls < 2 }, error: null }); };
  clock += 120_000; await mount(React.createElement(TabsLayout)); assert.equal(calls, 1);
  await act(async () => appStateListener('active')); await flush(); assert.equal(calls, 1, 'menos de um minuto: não consulta');
  clock += 61_000; await act(async () => appStateListener('background')); await flush(); assert.equal(calls, 1);
  await act(async () => appStateListener('active')); await flush(); assert.equal(calls, 2); assert.equal(lastScreen('community').options.href, null);

  // Comunidade desligada: um link direto mostra o aviso, sem abrir nada dela; ligada, abre normalmente.
  rpc = reply({ communityEnabled: false }); clock += 120_000; await mount(React.createElement(CommunityLayout));
  assert.match(textOf(view), /Comunidade desligada/); assert.equal(view.root.findAllByType('CommunityProvider').length, 0);
  rpc = reply({ communityEnabled: true }); clock += 120_000; await mount(React.createElement(CommunityLayout)); assert.equal(view.root.findAllByType('CommunityProvider').length, 1);
  await act(async () => view.unmount()); view = null;

  // O atalho da Comunidade em Ajustes é conferido no navegador (tela completa), em `test:admin:web`.
}

// Painel: cada configuração diz o que faz, e a versão mínima só aceita o número do APK.
function admin() {
  const E = makeLoader()('src/admin/domain/settingEffects.ts');
  for (const key of ['app.notice', 'operation.maintenance_notice', 'app.policy_notice', 'operation.supported_version', 'features.community_enabled']) assert.doesNotMatch(E.settingEffect(key), /Sem efeito/, key);
  for (const key of ['app.public_name', 'app.institutional_url', 'features.battle_enabled', 'features.premium_enabled', 'features.experimental_enabled', 'qualquer']) assert.match(E.settingEffect(key), /Sem efeito no app/, key);
  assert.match(E.settingEffect('operation.supported_version'), /não é bloqueado/); assert.match(E.settingEffect('features.community_enabled'), /Nada é apagado/);
  for (const ok of ['', ' ', '22', '1', '999999']) assert.equal(E.settingValueProblem('operation.supported_version', ok), null, ok);
  for (const bad of ['1.0.0', '0', '022', 'v22', '1234567']) assert.match(E.settingValueProblem('operation.supported_version', bad), /número do APK/, bad);
  assert.equal(E.settingValueProblem('app.notice', '1.0.0'), null); assert.equal(E.settingValueProblem('features.community_enabled', false), null);
}

(async () => {
  admin(); await app(); Date.now = realNow; await server();
  console.log('PASS public settings: maintenance, minimum APK (warning only, never on the site), policy (closable until the text changes) and Community on/off reach the app; last answer kept offline, errors never hide anything; server function reads only these four keys for everyone, panel validation and effects.');
})().catch(error => { console.error(error); process.exitCode = 1; });
