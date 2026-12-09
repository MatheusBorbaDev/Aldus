// A1 (plano Bitlab → Aldus, 09/12/2026): paleta de comandos. Índice curado de destinos (cada um com rota que existe), busca sem acento
// e determinística, permissões (Admin só com o servidor, Comunidade desligada some, telas só do Android), recentes por conta no aparelho,
// Ctrl/Cmd+K fora do leitor, Esc fecha e a busca de livros nunca é o primeiro resultado quando há um destino. Sem rede, sem aparelho.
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
const keydown = init => { let prevented = false; const event = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init, preventDefault() { prevented = true; } }; for (const fn of listeners.get('keydown') ?? []) fn(event); return prevented; };

const palette = { text: '#222', secondaryText: '#555', border: '#ddd', panel: '#fff', overlay: '#0008', accent: '#854', accentSoft: '#fed', surfaceSecondary: '#eee', input: '#fff', tabBar: '#fff' };
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 1280, height: 800 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'expo-router': { router: { navigate() { throw new Error('use as dependências'); }, push() {} } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/ui': { AppText: 'AppText', elevation: { floating: {} }, layout: { sidebarBreakpoint: 768, narrow: 640 }, radius: { md: 10, lg: 14 }, space: { sm: 8, md: 12, lg: 16, xl: 20, xxxl: 32, xxs: 2 }, touchTarget: 44, typography: { body: {}, bodySmall: {}, caption: {}, label: {}, title: {} } },
};
const load = require('./community-test-loader.cjs')(overrides);
const domain = load('src/domain/navigation/commandPalette.ts');
const { PaletteRecentsStore, paletteRecentsKey } = load('src/data/local/PaletteRecentsStore.ts');
const ui = load('src/presentation/components/CommandPalette.tsx');

const ALL = { admin: true, community: true, schools: true, classes: true, android: true };
const WEB_READER = { admin: false, community: true, schools: true, classes: true, android: false };
const ids = list => list.map(destination => destination.id);

