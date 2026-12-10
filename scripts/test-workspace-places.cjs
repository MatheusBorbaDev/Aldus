// A4 (plano Bitlab → Aldus, 10/12/2026): retomada no PC. Quais rotas viram lugar (nunca o leitor, rota com id, Admin ou tela só do
// Android), "Últimos lugares" sem as abas e sem os fixados, até cinco fixados por conta, gravação só depois de ler o que estava salvo,
// a conta B nunca vê os lugares da A, a barra lateral com links de teclado e o botão de fixar. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
global.window = { addEventListener() {}, removeEventListener() {} };
global.document = { activeElement: null };

const palette = { text: '#222', secondaryText: '#555', border: '#ddd', panel: '#fff', overlay: '#0008', accent: '#854', accentSoft: '#fed', surfaceSecondary: '#eee', input: '#fff', tabBar: '#fff' };
let commands = null;
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 1280, height: 800 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'expo-router': { router: { navigate() { throw new Error('use as dependências'); }, push() {} } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/ui': { AppText: 'AppText', elevation: { floating: {} }, layout: { sidebarBreakpoint: 768, narrow: 640 }, radius: { md: 10, lg: 14 }, space: { xxs: 2, sm: 8, md: 12, lg: 16, xl: 20, xxxl: 32 }, touchTarget: 44, typography: { body: {}, bodySmall: {}, caption: {}, label: {}, title: {} } },
  '@/src/presentation/components/LibrarySyncControls': { useLibrarySync: () => ({ status: { running: false, pendingFiles: 0, error: null }, engine: { status: { pending: 0, lastSync: null, error: null } } }) },
  '@/src/presentation/i18n/ptBR': { numberLabel: n => String(n) },
};
const load = require('./community-test-loader.cjs')(overrides);
const places = load('src/domain/navigation/workspacePlaces.ts');
const { PALETTE_DESTINATIONS, rememberRecent } = load('src/domain/navigation/commandPalette.ts');
const { PinnedPlacesStore, pinnedPlacesKey } = load('src/data/local/PinnedPlacesStore.ts');
const ui = load('src/presentation/components/CommandPalette.tsx');
const sidebarLoad = require('./community-test-loader.cjs')({ ...overrides, '@/src/presentation/components/CommandPalette': { useCommandPalette: () => commands } });
const { DesktopSidebar } = sidebarLoad('src/presentation/components/desktop/DesktopSidebar.tsx');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

