// Sync inside the reader (30/11/2026): the discreet state, the position question, the coordinator's answers and the readable choices in
// the account. Real components and coordinator with controlled engine, store and platform. Layout is in test:sync:web.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const makeLoader = require('./community-test-loader.cjs');
const runtime = { react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'), '@expo/vector-icons': { Ionicons: 'Icon' } };
const palette = { surface: '#fff', background: '#fff', border: '#ccc', text: '#222', secondaryText: '#555', accent: '#854', danger: '#a00', separator: '#ddd' };

async function reader() {
  const sync = { state: 'synced', choice: null, answers: [], fail: null, bookSyncState: () => sync.state, positionChoice: () => sync.choice, choosePosition: async (id, target) => { sync.answers.push([id, target]); if (sync.fail) throw sync.fail; sync.choice = null; } };
  const store = { controlsVisible: true, progress: 0.3, footer: 130 }; let reloads = 0, ready = true; const routes = [];
  const load = makeLoader({ ...runtime, 'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: x => x, absoluteFill: {}, hairlineWidth: 1 }, Platform: { OS: 'web', select: o => o.web ?? o.default } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) }, '@/src/presentation/components/LibrarySyncControls': { useLibrarySync: () => sync },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) }, '@/src/presentation/stores/readerStore': { useReaderStore: () => store }, '@/src/presentation/stores/readerChromeStore': { useReaderChromeStore: () => ({ header: 90, footer: store.footer }) } });
  const { ReaderSyncStatus } = load('src/presentation/components/reader/ReaderSyncStatus.tsx');
  let tree; const render = () => act(async () => { const el = React.createElement(ReaderSyncStatus, { bookId: 'b', ready, onReload: () => reloads++, onReviewChoices: () => routes.push('/preferences?section=sync') }); if (tree) tree.update(el); else tree = create(el); });
  const text = () => tree.root.findAllByType('Text').map(t => [].concat(t.props.children).join('')).join('\n'), buttons = () => tree.root.findAllByType('Pressable');
  const press = async i => { await act(async () => { buttons()[i].props.onPress(); }); };
  for (const [state, label] of [['synced', 'Sincronizado'], ['syncing', 'Sincronizando…'], ['pending', 'Pendente: salvo neste aparelho'], ['error', 'Erro ao sincronizar: salvo neste aparelho']]) { sync.state = state; await render(); assert.equal(text(), label); assert.equal(buttons().length, 0); }
  // A pending choice of another item leads to Sync, where both versions are shown (22/12/2026: on the site it was a dead end).
  sync.state = 'decision'; await render(); assert.equal(text(), 'Há uma escolha pendente · Revisar'); assert.equal(buttons().length, 1);
  assert.equal(buttons()[0].props.accessibilityRole, 'link'); await press(0); assert.deepEqual(routes, ['/preferences?section=sync']); routes.length = 0; sync.state = 'synced'; await render();
  assert.ok(tree.root.findAllByType('View').some(v => [].concat(v.props.style).flat().some(x => x?.bottom === 138)), 'just above the measured footer'); store.footer = 0; await render(); assert.equal(text(), '', 'waits for the footer to be measured'); store.footer = 130;
  store.controlsVisible = false; await render(); assert.equal(text(), '', 'nothing over the text while reading'); store.controlsVisible = true; sync.state = null; await render(); assert.equal(text(), '');
  // The overlay never takes touches from the book, except on its own card.
  assert.equal(tree.root.findAllByType('View')[0].props.pointerEvents, 'box-none');
  sync.choice = { here: 0.7, there: 0.3 }; store.controlsVisible = false; await render();
  assert.match(text(), /Aqui: 70%\. No outro aparelho: 30%\. As duas posições estão guardadas até você escolher/); assert.deepEqual(buttons().map(b => b.props.accessibilityLabel), ['Ir para 30%', 'Ficar em 70%']);
  for (const b of buttons()) assert.ok(Object.assign({}, ...b.props.style).minHeight >= 44);
  const top = () => [].concat(tree.root.findAllByType('View').find(v => v.props.accessibilityLiveRegion === 'polite').props.style).find(x => x.top).top;
  assert.equal(top(), 32); store.controlsVisible = true; await render(); assert.equal(top(), 98, 'below the measured header, never over Back');
  assert.deepEqual(sync.answers, [], 'nothing is decided before the person answers');
  sync.fail = Error('Disco cheio.'); await press(0); assert.match(text(), /Disco cheio/); assert.equal(reloads, 0, 'a failed choice does not reopen the book'); assert.equal(buttons().length, 2);
  sync.fail = null; await press(1); assert.deepEqual(sync.answers.at(-1), ['b', 'local']); assert.equal(reloads, 0, 'staying does not touch the open book'); await render(); assert.equal(buttons().length, 0);
  sync.choice = { here: 0.7, there: 0.3 }; await render(); await press(0); assert.deepEqual(sync.answers.at(-1), ['b', 'remote']); assert.equal(reloads, 1, 'going there reopens the book once');
  // Arrived while reading: compares with the page on screen and disappears once the reader gets there.
  sync.choice = { here: null, there: 0.7 }; store.progress = 0.3; await render(); assert.deepEqual(buttons().map(b => b.props.accessibilityLabel), ['Ir para 70%', 'Ficar em 30%']);
  // Enquanto o livro abre (auditoria 08/12/2026, M4), a tela ainda tem o valor inicial (38%) ou o do livro anterior: a escolha espera o
  // leitor restaurar este livro. A que já tem as duas posições guardadas não depende da tela e aparece.
  ready = false; store.progress = 0.38; await render(); assert.equal(buttons().length, 0, 'abrindo: não compara com 38%'); assert.ok(!/Aqui/.test(text()));
  sync.choice = { here: 0.2, there: 0.7 }; await render(); assert.deepEqual(buttons().map(b => b.props.accessibilityLabel), ['Ir para 70%', 'Ficar em 20%'], 'as duas guardadas: aparece');
  sync.choice = { here: null, there: 0.7 }; store.progress = 0.3; ready = true; await render(); assert.deepEqual(buttons().map(b => b.props.accessibilityLabel), ['Ir para 70%', 'Ficar em 30%'], 'restaurado: compara com a tela');
  store.progress = 0.7; await render(); assert.equal(buttons().length, 0); await act(async () => tree.unmount());
  // A rota: o aviso só compara com a tela depois que o leitor restaurou este livro; "Ir para" reabre o livro uma vez e o aviso espera de novo.
  const screens = [], notices = []; let mounts = 0, routeFocused = true;
  const routeLoad = makeLoader({ ...runtime, 'react-native': { View: 'View' }, 'expo-router': { useLocalSearchParams: () => ({ bookId: 'b' }), useIsFocused: () => routeFocused }, '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children },
    '@/src/presentation/screens/ReaderScreen': { ReaderScreen: props => { React.useEffect(() => { mounts++; }, []); screens.push(props); return null; } },
    '@/src/presentation/components/reader/ReaderSyncStatus': { ReaderSyncStatus: props => { notices.push(props); return null; } } });
  const Route = routeLoad('app/reader/[bookId].tsx').default; let page;
  await act(async () => { page = create(React.createElement(Route)); });
  assert.equal(notices.at(-1).ready, false, 'abrindo: o aviso não compara com a tela');
  await act(async () => screens.at(-1).onPositionRestored('b')); assert.equal(notices.at(-1).ready, true, 'restaurado: compara');
  await act(async () => notices.at(-1).onReload()); assert.equal(mounts, 2, '"Ir para" reabre o livro uma vez'); assert.equal(notices.at(-1).ready, false, 'e o aviso espera de novo');
  await act(async () => screens.at(-1).onPositionRestored('b')); assert.equal(notices.at(-1).ready, true);
  // Outra tela aberta por cima do leitor (auditoria 08/12/2026, M1 a M3): a rota avisa o leitor, sem reabrir o livro.
  assert.equal(screens.at(-1).focused, true); routeFocused = false; await act(async () => page.update(React.createElement(Route)));
  assert.equal(screens.at(-1).focused, false, 'outra tela por cima: o leitor sabe'); assert.equal(mounts, 2, 'sem reabrir o livro');
  routeFocused = true; await act(async () => page.update(React.createElement(Route))); assert.equal(screens.at(-1).focused, true);
  await act(async () => page.unmount());
}

async function coordinator() {
  const load = makeLoader({ 'react-native': { Platform: { OS: 'web' } }, 'expo-file-system/legacy': {}, '@react-native-async-storage/async-storage': {}, '@/src/data/database/connection/database': {}, '@/src/data/database/connection/webLibraryStore': {} });
  const { LibrarySyncCoordinator } = load('src/data/library/LibrarySyncCoordinator.ts'), { LibraryAccountScope } = load('src/data/library/LibraryAccountScope.ts');
  const scope = new LibraryAccountScope(); scope.set('A');
  const entry = extra => ({ key: 'progress:b', kind: 'progress', id: 'b', bookId: 'b', payload: { percentage: 0.5 }, deleted: false, dirty: false, ready: true, shadow: {}, ...extra });
  let state = { id: 'A', entries: {}, lastSync: 1 }; const calls = [];
  const engine = { status: { running: false, pending: 0, conflicts: 0, lastSync: 1, error: null }, subscribe() {}, cancel() {}, snapshot: async () => state, refreshStatus: async () => undefined, resolvePosition: async (...x) => { calls.push(['resolve', ...x]); }, markPositionSeen: async id => { calls.push(['seen', id]); }, sync: async () => { calls.push(['library']); }, quotaBlock: async () => null };
  const books = { listOwned: async () => [] }, replica = { seed: async () => undefined }, files = { subscribe() {}, cancel() {}, states: new Map() };
  let diaryError = null; const diary = { sync: async () => { calls.push(['diary']); if (diaryError) throw diaryError; } };
  const c = new LibrarySyncCoordinator(books, replica, engine, files, scope, diary), set = async entries => { state = { ...state, entries: Object.fromEntries(entries.map(e => [e.key, e])) }; await c.refresh(); };
  assert.equal(c.bookSyncState('b'), null, 'unknown book: no claim'); await set([entry()]); assert.equal(c.bookSyncState('b'), 'synced'); assert.equal(c.bookSyncState('other'), null);
  await set([entry({ dirty: true })]); assert.equal(c.bookSyncState('b'), 'pending'); await set([entry({ shadow: undefined })]); assert.equal(c.bookSyncState('b'), 'pending', 'never confirmed by the server is not "synced"');
  engine.status.error = 'x'; assert.equal(c.bookSyncState('b'), 'error'); engine.status.running = true; assert.equal(c.bookSyncState('b'), 'syncing'); engine.status.running = false; engine.status.error = null;
  await set([entry({ conflict: { payload: { percentage: 0.8 }, deleted: false } })]); assert.equal(c.bookSyncState('b'), 'decision'); assert.deepEqual(c.positionChoice('b'), { here: 0.8, there: 0.5 });
  await c.choosePosition('b', 'remote'); assert.deepEqual(calls.splice(0), [['resolve', 'b', 'remote']]);
  await set([entry({ unseen: true })]); assert.deepEqual(c.positionChoice('b'), { here: null, there: 0.5 }); await c.choosePosition('b', 'remote'); assert.deepEqual(calls.splice(0), [], 'already saved here: the book only reopens'); await c.choosePosition('b', 'local'); assert.deepEqual(calls.splice(0), [['seen', 'b']]);
  // Opening the book refreshes what the screen sees, so a notice from before never flashes.
  state = { ...state, entries: { 'progress:b': entry() } }; await c.markPositionSeen('b'); assert.equal(c.positionChoice('b'), null); calls.length = 0;
  c.enabled = true; await c.syncNow(); assert.deepEqual(calls.map(x => x[0]), ['library', 'library', 'diary'], 'the diary goes last'); diaryError = Error('Diário indisponível.'); await c.syncNow(); assert.equal(c.status.error, 'Diário indisponível.', 'and its failure is shown without stopping the library');
  // Só uma rodada que falha por inteiro marca os dados de cada livro com erro (auditoria 08/12/2026, M22). O diário e um arquivo que não
  // sobe (franquia ou rede) aparecem na biblioteca e no estado do próprio arquivo, sem "Erro ao sincronizar" em todos os livros.
  assert.equal(c.bookSyncState('b'), 'synced', 'o erro do diário não é erro do livro');
  books.listOwned = async () => [{ id: 'f', ownerUserId: 'A', isDeleted: false, importComplete: true, remotePath: null, filePath: 'file:///f.epub', fileHash: 'h' }];
  state = { ...state, entries: { ...state.entries, 'book:f': { key: 'book:f', kind: 'book', id: 'f', bookId: 'f', payload: {}, deleted: false, dirty: false, ready: true, shadow: { payload: {} } } } };
  files.upload = async () => { throw Error('Sem espaço na franquia.'); };
  await c.syncNow(); assert.equal(c.status.error, 'Sem espaço na franquia.'); assert.equal(c.bookSyncState('b'), 'synced', 'um arquivo que não sobe não marca os outros livros');
  const librarySync = engine.sync; engine.sync = async () => { throw Error('Servidor fora do ar.'); };
  await assert.rejects(c.syncNow(), /Servidor fora do ar/); assert.equal(c.bookSyncState('b'), 'error', 'a biblioteca que não sincronizou marca os livros');
  engine.sync = librarySync; diaryError = null; files.upload = async () => undefined; await c.syncNow(); assert.equal(c.bookSyncState('b'), 'synced');
  scope.set(null); assert.equal(c.bookSyncState('b'), null); assert.equal(c.positionChoice('b'), null);

  // The position is marked as seen before it is read, never after.
  const { OpenBookUseCase } = load('src/domain/usecases/OpenBookUseCase.ts'), order = [];
  await new OpenBookUseCase({ findById: async () => ({ id: 'b' }) }, { listByBookId: async () => [] }, { findByBookId: async () => { order.push('read'); return null; } }, undefined, undefined, async () => { order.push('seen'); }).execute('b');
  assert.deepEqual(order, ['seen', 'read']);
}

async function account() {
  const conflicts = [
    { key: 'highlight:h', kind: 'highlight', bookId: 'b', payload: { highlightedText: 'trecho', colorLabel: 'blue' }, deleted: true, shadow: { deleted_at: 'x' }, conflict: { payload: { highlightedText: 'trecho', colorLabel: 'blue' }, deleted: false } },
    { key: 'highlight:g', kind: 'highlight', bookId: 'b', payload: { highlightedText: 'outro' }, deleted: false, shadow: {}, conflict: { payload: { highlightedText: 'outro' }, deleted: true } },
    { key: 'progress:b', kind: 'progress', bookId: 'b', payload: { percentage: 0.1 }, deleted: false, shadow: {}, conflict: { payload: { percentage: 0.7 }, deleted: false } },
    { key: 'bookmark:m', kind: 'bookmark', bookId: 'x', parentDeleted: true, payload: { textPreview: 'p' }, deleted: false, shadow: {}, conflict: { payload: { textPreview: 'p', note: 'n' }, deleted: false } }];
  const resolved = [], sync = { subscribe: () => () => {}, version: 0, status: { running: false, pendingFiles: 0, error: null }, engine: { status: { pending: 0, conflicts: 4, lastSync: 1, error: null }, quota: null }, conflicts: async () => conflicts, resolve: async (...x) => { resolved.push(x); } };
  const load = makeLoader({ ...runtime, 'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', StyleSheet: { create: x => x }, Platform: { OS: 'web', select: o => o.web ?? o.default } }, 'expo-router': { router: {} },
    '@/src/presentation/services/dependencies': { appDependencies: { librarySync: sync } }, '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) }, '@/src/presentation/stores/libraryStore': {},
    '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: 'HighlightExportModal' }, '@/src/data/library/LibrarySyncCoordinator': { availabilityLabels: {} }, '@/src/data/library/LibrarySyncPayload': { libraryMutationEvents: { error: null } } });
  let tree; await act(async () => { tree = create(React.createElement(load('src/presentation/components/LibrarySyncControls.tsx').LibrarySyncControls, {})); });
  const button = label => tree.root.findAllByType('Pressable').find(b => b.props.accessibilityLabel === label), labels = () => tree.root.findAllByType('Pressable').map(b => b.props.accessibilityLabel);
  const text = () => tree.root.findAllByType('Text').map(t => [].concat(t.props.children).join('')).join('\n');
  assert.match(text(), /4 escolhas pendentes/); await act(async () => { button('Revisar escolhas pendentes').props.onPress(); });
  assert.match(text(), /As versões estão guardadas até você escolher/); assert.match(text(), /Na sua conta: Removido\nNeste aparelho: “trecho” · cor azul/); assert.match(text(), /Na sua conta: 10%\nNeste aparelho: 70%/);
  assert.deepEqual(labels().filter(l => /vers|remo|Remo/.test(l)), ['Manter a versão deste aparelho como um novo item', 'Aceitar a remoção', 'Remover também da conta', 'Usar a versão da conta', 'Usar a versão deste aparelho', 'Usar a versão da conta', 'Usar a versão da conta']);
  assert.match(text(), /Livro removido da conta/); await act(async () => { button('Aceitar a remoção').props.onPress(); }); assert.deepEqual(resolved, [['highlight:h', 'remote']]); await act(async () => tree.unmount());
}

(async () => { await reader(); await coordinator(); await account();
  console.log('PASS sync status: five written states only with the controls, nothing while reading, position question with both answers, failure keeps it open, book reopens only when going there, notice ends when reached; coordinator states, choices and diary last; position seen before it is read; account choices show what each version contains and what each answer does.');
})().catch(error => { console.error(error); process.exitCode = 1; });