(async () => {
  // 1. Cada destino aponta para uma rota que existe no app (nada de favorito que abre "módulo não encontrado").
  const routeFile = href => {
    const route = href.split('?')[0].replace(/^\//, '');
    const candidates = [`app/(tabs)/${route}.tsx`, `app/(tabs)/${route}/index.tsx`, `app/${route}.tsx`, `app/${route}/index.tsx`];
    return candidates.find(file => fs.existsSync(path.join(__dirname, '..', file)));
  };
  for (const destination of domain.PALETTE_DESTINATIONS) assert.ok(routeFile(destination.href), `rota existe: ${destination.href}`);
  assert.equal(new Set(ids(domain.PALETTE_DESTINATIONS)).size, domain.PALETTE_DESTINATIONS.length, 'ids únicos');
  assert.ok(domain.PALETTE_DESTINATIONS.length >= 12 && domain.PALETTE_DESTINATIONS.length <= 40, 'índice curado, não um catálogo');
  for (const destination of domain.PALETTE_DESTINATIONS) assert.ok(domain.PALETTE_GROUP_ORDER.includes(destination.group));
  const sections = fs.readFileSync(path.join(__dirname, '../app/preferences.tsx'), 'utf8');
  for (const destination of domain.PALETTE_DESTINATIONS.filter(d => d.href.includes('section='))) {
    const section = destination.href.split('section=')[1];
    if (section !== 'appearance') assert.ok(sections.includes(`section === '${section}'`), `seção existe: ${section}`);
  }

  // 2. Permissões: o que a pessoa não pode abrir não aparece.
  const web = domain.allowedDestinations(WEB_READER);
  assert.ok(!ids(web).includes('admin'), 'Admin some sem o servidor confirmar');
  assert.ok(!ids(web).includes('device-books') && !ids(web).includes('comfort'), 'telas só do Android somem no site');
  assert.ok(ids(domain.allowedDestinations(ALL)).includes('admin'));
  assert.ok(!ids(domain.allowedDestinations({ ...WEB_READER, community: false })).includes('community'), 'Comunidade desligada no painel some');
  assert.ok(!ids(domain.allowedDestinations({ ...WEB_READER, classes: false })).includes('classes'));

  // 3. Busca: sem acento, por sinônimo, por várias palavras; determinística; sem resultado errado.
  const first = (query, list = web, recents = []) => domain.searchDestinations(query, list, recents)[0]?.id;
  assert.equal(first('estatistica'), 'stats', 'sem acento');
  assert.equal(first('ESTATÍSTICAS'), 'stats', 'maiúsculas e acento');
  assert.equal(first('grifos'), 'annotations', 'sinônimo');
  assert.equal(first('exportar grifos'), 'annotations', 'várias palavras');
  assert.equal(first('diario'), 'diary');
  assert.equal(first('senha'), 'change-password');
  assert.equal(first('admin', domain.allowedDestinations(ALL)), 'admin');
  assert.equal(first('admin'), undefined, 'sem Admin, "admin" não abre outra tela no lugar');
  assert.deepEqual(domain.searchDestinations('caixa', web), [], 'consulta sem destino não inventa resultado');
  assert.deepEqual(ids(domain.searchDestinations('livros', web)), ids(domain.searchDestinations('livros', web)), 'mesma ordem sempre');
  assert.equal(first('', web, ['stats', 'diary']), 'stats', 'sem consulta, o recente mais novo primeiro');
  assert.deepEqual(ids(domain.searchDestinations('', web, ['stats', 'diary'])).slice(0, 3), ['stats', 'diary', 'library']);
  assert.equal(domain.searchDestinations('', web).length, web.length, 'sem consulta, todos os destinos');

  // 4. Recentes: no topo, sem repetição, só conhecidos, no máximo cinco.
  assert.deepEqual(domain.rememberRecent(['diary', 'stats'], 'stats'), ['stats', 'diary']);
  assert.deepEqual(domain.rememberRecent(['a-fake', 'diary'], 'nada'), ['diary'], 'id desconhecido não entra e limpa o lixo');
  assert.deepEqual(domain.rememberRecent(['library', 'discover', 'catalog', 'sources', 'diary'], 'stats'), ['stats', 'library', 'discover', 'catalog', 'sources']);

  // 5. Busca de livros: só com duas letras, cortada em 200.
  assert.equal(domain.catalogSearchHref(' a '), null);
  assert.deepEqual(domain.catalogSearchHref('  Dom Casmurro '), { pathname: '/catalog', params: { q: 'Dom Casmurro' } });
  assert.equal(domain.catalogSearchHref('x'.repeat(300)).params.q.length, 200);
  const rows = ui.paletteRows('diario', web, []);
  assert.equal(rows[0].kind, 'destination', 'com destino, ele vem antes da busca de livros');
  assert.equal(rows.at(-1).kind, 'catalog');
  assert.deepEqual(ui.paletteRows('caixa', web, []).map(row => row.kind), ['catalog'], 'sem destino, só a busca de livros');

  // 6. Atalho: Ctrl+K e Cmd+K; não com Shift/Alt nem outra tecla.
  assert.ok(domain.isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false }));
  assert.ok(domain.isPaletteShortcut({ key: 'K', ctrlKey: false, metaKey: true }));
  assert.ok(!domain.isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false, shiftKey: true }));
  assert.ok(!domain.isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false, altKey: true }));
  assert.ok(!domain.isPaletteShortcut({ key: 'k', ctrlKey: false, metaKey: false }));
  assert.ok(!domain.isPaletteShortcut({ key: 'f', ctrlKey: true, metaKey: false }));

  // 7. Armazenamento por conta: chave própria, lixo vira vazio, falha de gravação não quebra.
  const memory = new Map();
  const storage = { getItem: async key => memory.get(key) ?? null, setItem: async (key, value) => { memory.set(key, value); } };
  const store = new PaletteRecentsStore(storage);
  assert.deepEqual(await store.remember('conta-a', [], 'diary'), ['diary']);
  assert.deepEqual(await store.get('conta-a'), ['diary']);
  assert.deepEqual(await store.get('conta-b'), [], 'conta B não vê os recentes da A');
  assert.ok(paletteRecentsKey('conta-a').startsWith('@aldus/palette-recents.v1:'));
  memory.set(paletteRecentsKey('lixo'), '{"x":1'); assert.deepEqual(await store.get('lixo'), []);
  memory.set(paletteRecentsKey('velho'), JSON.stringify(['stats', 'apagado', 'stats', 7])); assert.deepEqual(await store.get('velho'), ['stats']);
  memory.set(paletteRecentsKey('muitos'), JSON.stringify(['library', 'discover', 'catalog', 'sources', 'diary', 'stats', 'study']));
  assert.deepEqual(await store.get('muitos'), ['library', 'discover', 'catalog', 'sources', 'diary'], 'no máximo cinco, mesmo com um arquivo maior');
  const broken = new PaletteRecentsStore({ getItem: async () => { throw new Error('quota'); }, setItem: async () => { throw new Error('quota'); } });
  assert.deepEqual(await broken.get('x'), []);
  assert.deepEqual(await broken.remember('x', ['diary'], 'stats'), ['stats', 'diary'], 'sem armazenamento, vale nesta sessão');

  // 8. A paleta montada: atalho, Esc, escolher, recentes por conta, Admin pelo servidor, leitor fora.
  const navigations = [], adminChecks = [], saved = new Map();
  let adminAnswer = false, slow = false;
  const never = new Promise(() => {});
  const dependencies = {
    recents: { get: user => slow ? never : Promise.resolve(saved.get(user) ?? []), remember: async (user, current, id) => { const next = domain.rememberRecent(current, id); saved.set(user, next); return next; } },
    checkAdmin: signal => { adminChecks.push(signal); return slow ? never : Promise.resolve(adminAnswer); },
    navigate: href => navigations.push(href),
  };
  const access = { community: true, schools: true, classes: true, android: false };
  let probe = null;
  const Probe = () => { probe = ui.useCommandPalette(); return null; };
  const tree = (props) => React.createElement(ui.CommandPaletteProvider, { access, dependencies, ...props }, React.createElement(Probe));
  let renderer;
  await act(async () => { renderer = create(tree({ enabled: true, userId: 'conta-a' })); });
  const dialog = () => renderer.root.findAll(node => node.type === ui.CommandPaletteDialog)[0] ?? null;
  const input = () => renderer.root.findByType('TextInput');
  const titles = () => dialog().props.destinations.map(destination => destination.id);
  assert.equal(dialog(), null);
  assert.ok(probe.available);

  const button = { isConnected: true, focus() { focused = this; } };
  focused = button;
  let prevented;
  await act(async () => { prevented = keydown({ key: 'k', ctrlKey: true }); });
  assert.ok(prevented, 'Ctrl+K não chega ao navegador');
  assert.ok(dialog(), 'Ctrl+K abre');
  assert.ok(!titles().includes('admin'), 'Admin não aparece sem o servidor confirmar');
  assert.equal(adminChecks.length, 1, 'o servidor é perguntado ao abrir');
  focused = null;
  await act(async () => { input().props.onKeyPress({ nativeEvent: { key: 'Escape' } }); });
  assert.equal(dialog(), null, 'Esc fecha');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  assert.equal(focused, button, 'o foco volta para onde estava');
  assert.ok(adminChecks[0].aborted, 'fechar cancela a pergunta ao servidor');

  await act(async () => { probe.open(); });
  await act(async () => { input().props.onChangeText('estatistica'); });
  await act(async () => { input().props.onSubmitEditing(); });
  assert.deepEqual(navigations.at(-1), '/stats', 'Enter abre o primeiro resultado');
  assert.equal(dialog(), null, 'escolher fecha');
  assert.deepEqual(saved.get('conta-a'), ['stats'], 'recente gravado na conta A');

  await act(async () => { keydown({ key: 'k', metaKey: true }); });
  assert.ok(dialog(), 'Cmd+K abre');
  assert.equal(renderer.root.findAllByProps({ role: 'option' })[0].props.accessibilityLabel.startsWith('Estatísticas de leitura'), true, 'recente no topo');
  await act(async () => { input().props.onKeyPress({ nativeEvent: { key: 'ArrowDown' } }); });
  assert.equal(renderer.root.findAllByProps({ role: 'option' })[1].props['aria-selected'], true, 'seta para baixo escolhe o próximo');
  await act(async () => { input().props.onKeyPress({ nativeEvent: { key: 'ArrowUp' } }); });
  await act(async () => { input().props.onKeyPress({ nativeEvent: { key: 'ArrowUp' } }); });
  const options = renderer.root.findAllByProps({ role: 'option' });
  assert.equal(options.at(-1).props['aria-selected'], true, 'seta para cima no primeiro volta ao último');
  await act(async () => { input().props.onChangeText('Dom Casmurro'); });
  await act(async () => { input().props.onSubmitEditing(); });
  assert.deepEqual(navigations.at(-1), { pathname: '/catalog', params: { q: 'Dom Casmurro' } }, 'sem destino, Enter busca o livro');

  adminAnswer = true;
  await act(async () => { probe.open(); });
  await act(async () => { await Promise.resolve(); });
  assert.ok(titles().includes('admin'), 'com o servidor confirmando, Admin aparece');
  await act(async () => { keydown({ key: 'k', ctrlKey: true }); });
  assert.equal(dialog(), null, 'Ctrl+K de novo fecha');

  // Troca de conta com a paleta aberta: fecha, e a conta B não herda o Admin nem os recentes da A.
  await act(async () => { probe.open(); });
  await act(async () => { await Promise.resolve(); });
  assert.ok(titles().includes('admin') && dialog().props.recentIds.length > 0, 'conta A: Admin e recentes');
  await act(async () => { renderer.update(tree({ enabled: true, userId: 'conta-b' })); });
  assert.equal(dialog(), null, 'trocar de conta fecha a paleta');
  await act(async () => { renderer.update(tree({ enabled: true, userId: 'conta-a' })); });
  // Troca de conta: recentes e Admin da A não passam para a B, nem enquanto o servidor e o aparelho ainda não responderam para a B.
  slow = true;
  await act(async () => { renderer.update(tree({ enabled: true, userId: 'conta-b' })); });
  await act(async () => { probe.open(); });
  await act(async () => { await Promise.resolve(); });
  assert.ok(!titles().includes('admin'), 'Admin da conta A não vale para a B');
  assert.deepEqual(dialog().props.recentIds, [], 'conta B sem os recentes da A');
  slow = false; adminAnswer = false;
  await act(async () => { input().props.onKeyPress({ nativeEvent: { key: 'Escape' } }); });

  // Leitor (enabled falso): o atalho não faz nada e a paleta aberta fecha.
  await act(async () => { probe.open(); });
  await act(async () => { renderer.update(tree({ enabled: false, userId: 'conta-b' })); });
  assert.equal(dialog(), null, 'entrar no leitor fecha a paleta');
  await act(async () => { prevented = keydown({ key: 'k', ctrlKey: true }); });
  assert.equal(dialog(), null, 'no leitor, Ctrl+K não abre');
  assert.ok(!prevented, 'no leitor, o atalho fica livre');
  assert.equal(probe.available, false);
  await act(async () => { renderer.update(tree({ enabled: true, userId: null })); });
  await act(async () => { probe.open(); });
  assert.equal(dialog(), null, 'sem conta pronta, não abre');
  await act(async () => { renderer.unmount(); });
  assert.equal((listeners.get('keydown') ?? []).length, 0, 'desmontar tira o atalho');

  // 9. Ligações: raiz monta o provider fora do leitor; barra lateral do PC usa a paleta (sem atalho próprio); Descobrir tem o botão.
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const layout = read('app/_layout.tsx');
  assert.match(layout, /<CommandPaletteProvider enabled=\{paletteEnabled\}/);
  assert.match(layout, /paletteEnabled = appReady && welcomed && !publicLanding && String\(segments\[0\]\) !== "reader"/);
  const sidebar = read('src/presentation/components/desktop/DesktopSidebar.tsx');
  assert.doesNotMatch(sidebar, /addEventListener\("keydown"/, 'um só dono do Ctrl+K');
  assert.match(sidebar, /onPress=\{commands\.open\}/);
  assert.match(read('src/presentation/screens/CatalogScreen.tsx'), /label="Ir para uma tela"[^>]*onPress=\{commands\.open\}/);

  console.log(`PASS command palette: ${domain.PALETTE_DESTINATIONS.length} destinos curados com rota existente; busca sem acento, por sinônimo e determinística; Admin só com o servidor; Comunidade desligada e telas do Android somem no site; recentes por conta (A não vaza para B); Ctrl/Cmd+K abre e fecha, Esc devolve o foco, setas e Enter; busca de livros depois dos destinos; nada no leitor.`);
})().catch(error => { console.error(error); process.exit(1); });
