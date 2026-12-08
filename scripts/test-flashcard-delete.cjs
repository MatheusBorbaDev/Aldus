// Apagar flashcard e deck (auditoria 08/12/2026, M29): a tela do deck real com o repositório local real. Cada exclusão pede confirmação,
// cancelar não apaga nada, confirmar apaga do aparelho; a sessão em andamento que mostraria um flashcard apagado recomeça.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const cache = new Map(), storage = new Map(), routes = [], no = () => {};
let studyRepository, generatedId = 0;
const palette = { background: '#12171A', card: '#1E2529', surface: '#1B2125', surfaceSecondary: '#20292D', text: '#EEF2F4', secondaryText: '#AAB6BA', textSecondary: '#AAB6BA', separator: '#2F383D', accent: '#E59A76', panel: '#1B2125', danger: '#DC2626', border: '#2F383D', input: '#1B2125' };
const navigation = { addListener: () => no, dispatch: no };
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}; cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return require('../.expo/auth-test-tools/node_modules/react/jsx-runtime');
    if (name === '@/src/ui') return load('src/ui/index.ts');
    if (name === 'react-native') return { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Image: 'Image', ScrollView: 'ScrollView', KeyboardAvoidingView: 'KeyboardAvoidingView', ActivityIndicator: 'Spinner',
      Modal: ({ visible, children, ...props }) => visible ? React.createElement('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default },
      useWindowDimensions: () => ({ width: 390, height: 844 }), StyleSheet: { create: x => x, hairlineWidth: 1, absoluteFill: {} }, PanResponder: { create: x => ({ panHandlers: x }) },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) },
      Animated: { View: 'AnimatedView', Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } }, timing: () => ({ start: no, stop: no }) } };
    if (name === 'expo-router') return { useNavigation: () => navigation, useLocalSearchParams: () => ({ deckId: 'deck' }), useFocusEffect: callback => React.useEffect(() => callback(), [callback]),
      router: { back: no, canGoBack: () => false, replace: to => routes.push(to), push: to => routes.push(to) } };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 32, bottom: 24 }) };
    if (name === '@expo/vector-icons') return { Ionicons: 'Icon' };
    if (name.includes('/contexts/AuthContext')) return { useAuth: () => ({ user: { id: '00000000-0000-4000-8000-000000000001' }, canUse: () => true }), useFeatureAccess: () => ({ allowed: true }) };
    if (name.includes('/contexts/AppThemeContext')) return { useAppTheme: () => ({ palette }) };
    if (name.includes('/components/AuthGuard')) return { AuthGuard: ({ children }) => children };
    if (name.includes('/components/FeatureDenied')) return { FeatureDenied: () => null };
    if (name === '@react-native-async-storage/async-storage') return { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => storage.set(key, value) };
    if (name === 'expo-document-picker') return { getDocumentAsync: async () => ({ canceled: true, assets: [] }) };
    if (name === 'expo-file-system/legacy') return { EncodingType: { Base64: 'base64' }, readAsStringAsync: async () => 'AAAA' };
    if (name.includes('/data/local/FlashcardRepository')) return { createFlashcardId: () => `created-card-${++generatedId}`, flashcardsForUser: () => studyRepository };
    if (name.startsWith('@/') || name.startsWith('.')) {
      const base = name.startsWith('@/') ? name.slice(2) : path.posix.join(path.posix.dirname(file), name);
      return load(['.ts', '.tsx'].map(ext => base + ext).find(p => fs.existsSync(p)));
    }
    return require(name);
  }, exports);
  return exports;
}
const text = node => typeof node === 'string' ? node : (node.children ?? []).map(text).join('');
const flush = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 0)); });
const pressables = (renderer, label) => renderer.root.findAllByType('Pressable').filter(n => text(n) === label);
const press = async (renderer, label) => {
  const [button] = pressables(renderer, label); assert.ok(button, 'Missing button ' + label);
  await act(async () => { await button.props.onPress(); }); await flush();
};

