// "Nova versão disponível" no site (plano Bitlab, Onda 3, C2): avisa só com prova (duas versões conhecidas e diferentes), nunca recarrega
// sozinho, não aparece nem confere no leitor, respeita "Depois" só para aquela versão. Navegador falso, relógio falso, sem rede.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, MIN = 60 * 1000;
const script = id => `/_expo/static/js/web/entry-${id}.js`, html = id => `<script src="${script(id)}" defer></script>`;
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { StyleSheet: { create: s => s }, View: props => h('View', props, props.children) },
  '@/src/ui': { AppText: props => h('Text', props, props.children), Button: props => h('Button', props), space: { sm: 4, lg: 12 } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: {} }) },
});

(async () => {
  const update = load('src/core/utils/appUpdate.ts');
  let respond; const urls = [];
  global.fetch = async url => { urls.push(url); return respond(url); };
  const listeners = new Set();
  const page = id => { global.document = { visibilityState: 'visible', querySelector: () => id ? { getAttribute: () => script(id) } : null,
    addEventListener: (_, run) => listeners.add(run), removeEventListener: (_, run) => listeners.delete(run) }; };
  const site = (id, info) => url => url === '/app' ? { ok: true, text: async () => html(id) } : { ok: true, json: async () => info };
  const commit = 'ABCDEF0123456789abcdef0123456789abcdef01';

  page('velha'); respond = site('nova', { commit });
  assert.deepEqual({ ...await update.checkForUpdate() }, { state: 'available', entry: script('nova') });
  assert.equal(await update.pageRevision(), null, 'o commit publicado não é o desta página');
  respond = site('velha', { commit }); assert.equal((await update.checkForUpdate()).state, 'current'); assert.equal(await update.pageRevision(), 'abcdef0');
  respond = site('velha', { commit, dirty: true }); assert.equal(await update.pageRevision(), 'abcdef0+');
  respond = site('velha', { commit: 'lixo' }); assert.equal(await update.pageRevision(), null);
  for (const broken of [() => { throw new TypeError('Failed to fetch'); }, () => ({ ok: false }), () => ({ ok: true, text: async () => 'portal do hotel' })]) {
    respond = broken; assert.equal((await update.checkForUpdate()).state, 'unknown'); assert.equal(await update.pageRevision(), null);
  }
  page(null); urls.length = 0; assert.equal((await update.checkForUpdate()).state, 'unknown'); assert.equal(urls.length, 0, 'no Android nem consulta');

  const { AppUpdateBanner, UPDATE_CHECK_EVERY } = load('src/presentation/components/AppUpdateBanner.tsx');
  page('velha');
  let clock = 0, reloads = 0, checks = 0, result = { state: 'available', entry: 'v2' }, tick; const cleared = [];
  const realSet = global.setInterval, realClear = global.clearInterval;
  global.setInterval = (run, every) => { assert.equal(every, UPDATE_CHECK_EVERY); tick = run; return 7; }; global.clearInterval = id => cleared.push(id);
  const check = async () => { checks++; return result; }, now = () => clock, reload = () => { reloads++; };
  const ui = paused => h(AppUpdateBanner, { paused, check, reload, now });
  const back = () => act(async () => { for (const run of [...listeners]) run(); });
  const button = label => tree.root.findAll(n => n.type === 'Button' && n.props.label === label)[0];
  let tree; await act(async () => { tree = create(ui(false)); });
  assert.equal(checks, 0, 'a página acabou de abrir'); assert.equal(tree.toJSON(), null);
  clock = 4 * MIN; await back(); assert.equal(checks, 0, 'menos de 5 minutos');
  clock = 6 * MIN; document.visibilityState = 'hidden'; await back(); assert.equal(checks, 0, 'aba escondida não consulta');
  document.visibilityState = 'visible'; await back(); assert.equal(checks, 1); assert.ok(button('Recarregar')); assert.equal(reloads, 0, 'nunca recarrega sozinho');
  // Leitor: some, não confere; ao sair, volta.
  await act(async () => tree.update(ui(true))); assert.equal(tree.toJSON(), null); assert.equal(listeners.size, 0); assert.deepEqual(cleared, [7]);
  clock = 60 * MIN; await back(); assert.equal(checks, 1, 'nenhuma consulta no leitor');
  await act(async () => tree.update(ui(false))); assert.equal(checks, 2, 'confere ao sair do leitor'); assert.ok(button('Recarregar'));
  // "Depois" vale para esta versão; sem resposta não muda nada; a seguinte avisa.
  await act(async () => button('Depois').props.onPress()); assert.equal(tree.toJSON(), null);
  clock = 91 * MIN; await act(async () => tick()); assert.equal(checks, 3); assert.equal(tree.toJSON(), null, 'a mesma versão não insiste');
  result = { state: 'unknown', entry: null }; clock = 121 * MIN; await act(async () => tick()); assert.equal(tree.toJSON(), null);
  result = { state: 'available', entry: 'v3' }; clock = 151 * MIN; await act(async () => tick()); assert.ok(button('Recarregar'));
  result = { state: 'unknown', entry: null }; clock = 181 * MIN; await act(async () => tick()); assert.ok(button('Recarregar'), 'sem internet, o aviso provado fica');
  await act(async () => button('Recarregar').props.onPress()); assert.equal(reloads, 1);
  await act(async () => tree.unmount()); assert.equal(listeners.size, 0);
  global.setInterval = realSet; global.clearInterval = realClear;
  console.log('PASS update banner: versão nova só com prova; confere ao voltar à aba e a cada 30 min (nunca em menos de 5); nunca recarrega sozinho; nada no leitor; "Depois" vale só para aquela versão; commit do site só quando a página é a publicada.');
})().catch(error => { console.error(error); process.exit(1); });
