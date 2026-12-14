// Importar e exportar decks (Estudo 2.0, fase 4): a planilha do Aldus volta igual com os quatro tipos; o texto de frente e verso serve
// ao Anki e ao Quizlet; arquivos deles e tabelas comuns entram com revisão; repetidos, incompletos e linhas ruins são contados; a
// gravação é uma só. Telas reais com o repositório local real.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, no = () => {}, plain = value => JSON.parse(JSON.stringify(value));

(async () => {
  const storage = new Map(), routes = [], files = []; let params = {}, picked = null, failWrite = false, saved = 'saved';
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Image: 'Image', ScrollView: 'ScrollView', KeyboardAvoidingView: 'View', ActivityIndicator: 'Spinner', StatusBar: 'StatusBar', RefreshControl: 'RefreshControl',
      FlatList: ({ data, renderItem, ListHeaderComponent }) => h('List', null, ListHeaderComponent, data.map((item, index) => h(React.Fragment, { key: index }, renderItem({ item, index })))),
      Modal: ({ visible, children, ...props }) => visible ? h('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default },
      useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }), StyleSheet: { create: x => x, flatten: x => Object.assign({}, ...[x].flat(9).filter(Boolean)), hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {} }, PanResponder: { create: () => ({ panHandlers: {} }) },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Keyboard: { addListener: () => ({ remove: no }) },
      Animated: { View: 'View', Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } }, timing: () => ({ start: no, stop: no }) } },
    'expo-router': { useNavigation: () => ({ addListener: () => no, dispatch: no }), useLocalSearchParams: () => params, useFocusEffect: callback => React.useEffect(() => callback(), [callback]), router: { back: no, canGoBack: () => false, replace: to => routes.push(to), push: to => routes.push(to) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '@expo/vector-icons': { Ionicons: 'Icon' }, '@react-navigation/native': {},
    'expo-document-picker': { getDocumentAsync: async () => picked ? { canceled: false, assets: [{ uri: 'file:///cache/x', name: picked.name, size: picked.text.length }] } : { canceled: true, assets: [] } },
    'expo-file-system/legacy': { readAsStringAsync: async () => picked.text, EncodingType: {} },
    '@/src/presentation/services/exportFile': { saveTextFile: async (...args) => { files.push(args); return saved; } },
    '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children }, '@/src/presentation/components/FeatureDenied': { FeatureDenied: () => null },
    '@/src/presentation/components/flashcards/FlashcardCreateModal': { FlashcardCreateModal: () => null },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: '00000000-0000-4000-8000-000000000001' }, canUse: () => true }), useFeatureAccess: () => ({ allowed: true }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: new Proxy({}, { get: () => '#123456' }) }) },
    './flashcardStorage': { flashcardStorage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { if (failWrite) throw new Error('disco'); storage.set(key, value); } } },
  });
  const csv = load('src/domain/study/deckCsv.ts'), { flashcardsForUser } = load('src/data/local/FlashcardRepository.ts');
  const base = { deckId: 'd', difficulty: 'MEDIUM', tags: [], status: 'approved', interval: 9, repetition: 4, easeFactor: 2.1, dueAt: 5, source: { kind: 'manual' }, createdAt: 1, updatedAt: 1 };
  const text = 'Capitu tinha olhos de ressaca; disse ele';
  const cards = [
    { ...base, id: '1', kind: 'question', statement: 'Quem é "Capitu";\nsegundo Bentinho?', explanation: '=SOMA(1)', front: 'x', back: 'y', tags: ['dom casmurro', 'romance'] },
    { ...base, id: '2', kind: 'cloze', statement: text, clozes: [{ start: 0, end: 6 }, { start: 13, end: 29 }], explanation: '', front: 'x', back: text },
    { ...base, id: '3', title: 'Narrador', statement: 'Bentinho narra.', isTrue: false, explanation: '- não, é o velho', front: 'x', back: 'y' },
    { ...base, id: '4', kind: 'multiple-choice', statement: 'Ano?', options: ['1899', '1881', 'a;b'], correctOption: 2, explanation: '', front: 'x', back: 'y' },
    { ...base, id: '5', title: 'Sem gabarito', statement: 'Falta o gabarito.', explanation: 'Porque sim.', front: 'x', back: 'y' },
  ];

  // 1. Ida e volta da planilha, sem perder tipo, gabarito, lacunas, quebras, aspas nem o que pareceria fórmula.
  const sheet = csv.deckCsv(cards);
  assert.ok(sheet.startsWith('\uFEFFTipo;Título;Frente;Verso;Gabarito;')); assert.ok(sheet.includes("'=SOMA(1)") && sheet.includes("'- não"), 'planilha não executa fórmula');
  const back = plain(csv.parseDeckFile(sheet));
  assert.deepEqual([back.rejected, back.repeated], [[], 0]);
  assert.deepEqual(back.cards.map(card => [card.kind, card.title, card.statement, card.explanation, card.isTrue, card.clozes, card.options, card.correctOption, card.tags, card.missing === null]), [
    ['question', '', cards[0].statement, '=SOMA(1)', undefined, undefined, undefined, undefined, ['dom casmurro', 'romance'], true],
    ['cloze', '', text, '', undefined, cards[1].clozes, undefined, undefined, [], true],
    ['true-false', 'Narrador', 'Bentinho narra.', '- não, é o velho', false, undefined, undefined, undefined, [], true],
    ['multiple-choice', '', 'Ano?', '', undefined, undefined, ['1899', '1881', 'a;b'], 2, [], true],
    ['true-false', 'Sem gabarito', 'Falta o gabarito.', 'Porque sim.', undefined, undefined, undefined, undefined, [], false]]);
  assert.match(back.cards[4].missing, /gabarito/, 'incompleto volta incompleto, sem gabarito inventado');
  assert.deepEqual(plain(csv.parseDeckFile(sheet, csv.deckCardIdentities(cards))), { cards: [], rejected: [], repeated: 5 }, 'o que já está no deck não entra de novo');
  // Salva pelo Excel com vírgula e colunas em outra ordem.
  const moved = csv.parseDeckFile('Frente,Tipo,Verso,Título\r\nOi,pergunta,"a, b",T\r\nx,Desenho,y,\r\n');
  assert.deepEqual(plain(moved.cards.map(card => [card.kind, card.statement, card.explanation, card.title])), [['question', 'Oi', 'a, b', 'T']]);
  assert.deepEqual(plain(moved.rejected), [{ line: 3, reason: 'Tipo desconhecido: Desenho.' }]);

  assert.deepEqual(['2', 'b', 'C', '9', '0'].map(key => csv.parseDeckFile(`Tipo,Título,Frente,Verso,Gabarito,Alternativa 1,Alternativa 2\nAlternativas,,Qual?,,${key},um,dois\n`).cards[0].correctOption), [1, 1, undefined, undefined, undefined], 'gabarito por letra ou pelo número da coluna');

  // 2. Texto para Anki e Quizlet: frente e verso dos completos, uma linha cada.
  const lines = csv.deckPlainText(cards).trimEnd().split('\n').map(line => line.split('\t'));
  assert.equal(lines.length, 4); assert.ok(lines.every(line => line.length === 2));
  assert.deepEqual(lines[0], ['Quem é "Capitu"; segundo Bentinho?', '=SOMA(1)']);
  assert.deepEqual(lines[1], ['[ … ] tinha [ … ]; disse ele', text]);
  assert.deepEqual(lines[2], ['Verdadeiro ou falso: Bentinho narra.', 'Falso. - não, é o velho']);
  assert.deepEqual(lines[3], ['Ano? A) 1899 B) 1881 C) a;b', 'C) a;b']);

  // 3. Arquivos de fora.
  const read = (source, existing) => { const result = plain(csv.parseDeckFile(source, existing)); return { ...result, cards: result.cards.map(card => [card.kind, card.statement, card.explanation]) }; };
  assert.deepEqual(read('"Ser ou não ser" é de\tHamlet, Shakespeare\nhello; hi\tolá').cards, [['question', '"Ser ou não ser" é de', 'Hamlet, Shakespeare'], ['question', 'hello; hi', 'olá']], 'Quizlet: tabulação, aspas soltas e pontuação no texto');
  assert.deepEqual(read('term,definition\n"a, b",c\nd,e\n').cards, [['question', 'a, b', 'c'], ['question', 'd', 'e']], 'cabeçalho reconhecido não vira flashcard');
  assert.deepEqual(read('"a;b","c;d"\n').cards, [['question', 'a;b', 'c;d']], 'ponto e vírgula dentro de aspas não é separador');
  const anki = '#separator:tab\n#html:true\n#guid column:1\n#notetype column:2\n#deck column:3\n#tags column:6\nab\tBásico\tInglês\t<b>dog</b> &amp; cat[sound:x.mp3]\tcão<br>gato\tanimal casa\ncd\tCloze\tInglês\tA {{c1::capital::cidade}} é {{c2::Paris}}\t\t\nef\tBásico\tInglês\t<img src="a.jpg">\tsó imagem\t\n';
  const fromAnki = plain(csv.parseDeckFile(anki));
  assert.deepEqual(fromAnki.cards.map(card => [card.kind, card.statement, card.explanation, card.tags, card.clozes ?? null]), [['question', 'dog & cat', 'cão\ngato', ['animal', 'casa'], null], ['cloze', 'A capital é Paris', '', [], [{ start: 2, end: 9 }, { start: 12, end: 17 }]]]);
  assert.deepEqual(fromAnki.rejected, [{ line: 3, reason: 'Falta a frente.' }]);
  assert.deepEqual(read('a\tb\na\tb\nA \t B\nsó frente\t\n'), { cards: [['question', 'a', 'b']], rejected: [{ line: 4, reason: 'Falta o verso.' }], repeated: 2 });
  assert.deepEqual(read('uma coluna só\noutra').rejected.length, 2);
  assert.throws(() => csv.parseDeckFile(''), /Nenhum flashcard/); assert.throws(() => csv.parseDeckFile('PK\u0003\u0004zip'), /\.apkg/);
  assert.throws(() => csv.parseDeckFile('cora\uFFFD\uFFFDo\tx'), /CSV UTF-8/); assert.throws(() => csv.parseDeckFile('"a;b\nc;d'), /aspas sem fechar/);
  assert.throws(() => csv.parseDeckFile(Array.from({ length: 2001 }, (_, i) => `f${i}\tv`).join('\n')), /mais de 2\.000/);
  assert.equal(csv.parseDeckFile(`${'x'.repeat(20001)}\ty\nok\ty`).rejected.length, 1);
  assert.equal(csv.deckNameFromFile('aldus-deck-dom-casmurro.csv'), 'dom casmurro'); assert.equal(csv.deckFileName('Química: ligações!', 'csv'), 'aldus-deck-quimica-ligacoes.csv');

  // 4. Tela: escolher, revisar, trocar o destino, gravar de uma vez só.
  const repository = flashcardsForUser('00000000-0000-4000-8000-000000000001');
  await repository.createDeck({ id: 'd', title: 'Machado', description: '', category: '', bookIds: [], isGenerated: false, createdAt: 0, updatedAt: 0 });
  await repository.createCards(cards);
  const words = node => typeof node === 'string' ? node : (node.children ?? []).map(words).join('');
  const flush = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 0)); });
  let tree; const open = async (file, name = 'default') => { await act(async () => { tree = create(h(load(file)[name])); }); await flush(); };
  const button = label => tree.root.findAll(node => node.type === 'Pressable' && (node.props.accessibilityLabel === label || words(node) === label))[0];
  const press = async label => { const node = button(label); assert.ok(node, 'sem botão ' + label); assert.ok(!node.props.disabled, label + ' desligado'); await act(async () => { node.props.onPress(); }); await flush(); };
  await open('app/decks/import.tsx');
  assert.match(words(tree.root), /não é enviado a ninguém/);
  await press('Escolher arquivo'); assert.match(words(tree.root), /uma linha por flashcard/, 'desistir não muda nada');
  picked = { name: 'x.csv', text: '"a;b' }; await press('Escolher arquivo'); assert.match(words(tree.root), /aspas sem fechar/);
  picked = { name: 'aldus-deck-machado.csv', text: sheet }; await press('Escolher arquivo');
  assert.match(words(tree.root), /5 flashcards novos/); assert.match(words(tree.root), /1 está incompleto/);
  await press('Machado'); assert.match(words(tree.root), /0 flashcards novos.*5 linhas repetidas não entram de novo/); assert.equal(button('Importar 0 flashcards').props.disabled, true);
  await press('Deck novo');
  failWrite = true; await press('Importar 5 flashcards'); assert.match(words(tree.root), /Não foi possível|disco/); assert.equal((await repository.load()).decks.length, 1, 'falha não deixa deck vazio'); failWrite = false;
  await act(async () => { tree.root.findByType('TextInput').props.onChangeText('  '); }); await press('Importar 5 flashcards'); assert.match(words(tree.root), /Dê um nome/);
  await act(async () => { tree.root.findByType('TextInput').props.onChangeText('Machado 2'); });
  await act(async () => { const run = button('Importar 5 flashcards').props.onPress; run(); run(); }); await flush();
  const after = await repository.load(), created = after.decks.find(deck => deck.title === 'Machado 2');
  assert.deepEqual([after.decks.length, after.cards.length, routes.at(-1)], [2, 10, `/decks/${created.id}`], 'dois toques gravam uma vez');
  const fresh = after.cards.filter(card => card.deckId === created.id);
  assert.ok(fresh.every(card => card.interval === 1 && card.repetition === 0 && card.easeFactor === 2.5 && card.source.bookId === null && card.status === 'approved'), 'começa do zero');
  const { isPlayableFlashcard } = load('src/domain/types/flashcards.ts'); assert.equal(fresh.filter(isPlayableFlashcard).length, 4);
  await act(async () => tree.unmount());
  params = { deckId: created.id }; picked = { name: 'mais.txt', text: 'novo\tverso' }; await open('app/decks/import.tsx'); await press('Escolher arquivo'); await press('Importar 1 flashcard');
  assert.equal((await repository.load()).cards.filter(card => card.deckId === created.id).length, 6, 'pela tela do deck, entra nele');
  await act(async () => tree.unmount());
  await assert.rejects(repository.importCards('sumiu', [fresh[0]]), /não existe mais/);

  // 5. Exportar na tela do deck.
  params = { deckId: 'd' }; await open('app/decks/[deckId].tsx');
  await press('Exportar deck'); await press('Planilha (CSV)');
  assert.deepEqual([files[0][0], files[0][1]], ['aldus-deck-machado.csv', 'text/csv']); assert.equal(files[0][2], sheet);
  assert.match(words(tree.root), /5 flashcards exportados\. Desenhos, imagens e datas/);
  await press('Exportar deck'); await press('Anki e Quizlet (texto)');
  assert.equal(files[1][0], 'aldus-deck-machado.txt'); assert.match(words(tree.root), /4 flashcards exportados; 1 ficou de fora por estar incompleto/);
  saved = 'cancelled'; await press('Exportar deck'); await press('Planilha (CSV)'); assert.doesNotMatch(words(tree.root), /exportados/, 'desistir de salvar não é sucesso');
  await press('Importar flashcards para este deck'); assert.deepEqual(plain(routes.at(-1)), { pathname: '/decks/import', params: { deckId: 'd' } });
  await act(async () => tree.unmount());
  console.log('PASS decks em CSV: planilha volta igual com os quatro tipos, texto para Anki e Quizlet, entrada do Anki (diretivas, HTML, lacunas), do Quizlet e de tabelas comuns, repetidos e linhas ruins contados, gravação única e telas reais.');
})().catch(error => { console.error(error); process.exit(1); });