(async () => {
  const { LocalFlashcardRepository } = load('src/data/local/FlashcardRepository.ts'); studyRepository = new LocalFlashcardRepository();
  const deck = { id: 'deck', title: 'Biologia', description: '', category: '', bookIds: [], isGenerated: false, createdAt: 0, updatedAt: 0 };
  await studyRepository.createDeck(deck); await studyRepository.createDeck({ ...deck, id: 'other', title: 'Outro' });
  const base = { deckId: 'deck', statement: 'Afirmação', isTrue: true, explanation: 'Explicação', front: 'Afirmação', back: 'Explicação', status: 'approved', difficulty: 'MEDIUM', tags: [],
    interval: 1, repetition: 0, easeFactor: 2.5, dueAt: 0, source: { kind: 'manual' }, createdAt: 1, updatedAt: 1 };
  await studyRepository.createCards([{ ...base, id: 'keep', title: 'Célula' }, { ...base, id: 'gone', title: 'Mitose' }, { ...base, id: 'elsewhere', deckId: 'other', title: 'Fora' }]);
  const inProgress = await studyRepository.studySession('deck');
  const Deck = load('app/decks/[deckId].tsx').default;
  let renderer; await act(async () => { renderer = create(React.createElement(Deck)); }); await flush();
  assert.match(text(renderer.root), /Mitose/);

  // Flashcard: a exclusão fica na edição e pede confirmação; "Manter" não apaga.
  const open = async title => { const card = renderer.root.findAllByType('Pressable').find(n => String(n.props.accessibilityLabel ?? '').startsWith(title + '.')); assert.ok(card, 'card ' + title); await act(async () => card.props.onPress()); await flush(); };
  await open('Mitose');
  await press(renderer, 'Excluir flashcard');
  assert.match(text(renderer.root), /Excluir este flashcard\? Ele sai do deck e das próximas revisões\. Não dá para desfazer\./);
  await press(renderer, 'Manter o flashcard');
  assert.equal((await studyRepository.load()).cards.length, 3, 'manter não apaga');
  assert.equal(pressables(renderer, 'Excluir flashcard').length, 1, 'de volta à edição');
  await press(renderer, 'Excluir flashcard'); await press(renderer, 'Sim, excluir o flashcard');
  let saved = await studyRepository.load();
  assert.deepEqual(saved.cards.map(card => card.id).sort(), ['elsewhere', 'keep'], 'só o flashcard escolhido sai');
  assert.equal(renderer.root.findAllByType('Modal').length, 0, 'a edição fecha');
  assert.ok(!/Mitose/.test(text(renderer.root)), 'a lista atualiza');
  assert.ok(!saved.sessions.some(session => session.id === inProgress.id), 'a sessão em andamento com o flashcard apagado recomeça');
  // Um flashcard novo não tem "Excluir flashcard" (ainda não existe).
  await press(renderer, 'Criar flashcard'); assert.equal(pressables(renderer, 'Excluir flashcard').length, 0);
  await act(async () => renderer.root.findByType('Modal').findAllByType('Pressable')[0].props.onPress()); await flush();

  // Deck: aviso com o que sai; "Manter o deck" não apaga; confirmar apaga o deck e os flashcards dele e volta ao Estudo.
  await press(renderer, 'Excluir deck');
  assert.match(text(renderer.root), /Excluir o deck Biologia\? O flashcard dele também é apagado\. Não dá para desfazer\./);
  await press(renderer, 'Manter o deck');
  assert.equal((await studyRepository.load()).decks.length, 2, 'manter não apaga');
  await press(renderer, 'Excluir deck'); await press(renderer, 'Sim, excluir o deck');
  saved = await studyRepository.load();
  assert.deepEqual([saved.decks.map(item => item.id), saved.cards.map(card => card.id)], [['other'], ['elsewhere']], 'sai o deck e os flashcards dele; o resto fica');
  assert.ok(!saved.sessions.some(session => session.deckId === 'deck'), 'a sessão do deck apagado sai');
  assert.equal(routes.at(-1), '/study');
  await act(async () => renderer.unmount());
  console.log('PASS flashcard and deck delete: confirmation, keep cancels, only the chosen card or deck (with its cards) leaves, unfinished sessions restart, new card has no delete, back to Study. Not Android/browser runtime proof.');
})().catch(error => { console.error(error); process.exitCode = 1; });
