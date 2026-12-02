// Tema do aplicativo na conta (02/12/2026): regra de decisão e o tema real do app com a sincronização real, com login e Supabase simulados.
// Não prova conta, servidor nem aparelho reais.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const makeLoader = require('./community-test-loader.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;

const store = new Map(), writes = [];
const AsyncStorage = { getItem: async key => store.get(key) ?? null, setItem: async (key, value) => { writes.push(key); store.set(key, value); } };
let user = null, server = new Map(), sent = [], failNext = 0, readFails = 0, slowSave = 0, listeners = new Set();
const auth = { useAuth: () => { const [, rerender] = React.useState(0); React.useEffect(() => { const listener = () => rerender(value => value + 1); listeners.add(listener); return () => listeners.delete(listener); }, []); return { user }; } };
const supabase = { supabase: { auth: {
  getUser: async () => { if (readFails > 0) { readFails--; return { data: { user: user && { id: user.id, user_metadata: {} } }, error: { status: 0 } }; } return { data: { user: user && { ...user, user_metadata: server.get(user.id) ?? user.user_metadata } }, error: null }; },
  updateUser: async ({ data }) => { sent.push(JSON.parse(JSON.stringify(data))); if (slowSave) await new Promise(resolve => setTimeout(resolve, slowSave)); if (failNext > 0) { failNext--; return { data: null, error: { status: 500 } }; } if (user) server.set(user.id, { ...(server.get(user.id) ?? user.user_metadata), ...data }); return { data: {}, error: null }; } } } };
