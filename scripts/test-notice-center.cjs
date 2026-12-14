// A3 (plano Bitlab → Aldus, 10/12/2026): central de avisos. Sincronização (erro, escolhas pendentes, franquia), importação (concluída
// ou falha), revisões do dia e avisos do painel num lugar, por conta e no aparelho; a mesma chave nunca duplica; lido/não lido; cada
// link leva ao lugar que resolve; o sino no topo das abas e na barra do PC. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const palette = { text: '#222', secondaryText: '#555', border: '#ddd', surface: '#fff', surfaceSecondary: '#eee', accent: '#854', accentSoft: '#fed', onAccent: '#fff', tabBar: '#fff', input: '#fff', background: '#fff' };
const sync = { status: { running: false, pendingFiles: 0, error: null }, engine: { status: { pending: 0, conflicts: 0, lastSync: null, error: null }, quota: null } };
let panel = [];
const pushed = [];
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 390, height: 800 }) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'expo-router': { router: { push: href => pushed.push(href), canGoBack: () => false, back() {}, replace() {} } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/components/LibrarySyncControls': { useLibrarySync: () => sync },
  '@/src/presentation/contexts/PublicSettingsContext': { usePublicSettings: () => ({ notices: panel }) },
  '@/src/presentation/i18n/ptBR': { numberLabel: n => String(n) },
};
const load = require('./community-test-loader.cjs')(overrides);
const domain = load('src/domain/notices/notices.ts');
const { NoticeStore, noticesKey } = load('src/data/local/NoticeStore.ts');
const contextModule = load('src/presentation/contexts/NoticeCenterContext.ts');
const { NoticeCenterProvider } = load('src/presentation/components/NoticeCenter.tsx');
const { PALETTE_DESTINATIONS } = load('src/domain/navigation/commandPalette.ts');
const uiLoad = require('./community-test-loader.cjs')({
  ...overrides,
  '@/src/presentation/contexts/NoticeCenterContext': contextModule,
  '@/src/ui': { AppText: 'AppText', Button: 'Button', EmptyState: 'EmptyState', Screen: ({ header, children }) => React.createElement('Screen', null, header, children), ScreenHeader: 'ScreenHeader', radius: { lg: 14 }, space: { xs: 4, sm: 8, md: 12, lg: 16 } },
});
const { NoticesScreen } = uiLoad('src/presentation/screens/NoticesScreen.tsx');
const headerLoad = require('./community-test-loader.cjs')({
  ...overrides,
  './Button': { IconButton: 'IconButton' }, './Text': { AppText: 'AppText' },
  './tokens': { layout: { content: 1120, narrow: 640, gutter: () => 16 }, space: { xs: 4, sm: 8, md: 12, lg: 16, xxs: 2, xxl: 24 }, touchTarget: 44, typography: { display: { fontSize: 32 }, title: { fontSize: 26 } } },
  '@/src/presentation/contexts/NoticeCenterContext': contextModule,
});
const { ScreenHeader, unreadBadge } = headerLoad('src/ui/Screen.tsx');
const sidebarLoad = require('./community-test-loader.cjs')({
  ...overrides,
  '@/src/presentation/components/CommandPalette': { useCommandPalette: () => ({ available: false, recentIds: [], pinnedIds: [], currentPlace: null, togglePin() {}, go() {}, open() {} }) },
  '@/src/presentation/contexts/NoticeCenterContext': contextModule,
  '@/src/ui': { radius: { md: 10 }, space: { xxs: 2, sm: 8, md: 12, lg: 16, xl: 20 }, typography: { title: {}, label: {}, bodySmall: {}, caption: {} } },
});
const { DesktopSidebar } = sidebarLoad('src/presentation/components/desktop/DesktopSidebar.tsx');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const keys = list => list.map(notice => notice.key);
const kinds = list => list.map(notice => notice.kind);