(async () => {
  assert.equal(places.WORKSPACE_PLACES_ENABLED, true, 'há um interruptor para desligar');

  // 1. Quais rotas viram lugar.
  assert.equal(places.placeForRoute(['diary']), 'diary');
  assert.equal(places.placeForRoute(['(tabs)', 'library']), 'library');
  assert.equal(places.placeForRoute(['(tabs)', 'search']), 'discover');
  assert.equal(places.placeForRoute(['study', 'today']), 'study-today');
  assert.equal(places.placeForRoute(['annotations']), 'annotations');
  assert.equal(places.placeForRoute(['reader', '[bookId]']), null, 'o leitor nunca é lugar');
  assert.equal(places.placeForRoute(['reader']), null);
  assert.equal(places.placeForRoute(['study', '[deckId]']), null, 'rota com id não é lugar');
  assert.equal(places.placeForRoute(['admin']), null, 'Admin depende do servidor: não entra');
  assert.equal(places.placeForRoute(['import', 'device']), null, 'tela só do Android não entra');
  assert.equal(places.placeForRoute(['community']), null, 'Comunidade pode estar desligada: não entra');
  assert.equal(places.placeForRoute(['preferences']), null, 'seção por parâmetro não é lugar');
  assert.equal(places.placeForRoute([]), null);
  assert.equal(places.placeForRoute(['nao-existe']), null);
  for (const destination of PALETTE_DESTINATIONS) {
    assert.ok(!destination.href.startsWith('/reader') && !destination.href.includes('['), `nenhum destino é o leitor ou rota com id: ${destination.id}`);
    if (places.isWorkspacePlace(destination.id)) assert.ok(!destination.requires && !destination.href.includes('?'), `lugar seguro: ${destination.id}`);
  }

  // 2. Últimos lugares e fixados.
  assert.deepEqual(places.recentPlaces(['library', 'diary', 'stats', 'admin', 'sumiu', 'annotations'], ['stats']).map(d => d.id), ['diary', 'annotations'], 'sem abas, sem fixados, sem Admin, sem id perdido');
  assert.equal(places.recentPlaces(['diary', 'stats', 'annotations', 'sources', 'vestibular', 'battle', 'plan'], []).length, 5);
  let pins = [];
  for (const id of ['diary', 'stats', 'annotations', 'sources', 'vestibular']) pins = places.togglePinnedPlace(pins, id);
  assert.equal(pins.length, 5);
  assert.deepEqual(places.togglePinnedPlace(pins, 'plan'), pins, 'até cinco fixados');
  assert.deepEqual(places.togglePinnedPlace(pins, 'stats'), ['diary', 'annotations', 'sources', 'vestibular'], 'desafixar');
  assert.deepEqual(places.togglePinnedPlace([], 'admin'), [], 'Admin não se fixa');
  assert.deepEqual(places.cleanPins(['diary', 'diary', 7, 'admin', 'sumiu', 'stats']), ['diary', 'stats']);
  assert.deepEqual(places.cleanPins('lixo'), []);
  assert.deepEqual(places.cleanPins(['diary', 'stats', 'annotations', 'sources', 'vestibular', 'plan']).length, 5);
  assert.deepEqual(places.pinnedPlaces(['sumiu', 'diary']).map(d => d.id), ['diary']);

  // 3. O armazenamento dos fixados: por conta, no aparelho, sobrevive a lixo e a falha de gravação.
  const memory = new Map();
  const store = new PinnedPlacesStore({ getItem: async key => memory.get(key) ?? null, setItem: async (key, value) => { memory.set(key, value); } });
  assert.equal(pinnedPlacesKey('a/b'), '@aldus/pinned-places.v1:a%2Fb');
  assert.deepEqual(await store.toggle('conta-a', [], 'diary'), ['diary']);
  assert.deepEqual(await store.get('conta-a'), ['diary']);
  assert.deepEqual(await store.get('conta-b'), [], 'a conta B não vê os fixados da A');
  memory.set(pinnedPlacesKey('conta-d'), JSON.stringify(['diary', 'admin', 7, 'diary', 'sumiu']));
  assert.deepEqual(await store.get('conta-d'), ['diary'], 'o salvo é limpo ao ler: sem Admin, repetido ou id perdido');
  memory.set(pinnedPlacesKey('conta-c'), '{quebrado');
  assert.deepEqual(await store.get('conta-c'), []);
  const broken = new PinnedPlacesStore({ getItem: async () => { throw new Error('x'); }, setItem: async () => { throw new Error('x'); } });
  assert.deepEqual(await broken.get('x'), []);
  assert.deepEqual(await broken.toggle('x', ['diary'], 'stats'), ['diary', 'stats'], 'sem armazenamento, vale nesta sessão');

  // 4. O provider: visita entra nos recentes só depois de ler os salvos; conta B separada; leitor fora; fixar.
  const savedRecents = new Map([['conta-a', ['stats']]]), savedPins = new Map();
  const pendingReads = [];
  let holdReads = false;
  const navigations = [];
  const dependencies = {
    recents: {
      get: user => holdReads ? new Promise(resolve => pendingReads.push(() => resolve(savedRecents.get(user) ?? []))) : Promise.resolve(savedRecents.get(user) ?? []),
      remember: async (user, current, id) => { const next = rememberRecent(current, id); savedRecents.set(user, next); return next; },
    },
    pins: { get: user => holdReads ? new Promise(resolve => pendingReads.push(() => resolve(savedPins.get(user) ?? []))) : Promise.resolve(savedPins.get(user) ?? []), toggle: async (user, current, id) => { const next = places.togglePinnedPlace(current, id); savedPins.set(user, next); return next; } },
    checkAdmin: () => Promise.resolve(false),
    navigate: href => navigations.push(href),
  };
  let probe = null;
  const Probe = () => { probe = ui.useCommandPalette(); return null; };
  const access = { community: true, schools: true, classes: true, android: false };
  const tree = props => React.createElement(ui.CommandPaletteProvider, { access, dependencies, enabled: true, userId: 'conta-a', ...props }, React.createElement(Probe));
  let renderer;
  holdReads = true;
  await act(async () => { renderer = create(tree({ place: 'diary' })); });
  assert.deepEqual(savedRecents.get('conta-a'), ['stats'], 'antes de ler os recentes salvos, nada é gravado por cima');
  await act(async () => { pendingReads.splice(0).forEach(release => release()); });
  holdReads = false;
  assert.deepEqual(savedRecents.get('conta-a'), ['diary', 'stats'], 'lidos os salvos, a visita entra na frente');
  assert.deepEqual(probe.recentIds, ['diary', 'stats']);
  assert.equal(probe.currentPlace, 'diary');
  await act(async () => { renderer.update(tree({ place: 'annotations' })); });
  assert.deepEqual(probe.recentIds, ['annotations', 'diary', 'stats']);
  await act(async () => { renderer.update(tree({ place: null })); });
  assert.deepEqual(probe.recentIds, ['annotations', 'diary', 'stats'], 'rota que não é lugar (leitor) não grava');
  assert.equal(probe.currentPlace, null);
  await act(async () => { renderer.update(tree({ place: 'stats', enabled: false })); });
  assert.deepEqual(savedRecents.get('conta-a'), ['annotations', 'diary', 'stats'], 'desligado (leitor, abertura), não grava');
  assert.equal(probe.currentPlace, null);
  await act(async () => { renderer.update(tree({ place: 'stats' })); });
  assert.deepEqual(probe.recentIds, ['stats', 'annotations', 'diary']);
  await act(async () => probe.togglePin('diary'));
  assert.deepEqual([probe.pinnedIds, savedPins.get('conta-a')], [['diary'], ['diary']], 'fixar grava na conta');
  await act(async () => probe.go('/diary'));
  assert.deepEqual(navigations, ['/diary']);

  // Conta B: nada da A aparece, nem enquanto os dados da B ainda não chegaram.
  holdReads = true;
  await act(async () => { renderer.update(tree({ userId: 'conta-b', place: 'sources' })); });
  assert.deepEqual([probe.recentIds, probe.pinnedIds], [[], []], 'a conta B não vê os lugares da A');
  await act(async () => probe.togglePin('stats'));
  assert.equal(savedPins.get('conta-b'), undefined, 'antes de ler os fixados da B, fixar não grava');
  await act(async () => { pendingReads.splice(0).forEach(release => release()); });
  holdReads = false;
  assert.deepEqual(savedRecents.get('conta-b'), ['sources']);
  assert.deepEqual(savedRecents.get('conta-a'), ['stats', 'annotations', 'diary'], 'os da A ficam intactos');
  await act(async () => { renderer.update(tree({ userId: 'conta-a', place: 'stats' })); });
  assert.deepEqual([probe.recentIds, probe.pinnedIds], [['stats', 'annotations', 'diary'], ['diary']], 'de volta à A, tudo dela volta (sobrevive a recarregar: vem do armazenamento)');
  await act(async () => renderer.unmount());

  // 5. A barra lateral do PC: Fixados e Últimos lugares, links de teclado, fixar/desafixar, atual marcado.
  const toggled = [], went = [];
  commands = { available: true, open() {}, recentIds: ['library', 'stats', 'annotations', 'diary'], pinnedIds: ['diary'], currentPlace: 'stats', togglePin: id => toggled.push(id), go: href => went.push(href) };
  const sidebarProps = { state: { index: 0, routes: [{ key: 'l', name: 'library' }] }, descriptors: { l: { options: { title: 'Biblioteca' } } }, navigation: { emit: () => ({ defaultPrevented: false }), navigate() {} } };
  let sidebar;
  await act(async () => { sidebar = create(React.createElement(DesktopSidebar, sidebarProps)); });
  const group = label => sidebar.root.findAll(node => node.type === 'View' && node.props['aria-label'] === label)[0] ?? null;
  const links = label => group(label).findAll(node => node.type === 'Pressable' && node.props.accessibilityRole === 'link').map(node => node.props.accessibilityLabel);
  assert.deepEqual(links('Fixados'), ['Diário de leitura']);
  assert.deepEqual(links('Últimos lugares'), ['Estatísticas de leitura', 'Todas as anotações'], 'sem a aba Biblioteca e sem o fixado');
  const link = title => sidebar.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityRole === 'link' && node.props.accessibilityLabel === title)[0];
  assert.equal(link('Estatísticas de leitura').props['aria-current'], 'page', 'a tela aberta fica marcada');
  assert.equal(link('Todas as anotações').props['aria-current'], undefined);
  await act(async () => link('Todas as anotações').props.onPress());
  assert.deepEqual(went, ['/annotations']);
  const button = label => sidebar.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === label)[0];
  await act(async () => button('Desafixar Diário de leitura').props.onPress());
  await act(async () => button('Fixar Estatísticas de leitura na barra lateral').props.onPress());
  assert.deepEqual(toggled, ['diary', 'stats']);
  // Cinco fixados: fixar outro fica desligado e diz por quê.
  commands = { ...commands, pinnedIds: ['diary', 'sources', 'vestibular', 'battle', 'plan'] };
  await act(async () => sidebar.update(React.createElement(DesktopSidebar, sidebarProps)));
  const full = button('Fixar Estatísticas de leitura: já há 5 telas fixadas');
  assert.ok(full && full.props.disabled === true);
  // Sem lugares, nada aparece; sem a paleta (leitor, abertura), também não.
  commands = { ...commands, recentIds: [], pinnedIds: [] };
  await act(async () => sidebar.update(React.createElement(DesktopSidebar, sidebarProps)));
  assert.equal(group('Últimos lugares'), null);
  assert.equal(group('Fixados'), null);
  commands = { ...commands, available: false, recentIds: ['stats'], pinnedIds: ['diary'] };
  await act(async () => sidebar.update(React.createElement(DesktopSidebar, sidebarProps)));
  assert.equal(group('Fixados'), null);
  assert.equal(group('Últimos lugares'), null);

  // 6. Ligações: a raiz passa o lugar da rota e o armazenamento dos fixados.
  const layout = read('app/_layout.tsx');
  assert.match(layout, /paletteRecentsStore, pinnedPlacesStore\)/);
  assert.match(layout, /place=\{placeForRoute\(segments\.map\(String\)\)\}/);

  console.log('PASS workspace places: só telas seguras (nunca o leitor, rota com id, Admin ou só Android); visita grava só depois de ler os salvos; conta B separada e A intacta; até cinco fixados; barra lateral do PC com Fixados e Últimos lugares, tela atual marcada e fixar por teclado.');
})().catch(error => { console.error(error); process.exit(1); });