const load = makeLoader({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'), 'react-native': { useColorScheme: () => 'light' },
  '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage }, '@/src/data/remote/supabase': supabase, '@/src/presentation/contexts/AuthContext': auth });
const T = load('src/domain/theme/accountTheme.ts'), { AppThemeProvider, useAppTheme, APP_THEME_CHOICE_KEY, APP_PALETTE_STORAGE_KEY } = load('src/presentation/contexts/AppThemeContext.tsx'), { AccountThemeSync } = load('src/presentation/components/AccountThemeSync.tsx');

let theme, view;
const Probe = () => { theme = useAppTheme(); return null; };
const wait = ms => act(() => new Promise(resolve => setTimeout(resolve, ms)));
const login = async next => { user = next; if (next && !server.has(next.id)) server.set(next.id, next.user_metadata); await act(async () => { for (const listener of listeners) listener(); }); await wait(20); };
const start = async () => { if (view) await act(async () => view.unmount()); sent = []; failNext = 0; await act(async () => { view = create(React.createElement(AppThemeProvider, null, React.createElement(AccountThemeSync), React.createElement(Probe))); }); await wait(20); };
const now = () => [theme.paletteName, theme.mode];
const meta = (palette, mode, at) => ({ [T.ACCOUNT_THEME_FIELD]: { palette, mode, at } });
const person = (id, metadata = {}) => ({ id, user_metadata: metadata });

(async () => {
  // Regra: vale a escolha mais recente; a de uma conta nunca vai para outra.
  const mine = (at, owner = 'A') => ({ palette: 'ink', mode: 'light', at, owner }), cloud = at => ({ palette: 'petroleum', mode: 'dark', at });
  const cases = [[null, null, 'none'], [null, cloud(5), 'apply'], [mine(9), null, 'save'], [mine(9), cloud(5), 'save'], [mine(5), cloud(9), 'apply'], [mine(5), cloud(5), 'apply'], [{ ...cloud(5), owner: 'A' }, cloud(5), 'none'],
    [mine(9, null), cloud(5), 'save'], [mine(9, null), null, 'save'], [mine(9, 'B'), null, 'none'], [mine(9, 'B'), cloud(5), 'apply']];
  for (const [local, account, expected] of cases) assert.equal(T.syncTheme(local, account, 'A'), expected, JSON.stringify([local, account]));
  for (const bad of [null, {}, { aldus_app_theme: null }, meta('neon', 'dark', 5), meta('ink', 'roxo', 5), meta('ink', 'dark', 0), meta('ink', 'dark', '5'), meta('ink', 'dark', NaN)]) assert.equal(T.readAccountTheme(bad), null, JSON.stringify(bad));
  assert.deepEqual(T.readAccountTheme({ ...meta('classic', 'system', 7), outro: 1 }), { palette: 'classic', mode: 'system', at: 7 });
  for (const raw of [null, '', '{', 'null', '{"palette":"ink"}', '{"palette":"ink","mode":"dark","at":-1}']) assert.equal(T.readLocalChoice(raw), null, String(raw));
  assert.deepEqual(T.readLocalChoice('{"palette":"ink","mode":"dark","at":3,"owner":7}'), { palette: 'ink', mode: 'dark', at: 3, owner: null }, 'dono estranho vira "sem conta"');

  // 1. Aparelho novo, entrar numa conta que já tem tema: ele vem da conta e não é reenviado.
  await start(); assert.deepEqual(now(), ['ink', 'light'], 'antes de entrar, o padrão'); assert.deepEqual(sent, []);
  await login(person('A', meta('petroleum', 'dark', 1000))); await wait(700);
  assert.deepEqual(now(), ['petroleum', 'dark']); assert.deepEqual(sent, [], 'o tema da conta não volta para a conta'); assert.equal(store.get(APP_PALETTE_STORAGE_KEY), 'petroleum'); assert.equal(JSON.parse(store.get(APP_THEME_CHOICE_KEY)).owner, 'A');
  // 2. Escolher com a conta aberta: vai para a conta uma vez só, com a paleta e o modo juntos, mesmo com toques seguidos.
  await act(async () => { theme.setPaletteName('classic'); }); await act(async () => { await theme.setMode('system'); }); await act(async () => { theme.setPaletteName('ink'); }); await wait(700);
  assert.equal(sent.length, 1); const pushed = sent[0][T.ACCOUNT_THEME_FIELD]; assert.deepEqual([pushed.palette, pushed.mode, Object.keys(sent[0])], ['ink', 'system', [T.ACCOUNT_THEME_FIELD]]); assert.ok(pushed.at > 1000); assert.deepEqual(Object.keys(pushed).sort(), ['at', 'mode', 'palette'], 'só o tema vai para a conta');
  // A conta devolve o mesmo tema (o Supabase avisa da mudança): nada é reenviado nem trocado.
  await login(person('A', meta('ink', 'system', pushed.at))); await wait(700); assert.equal(sent.length, 1); assert.deepEqual(now(), ['ink', 'system']);

  // 3. Fechar e abrir o app: a escolha local volta, e a conta (igual) não muda nada.
  await start(); assert.deepEqual(now(), ['ink', 'system'], 'o aparelho lembra'); await login(person('A', meta('ink', 'system', pushed.at))); await wait(700); assert.deepEqual(sent, []);
  // 4. Outro aparelho escolheu depois (a conta é mais nova): vale a conta.
  server.set('A', meta('classic', 'dark', pushed.at + 5000)); await login(person('A', meta('classic', 'dark', pushed.at + 5000))); await wait(700); assert.deepEqual(now(), ['classic', 'dark']); assert.deepEqual(sent, []);

  // 5. Sair: o aparelho mantém o tema. Outra conta sem tema não recebe o tema da primeira.
  await login(null); assert.deepEqual(now(), ['classic', 'dark']); await login(person('B')); await wait(700); assert.deepEqual(sent, [], 'o tema de A não vai para B'); assert.deepEqual(now(), ['classic', 'dark']);
  // B escolhe: agora vai para B, e a escolha fica marcada com B.
  await act(async () => { theme.setPaletteName('ink'); await theme.setMode('light'); }); assert.deepEqual([JSON.parse(store.get(APP_THEME_CHOICE_KEY)).palette, JSON.parse(store.get(APP_THEME_CHOICE_KEY)).mode], ['ink', 'light'], 'paleta e modo do mesmo toque ficam juntos'); await act(async () => { await theme.setMode('dark'); }); assert.equal(JSON.parse(store.get(APP_THEME_CHOICE_KEY)).owner, 'B'); await wait(700); sent = [];
  // Depois, A volta com o tema dela.
  await act(async () => { theme.setPaletteName('petroleum'); }); assert.equal(JSON.parse(store.get(APP_THEME_CHOICE_KEY)).owner, 'B', 'escolha só de paleta também fica com a conta'); await wait(700); assert.equal(sent.length, 1); assert.equal(sent[0][T.ACCOUNT_THEME_FIELD].palette, 'petroleum');
  await login(person('A', meta('classic', 'dark', pushed.at + 5000))); await wait(700); assert.deepEqual(now(), ['classic', 'dark']); assert.equal(sent.length, 1, 'a escolha de B não vai para A');

  // 6. Sem conta, escolher; depois entrar: a escolha mais nova vai para a conta. Se a conta for mais nova, ela vale.
  await login(null); sent = []; await act(async () => { theme.setPaletteName('ink'); }); await wait(700); assert.deepEqual(sent, [], 'sem conta, nada sai do aparelho'); assert.equal(JSON.parse(store.get(APP_THEME_CHOICE_KEY)).owner, null); await login(person('C', meta('petroleum', 'light', 10))); await wait(700);
  assert.equal(sent.length, 1); assert.equal(sent[0][T.ACCOUNT_THEME_FIELD].palette, 'ink'); assert.deepEqual(now(), ['ink', 'dark']);
  await login(null); await act(async () => { theme.setPaletteName('classic'); }); sent = []; await login(person('D', meta('petroleum', 'light', Date.now() + 60000))); await wait(700); assert.deepEqual(sent, []); assert.deepEqual(now(), ['petroleum', 'light']);

  // 7. Sem internet: a escolha fica no aparelho e sobe na próxima vez que a conta aparecer.
  await start(); await login(person('E', meta('ink', 'light', 10))); failNext = 1; await act(async () => { theme.setPaletteName('classic'); }); await wait(700);
  assert.equal(sent.length, 1); assert.deepEqual(now(), ['classic', 'light'], 'o tema continua no aparelho');
  await login(person('E', meta('ink', 'light', 10))); await wait(700); assert.equal(sent.length, 2, 'tenta de novo quando a conta reaparece, sem reabrir'); failNext = 1; await act(async () => { theme.setPaletteName('ink'); theme.setPaletteName('classic'); }); await wait(700); sent = []; await start(); await login(person('E', meta('ink', 'light', 10))); await wait(700);
  assert.equal(sent.length, 1, 'tenta de novo ao abrir'); assert.equal(sent[0][T.ACCOUNT_THEME_FIELD].palette, 'classic'); assert.deepEqual(now(), ['classic', 'light']);

  // 8. Tema da conta danificado: o aparelho não muda, e a escolha local o substitui.
  await start(); sent = []; server.set('E', meta('neon', 'dark', Date.now() + 1e9)); await login(person('E', meta('neon', 'dark', Date.now() + 1e9))); await wait(700); assert.deepEqual(now(), ['classic', 'light']); assert.equal(sent.length, 1);
  // 9. Sessão com cópia antiga da conta: outro aparelho escolheu depois. Nada é enviado por cima, e o tema mais novo vem.
  await start(); await login(person('F', meta('ink', 'light', 10))); await act(async () => { theme.setPaletteName('petroleum'); }); await wait(700); sent = [];
  // A escolha daqui (petroleum) ficou mais velha que a do outro aparelho, gravada direto no servidor.
  server.set('F', meta('classic', 'system', Date.now() + 60000)); await login(person('F', meta('ink', 'light', 10))); await wait(700);
  assert.deepEqual(sent, [], 'nada por cima da escolha mais nova'); assert.deepEqual(now(), ['classic', 'system']);
  // Sem conseguir ler a conta (sem internet), nada é enviado; na próxima atualização da conta, tenta de novo.
  server.set('F', meta('classic', 'system', 20)); readFails = 1; await act(async () => { theme.setPaletteName('petroleum'); }); await wait(700); assert.deepEqual(sent, []);
  await login(person('F', meta('ink', 'light', 10))); await wait(700); assert.equal(sent.length, 1); assert.equal(sent[0][T.ACCOUNT_THEME_FIELD].palette, 'petroleum');
  // 10. Aparelho sem nenhuma escolha, com a sessão antiga: o tema mais novo do servidor chega sozinho, sem envio.
  { const kept = store.get(APP_THEME_CHOICE_KEY); store.delete(APP_THEME_CHOICE_KEY); await start(); sent = []; server.set('G', meta('petroleum', 'dark', 50)); await login(person('G', meta('classic', 'light', 5))); await wait(700);
    assert.deepEqual(now(), ['petroleum', 'dark']); assert.deepEqual(sent, []); store.set(APP_THEME_CHOICE_KEY, kept); await start(); await login(person('F', meta('ink', 'light', 10))); await wait(700); sent = []; }
  // Vários avisos da conta enquanto um envio está a caminho: um envio só.
  sent = []; slowSave = 900; await act(async () => { theme.setPaletteName('classic'); }); await wait(650); await login(person('F', meta('ink', 'light', 10))); await wait(700); await login(person('F', meta('ink', 'light', 10))); await wait(1200); slowSave = 0; assert.equal(sent.length, 1, 'um envio só, mesmo com o servidor lento');
  await act(async () => view.unmount());
  console.log('PASS account theme: newest choice wins (device or account), account theme applied on sign-in without being sent back, choices sent once per burst with palette and mode together, never sent to another account, kept on sign-out and offline, retried on the next account update, never written over a newer choice from another device, damaged values ignored.');
})().catch(error => { console.error(error); process.exitCode = 1; });