(async () => {
  // 1. Os avisos do estado atual: cada um com o link que resolve.
  const base = { sync: { error: null, conflicts: 0, overLimit: false }, reviewsDue: null, panel: [], day: '2026-12-10' };
  assert.deepEqual(domain.currentNotices(base), [], 'tudo em dia: nenhum aviso');
  const all = domain.currentNotices({
    sync: { error: 'Sem conexão com o servidor.', conflicts: 2, overLimit: true }, reviewsDue: 7, day: '2026-12-10',
    panel: [{ kind: 'maintenance', text: 'Manutenção às 22h.' }, { kind: 'update', text: 'Atualize o app.' }, { kind: 'policy', text: 'Nova política.' }],
  });
  assert.deepEqual(kinds(all), ['sync-error', 'sync-choices', 'sync-quota', 'panel-maintenance', 'panel-update', 'panel-policy', 'reviews-due']);
  const byKind = Object.fromEntries(all.map(notice => [notice.kind, notice]));
  assert.deepEqual([byKind['sync-error'].href, byKind['sync-choices'].href, byKind['sync-quota'].href, byKind['reviews-due'].href, byKind['panel-policy'].href, byKind['panel-maintenance'].href],
    ['/preferences?section=sync', '/preferences?section=sync', '/plan', '/study/today', '/legal/privacy', null]);
  assert.equal(byKind['sync-choices'].detail, '2 itens mudaram em dois aparelhos. Escolha qual versão fica.');
  assert.equal(domain.currentNotices({ ...base, sync: { error: null, conflicts: 1, overLimit: false } })[0].detail, '1 item mudou em dois aparelhos. Escolha qual versão fica.');
  assert.equal(byKind['reviews-due'].detail, '7 flashcards vencem hoje.');
  assert.equal(domain.currentNotices({ ...base, reviewsDue: 1 })[0].detail, '1 flashcard vence hoje.');
  assert.deepEqual(domain.currentNotices({ ...base, reviewsDue: 0 }), [], 'fila zerada: o aviso some');
  assert.deepEqual(domain.currentNotices({ ...base, reviewsDue: null }), [], 'sem saber, nada é inventado');
  assert.notEqual(domain.currentNotices({ ...base, reviewsDue: 3 })[0].key, domain.currentNotices({ ...base, reviewsDue: 3, day: '2026-12-11' })[0].key, 'dia novo é aviso novo');
  assert.equal(domain.currentNotices({ ...base, reviewsDue: 3 })[0].key, domain.currentNotices({ ...base, reviewsDue: 5 })[0].key, 'no mesmo dia, mudar a contagem não cria outro aviso');
  assert.deepEqual(domain.currentNotices({ ...base, panel: [{ kind: 'update', text: '   ' }] }), [], 'aviso vazio do painel não entra');
  // Os links levam a rotas que existem.
  for (const notice of all) if (notice.href) {
    const route = notice.href.split('?')[0].replace(/^\//, '');
    assert.ok([`app/${route}.tsx`, `app/${route}/index.tsx`, `app/(tabs)/${route}.tsx`].some(file => fs.existsSync(path.join(__dirname, '..', file))), `rota existe: ${notice.href}`);
  }
  assert.match(read('app/preferences.tsx'), /section === 'sync'/);

  // 2. Eventos de importação: deduplicados, no máximo 20, o texto curto e sem nada além do título e do motivo.
  const done = domain.importDoneNotice('op-1', 'livro/1', 'Dom Casmurro', 1000);
  assert.deepEqual([done.kind, done.title, done.detail, done.href, done.linkLabel], ['import-done', 'Livro importado', 'Dom Casmurro', '/reader/livro%2F1', 'Abrir o livro']);
  const failed = domain.importFailedNotice('op-2', 'x.mobi', 'Arquivo protegido por DRM.', 2000);
  assert.deepEqual([failed.kind, failed.detail, failed.href], ['import-failed', 'x.mobi: Arquivo protegido por DRM.', '/library']);
  assert.equal(domain.importDoneNotice('op', 'b', '   ', 1).detail, 'Livro sem título');
  assert.ok(domain.importFailedNotice('op', 'a'.repeat(400), 'motivo', 1).detail.length <= 240, 'texto cortado');
  let events = domain.addEvent([], done);
  events = domain.addEvent(events, failed);
  events = domain.addEvent(events, { ...failed, at: 3000 });
  assert.deepEqual([keys(events), events[0].at], [['import:op-2', 'import:op-1'], 3000], 'a mesma chave substitui, nunca duplica');
  for (let index = 0; index < 30; index++) events = domain.addEvent(events, domain.importDoneNotice('many-' + index, 'b', 't', index));
  assert.equal(events.length, 20, 'no máximo 20 eventos');
  const list = domain.noticeList(domain.currentNotices({ ...base, reviewsDue: 2 }), [done, failed]);
  assert.deepEqual(keys(list), ['reviews-due:2026-12-10', 'import:op-2', 'import:op-1'], 'estado atual primeiro, depois do evento mais novo ao mais antigo');
  assert.equal(domain.unreadCount(list, ['import:op-1']), 2);
  assert.deepEqual(domain.markRead(['a', 'b'], ['b', 'c']), ['b', 'c', 'a']);
  assert.equal(domain.markRead(Array.from({ length: 250 }, (_, i) => 'k' + i), ['novo']).length, 200);
  // Tempo relativo.
  const now = new Date(2026, 11, 10, 12, 0).getTime();
  assert.deepEqual([null, now - 20000, now - 5 * 60000, now - 3 * 3600000, now - 25 * 3600000, now - 4 * 86400000].map(at => domain.relativeTime(at, now)), ['agora', 'agora', 'há 5 min', 'há 3 h', 'ontem', 'há 4 dias']);
  assert.equal(domain.relativeTime(new Date(2026, 10, 2).getTime(), now), '02/11');
  // O guardado é limpo: só eventos de importação válidos, sem repetidos.
  const cleaned = domain.cleanStoredNotices({ events: [done, done, { ...all[0], at: 1 }, { key: 'x' }, 'lixo', failed], read: ['a', 'a', 3] });
  assert.deepEqual([keys(cleaned.events), cleaned.read], [['import:op-1', 'import:op-2'], ['a']]);
  assert.deepEqual(domain.cleanStoredNotices('lixo'), { events: [], read: [] });

  // 3. O armazenamento: por conta, no aparelho, sobrevive a lixo e a falha.
  const memory = new Map();
  const store = new NoticeStore({ getItem: async key => memory.get(key) ?? null, setItem: async (key, value) => { memory.set(key, value); } });
  assert.equal(noticesKey('a/b'), '@aldus/notices.v1:a%2Fb');
  await store.save('conta-a', { events: [done], read: ['x'] });
  assert.deepEqual(await store.get('conta-a'), { events: [done], read: ['x'] });
  assert.deepEqual(await store.get('conta-b'), { events: [], read: [] });
  memory.set(noticesKey('conta-d'), JSON.stringify({ events: [done, done, { key: 'x' }], read: ['a', 3] }));
  assert.deepEqual(await store.get('conta-d'), { events: [done], read: ['a'] }, 'o guardado é limpo ao ler');
  memory.set(noticesKey('conta-c'), '{quebrado');
  assert.deepEqual(await store.get('conta-c'), { events: [], read: [] });
  const broken = new NoticeStore({ getItem: async () => { throw new Error('x'); }, setItem: async () => { throw new Error('x'); } });
  assert.deepEqual(await broken.get('x'), { events: [], read: [] });
  await broken.save('x', { events: [], read: [] });

  // 4. O provider montado.
  const saved = new Map([['conta-a', { events: [done], read: [] }]]);
  const held = [];
  let hold = false, due = 3;
  const dependencies = {
    store: { get: user => hold ? new Promise(resolve => held.push(() => resolve(saved.get(user) ?? { events: [], read: [] }))) : Promise.resolve(saved.get(user) ?? { events: [], read: [] }), save: async (user, value) => { saved.set(user, value); } },
    reviewsDue: async () => due,
    now: () => now,
  };
  let probe = null;
  const Probe = () => { probe = React.useContext(contextModule.NoticeCenterContext); return null; };
  const tree = props => React.createElement(NoticeCenterProvider, { enabled: true, userId: 'conta-a', routeKey: 'library', dependencies, ...props }, React.createElement(Probe));
  let renderer;
  hold = true;
  await act(async () => { renderer = create(tree({})); });
  assert.equal(probe.available, false, 'antes de ler o guardado, a central não aparece');
  domain.noticeEvents.record(failed);
  assert.deepEqual(saved.get('conta-a').events.map(n => n.key), ['import:op-1'], 'evento antes da leitura não grava por cima');
  await act(async () => { held.splice(0).forEach(release => release()); });
  hold = false;
  assert.deepEqual(keys(saved.get('conta-a').events), ['import:op-2', 'import:op-1'], 'o evento que chegou antes entra depois da leitura');
  assert.ok(probe.available);
  assert.deepEqual(keys(probe.notices), ['reviews-due:2026-12-10', 'import:op-2', 'import:op-1']);
  assert.equal(probe.unread, 3);
  // Sincronização e painel mudam e a central acompanha.
  sync.engine.status.conflicts = 1; panel = [{ kind: 'maintenance', text: 'Manutenção às 22h.' }];
  await act(async () => { renderer.update(tree({ routeKey: 'search' })); });
  assert.deepEqual(kinds(probe.notices).slice(0, 3), ['sync-choices', 'panel-maintenance', 'reviews-due']);
  sync.engine.status.conflicts = 0; panel = [];
  // Revisões recontadas ao trocar de tela.
  due = 0;
  await act(async () => { renderer.update(tree({ routeKey: 'study' })); });
  assert.ok(!kinds(probe.notices).includes('reviews-due'), 'fila zerada: o aviso some');
  await act(async () => probe.markRead(['import:op-2']));
  assert.deepEqual([probe.unread, saved.get('conta-a').read], [1, ['import:op-2']], 'lido é guardado na conta');
  await act(async () => domain.noticeEvents.record(failed));
  assert.equal(probe.notices.filter(n => n.key === 'import:op-2').length, 1, 'a mesma importação não duplica');
  // Desligado (leitor, abertura): sem sino, sem contador; os eventos continuam sendo guardados.
  await act(async () => { renderer.update(tree({ enabled: false })); });
  assert.deepEqual([probe.available, probe.unread, probe.notices.length], [false, 0, 0]);
  await act(async () => domain.noticeEvents.record(domain.importDoneNotice('op-3', 'b3', 'Livro três', now)));
  assert.equal(saved.get('conta-a').events[0].key, 'import:op-3');
  // Conta B: nada da A, nem antes de ler a da B; eventos da B vão para a B.
  hold = true;
  await act(async () => { renderer.update(tree({ userId: 'conta-b' })); });
  assert.deepEqual([probe.available, probe.notices.length], [false, 0], 'a conta B não vê os avisos da A');
  await act(async () => probe.markRead(['import:op-1']));
  await act(async () => { held.splice(0).forEach(release => release()); });
  hold = false;
  assert.deepEqual(saved.get('conta-b'), undefined, 'marcar lido antes de ler não grava');
  await act(async () => domain.noticeEvents.record(domain.importDoneNotice('op-b', 'bb', 'Da B', now)));
  assert.deepEqual(keys(saved.get('conta-b').events), ['import:op-b']);
  assert.ok(!keys(saved.get('conta-a').events).includes('import:op-b'), 'a A fica intacta');
  await act(async () => renderer.unmount());
  domain.noticeEvents.record(done);

  // 5. A tela: abrir marca como lido e mostra o que era novo; o link leva ao lugar.
  const marked = [];
  let refreshed = 0;
  const shownFailed = { ...failed, at: now - 25 * 3600000 }, shownDone = { ...done, at: now - 5 * 60000 };
  let centerState = { available: true, unread: 2, notices: [shownFailed, shownDone], read: ['import:op-1'], refresh: () => { refreshed++; }, markRead: k => { marked.push(...k); centerState = { ...centerState, read: [...centerState.read, ...k], unread: 0 }; } };
  const screenTree = () => React.createElement(contextModule.NoticeCenterContext.Provider, { value: centerState }, React.createElement(NoticesScreen, { now: () => now }));
  let screen;
  await act(async () => { screen = create(screenTree()); });
  await act(async () => screen.update(screenTree()));
  assert.ok(refreshed >= 1, 'abrir reconta as revisões');
  assert.deepEqual(marked, ['import:op-2'], 'só o não lido é marcado');
  const captions = screen.root.findAll(node => node.type === 'AppText' && node.props.variant === 'caption').map(node => node.props.children);
  assert.deepEqual(captions, ['Novo · ontem', 'há 5 min'], 'o novo ao abrir fica marcado; o já lido não');
  const buttons = screen.root.findAll(node => node.type === 'Button');
  assert.deepEqual(buttons.map(node => node.props.label), ['Tentar de novo na Biblioteca', 'Abrir o livro']);
  await act(async () => buttons[1].props.onPress());
  assert.deepEqual(pushed, ['/reader/livro%2F1']);
  centerState = { ...centerState, notices: [] };
  await act(async () => screen.update(screenTree()));
  assert.equal(screen.root.findAll(node => node.type === 'EmptyState').length, 1, 'sem avisos, um texto que diz o que aparece ali');

  // 6. O sino: só no topo das abas (cabeçalho grande) e com a central disponível; "9+" acima de nove.
  assert.deepEqual([0, 1, 9, 10, 99].map(unreadBadge), ['0', '1', '9', '9+', '9+']);
  const header = (value, props) => React.createElement(contextModule.NoticeCenterContext.Provider, { value }, React.createElement(ScreenHeader, props));
  const bell = node => node.root.findAll(n => n.type === 'IconButton' && String(n.props.icon).startsWith('notifications'));
  let headerTree;
  await act(async () => { headerTree = create(header({ ...centerState, available: true, unread: 3 }, { title: 'Biblioteca', large: true })); });
  assert.equal(bell(headerTree)[0].props.label, 'Avisos: 3 não lidos');
  assert.equal(bell(headerTree)[0].props.icon, 'notifications');
  pushed.length = 0;
  await act(async () => bell(headerTree)[0].props.onPress());
  assert.deepEqual(pushed, ['/notices']);
  await act(async () => headerTree.update(header({ ...centerState, available: true, unread: 1 }, { title: 'Biblioteca', large: true })));
  assert.equal(bell(headerTree)[0].props.label, 'Avisos: 1 não lido');
  await act(async () => headerTree.update(header({ ...centerState, available: true, unread: 0 }, { title: 'Biblioteca', large: true })));
  assert.deepEqual([bell(headerTree)[0].props.label, bell(headerTree)[0].props.icon], ['Avisos', 'notifications-outline']);
  await act(async () => headerTree.update(header({ ...centerState, available: true, unread: 3 }, { title: 'Diário', back: true })));
  assert.equal(bell(headerTree).length, 0, 'tela interna: sem sino');
  await act(async () => headerTree.update(header({ ...centerState, available: false, unread: 3 }, { title: 'Biblioteca', large: true })));
  assert.equal(bell(headerTree).length, 0, 'central indisponível: sem sino');

  // 7. Barra lateral do PC: "Avisos" com o número.
  const sidebarProps = { state: { index: 0, routes: [{ key: 'l', name: 'library' }] }, descriptors: { l: { options: { title: 'Biblioteca' } } }, navigation: { emit: () => ({ defaultPrevented: false }), navigate() {} } };
  const sidebar = value => React.createElement(contextModule.NoticeCenterContext.Provider, { value }, React.createElement(DesktopSidebar, sidebarProps));
  let bar;
  await act(async () => { bar = create(sidebar({ ...centerState, available: true, unread: 12 })); });
  const row = () => bar.root.findAll(n => n.type === 'Pressable' && String(n.props.accessibilityLabel).startsWith('Avisos'))[0] ?? null;
  assert.equal(row().props.accessibilityLabel, 'Avisos: 12 não lidos');
  assert.ok(bar.root.findAll(n => n.type === 'Text' && n.props.children === '9+').length === 1);
  pushed.length = 0;
  await act(async () => row().props.onPress());
  assert.deepEqual(pushed, ['/notices']);
  await act(async () => bar.update(sidebar({ ...centerState, available: false })));
  assert.equal(row(), null);

  // 8. Ligações: a importação e o download avisam a central; a rota, o Ir para e a raiz.
  const bookImport = read('src/presentation/hooks/useBookImport.ts');
  assert.equal((bookImport.match(/noticeEvents\.record\(importDoneNotice\(operation\.operationId, book\.id, book\.title, Date\.now\(\)\)\)/g) ?? []).length, 2, 'importação nova e livro reencontrado');
  assert.match(bookImport, /noticeEvents\.record\(importFailedNotice\(operation\.operationId, asset\.name, message, Date\.now\(\)\)\)/);
  const downloads = read('src/data/downloads/DownloadManager.ts');
  assert.match(downloads, /updated\.status === "completed" && updated\.importedBookId\) noticeEvents\.record\(importDoneNotice/);
  assert.match(downloads, /else if \(updated\.status === "failed"\) noticeEvents\.record\(importFailedNotice/);
  assert.match(read('app/notices.tsx'), /<AuthGuard><NoticesScreen \/><\/AuthGuard>/);
  assert.equal(PALETTE_DESTINATIONS.find(d => d.id === 'notices').href, '/notices');
  const layout = read('app/_layout.tsx');
  assert.match(layout, /<NoticeCenterProvider enabled=\{paletteEnabled\} userId=\{appReady \? session\?\.user\.id \?\? null : null\} routeKey=\{segments\.join\("\/"\)\}/);
  assert.match(layout, /reviewsDue: async \(userId: string\) => todayPlan\(await flashcardsForUser\(userId\)\.load\(\), Date\.now\(\)\)\.due\.length/);
  assert.match(read('app/(tabs)/study.tsx'), /const plan = todayPlan\(snapshot, Date\.now\(\)\);[\s\S]{0,400}total: plan\.due\.length/, 'a mesma conta do Estudo');

  console.log('PASS notice center: sincronização (erro, escolhas, franquia), importação (concluída e falha, do arquivo e do download), revisões do dia e painel; mesma chave não duplica, até 20 eventos; por conta (B não vê A; nada grava antes de ler); lido guardado; sino nas abas e na barra do PC; cada link leva a uma rota que existe.');
})().catch(error => { console.error(error); process.exit(1); });
