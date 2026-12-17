// Cartão de figura do PDF Original (15/12/2026, Estudo 2.0 ideia L3). Regras do recorte, das partes cobertas e dos limites; o
// repositório local real em memória (a imagem fica gravada uma vez; a sessão guarda o cartão sem ela e a devolve ao estudar);
// planilha e texto sem figuras; o pedido de imagem ao visualizador (um por vez, com prazo); a figura coberta e revelada no estudo;
// o editor de flashcard e o editor de figura completo, com react-test-renderer. Não é prova no navegador nem no Android.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, no = () => {};
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c';

(async () => {
  const storage = new Map(), files = [], auth = { user: { id: A }, allowed: true }; let failWrite = null;
  const palette = { background: '#12171A', card: '#1E2529', surface: '#1B2125', surfaceSecondary: '#20292D', text: '#EEF2F4', secondaryText: '#AAB6BA', textSecondary: '#AAB6BA', separator: '#2F383D', accent: '#E59A76', accentSoft: '#3A2A22', panel: '#1B2125', success: '#86EFAC', danger: '#FCA5A5', onDanger: '#000', input: '#161B1E', onAccent: '#000' };
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Image: 'Image', ScrollView: 'ScrollView', KeyboardAvoidingView: 'View', ActivityIndicator: 'Spinner',
      Modal: ({ visible, children, ...props }) => visible ? h('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default },
      useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 1 }),
      StyleSheet: { create: x => x, flatten: x => Object.assign({}, ...[x].flat(9).filter(Boolean)), hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {} },
      // Os gestos chegam como propriedades da superfície, para o teste arrastar como o dedo.
      PanResponder: { create: config => ({ panHandlers: config }) },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Keyboard: { addListener: () => ({ remove: no }) }, AppState: { addEventListener: () => ({ remove: no }) } },
    'expo-router': { useNavigation: () => ({ addListener: () => no, dispatch: no }), router: { back: no, canGoBack: () => false, replace: no, push: no } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '@expo/vector-icons': { Ionicons: 'Icon' },
    'expo-document-picker': { getDocumentAsync: async () => ({ canceled: true, assets: [] }) },
    'expo-file-system/legacy': { readAsStringAsync: async () => '', EncodingType: {} },
    '@/src/presentation/services/exportFile': { saveTextFile: async (...args) => { files.push(args); return 'saved'; } },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: auth.user, canUse: () => auth.allowed }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
    './flashcardStorage': { flashcardStorage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => {
      if (failWrite && failWrite(value)) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
      storage.set(key, value);
    } } },
  });
  const types = load('src/domain/types/flashcards.ts'), figures = load('src/domain/study/figureOcclusion.ts'), pdf = load('src/domain/reader/pdfFigure.ts');
  const answers = load('src/domain/study/flashcardAnswers.ts'), csv = load('src/domain/study/deckCsv.ts'), transfer = load('src/presentation/services/deckTransfer.ts');
  const passage = load('src/domain/study/passageFlashcard.ts'), { flashcardsForUser, FLASHCARD_STORAGE_KEY } = load('src/data/local/FlashcardRepository.ts');
  const { usePdfFigure } = load('src/presentation/hooks/usePdfFigure.ts'), { FigureView } = load('src/presentation/components/flashcards/FigureView.tsx');
  const { FlashcardCardView } = load('src/presentation/components/flashcards/FlashcardCardView.tsx'), { FlashcardCreateModal } = load('src/presentation/components/flashcards/FlashcardCreateModal.tsx');
  const { FigureCardComposer } = load('src/presentation/components/flashcards/FigureCardComposer.tsx');

  const jpeg = (fill = 'A', chars = 64) => 'data:image/jpeg;base64,' + fill.repeat(chars);
  const picture = (width = 800, height = 600, fill = 'A') => ({ dataUrl: jpeg(fill), width, height });
  const book = { id: 'book-1', title: 'Atlas escolar' };
  const area = (x, y, width = 0.2, height = 0.2) => ({ x, y, width, height });
  const figureCard = (over = {}) => figures.figureFlashcard({ id: 'fig-1', deckId: 'deck-fig', book, page: 7, image: picture(800, 400), areas: [area(0.1, 0.1), area(0.5, 0.5)], prompt: '', note: '', now: 0, ...over });
  const flat = style => Object.assign({}, ...[style].flat(9).filter(Boolean));
  const textOf = node => typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('');
  const words = root => root.findAll(node => node.type === 'Text').map(textOf).join('\n');
  const settle = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setTimeout(resolve, 0)); });
  const button = (root, label) => root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === label)[0];
  const press = async (root, label) => { const target = button(root, label); assert.ok(target, `botão ${label}`); assert.notEqual(target.props.disabled, true, `${label} ativo`); await act(async () => { await target.props.onPress(); }); await settle(); };

  // ---- Domínio: recorte e partes ---------------------------------------------------------------------------------------------
  assert.deepEqual(figures.rectBetween({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.1 }), { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }, 'arrastar para trás dá o mesmo retângulo');
  assert.deepEqual(figures.rectBetween({ x: -0.3, y: 0.5 }, { x: 1.4, y: 2 }), { x: 0, y: 0.5, width: 1, height: 0.5 }, 'o que passa da figura é cortado');
  assert.equal(figures.rectBetween({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.9 }), null, 'um toque não vira parte');
  assert.equal(figures.rectBetween({ x: NaN, y: 0 }, { x: 0.5, y: 0.5 }), null);
  assert.deepEqual(figures.rectBetween({ x: 0.123456, y: 0.2 }, { x: 0.654321, y: 0.4 }), { x: 0.1235, y: 0.2, width: 0.5309, height: 0.2 }, 'quatro casas');
  assert.ok(figures.rectBetween({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 }, 0.001), 'o rascunho aceita arraste pequeno');
  // Número de cada parte no verso e no editor: fora das partes e dos outros números, dentro da figura.
  {
    const badges = (list, width = 200, height = 100) => figures.figureBadgePositions(list, width, height);
    assert.deepEqual(badges([area(0.4, 0.4)]), [{ left: 80, top: 22, inside: false }], 'acima da parte, alinhado à esquerda');
    assert.deepEqual(badges([area(0.4, 0)]), [{ left: 58, top: 0, inside: false }], 'na borda de cima, à esquerda');
    assert.deepEqual(badges([area(0, 0, 0.2, 0.2)]), [{ left: 0, top: 20, inside: false }], 'no canto, abaixo');
    assert.deepEqual(badges([area(0, 0, 1, 1)]), [{ left: 0, top: 0, inside: true }], 'sem lugar fora, no canto de dentro');
    // Rótulos empilhados, como a lista de partes de um diagrama: nenhum número cobre outra parte.
    const stacked = [area(0.3, 0.1, 0.4, 0.15), area(0.3, 0.25, 0.4, 0.15), area(0.3, 0.4, 0.4, 0.15)];
    assert.deepEqual(badges(stacked).map(({ left, top }) => [left, top]), [[38, 10], [140, 25], [38, 40]]);
    // Qualquer arranjo: o que fica fora não sai da figura nem encosta em parte ou número (sorteio com semente fixa).
    let seed = 17;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const px = (list, width, height) => list.map(a => ({ left: a.x * width, top: a.y * height, right: a.x * width + a.width * width, bottom: a.y * height + a.height * height }));
    const touches = (a, b) => a.left < b.right - 0.01 && b.left < a.right - 0.01 && a.top < b.bottom - 0.01 && b.top < a.bottom - 0.01;
    const count = { crowded: [0, 0], labels: [0, 0] };
    for (let round = 0; round < 600; round++) {
      // Metade das figuras lotadas (até 20 partes grandes); metade com rótulos do tamanho dos de um diagrama (até 10).
      const kind = round % 2 ? 'labels' : 'crowded', list = [];
      const width = kind === 'labels' ? 260 + Math.floor(random() * 140) : 120 + Math.floor(random() * 300), height = kind === 'labels' ? 200 + Math.floor(random() * 200) : 80 + Math.floor(random() * 300);
      for (let i = 1 + Math.floor(random() * (kind === 'labels' ? 10 : 20)); i > 0; i--) {
        const w = kind === 'labels' ? 0.05 + random() * 0.2 : 0.02 + random() * 0.3, h = kind === 'labels' ? 0.03 + random() * 0.05 : 0.02 + random() * 0.2;
        list.push(area(random() * (1 - w), random() * (1 - h), w, h));
      }
      const spots = badges(list, width, height), boxes = px(list, width, height);
      assert.equal(spots.length, list.length, 'um número por parte');
      const out = spots.filter(spot => !spot.inside).map(spot => ({ left: spot.left, top: spot.top, right: spot.left + 22, bottom: spot.top + 18 }));
      for (const spot of out) {
        assert.ok(spot.left >= -0.01 && spot.top >= -0.01 && spot.right <= width + 0.01 && spot.bottom <= height + 0.01, 'dentro da figura');
        assert.ok(!boxes.some(box => touches(spot, box)), 'não cobre nenhuma parte');
        assert.equal(out.filter(other => touches(spot, other)).length, 1, 'não cobre outro número');
      }
      spots.forEach((spot, i) => { if (spot.inside) assert.deepEqual([spot.left, spot.top], [boxes[i].left, boxes[i].top]); });
      count[kind][0] += out.length; count[kind][1] += spots.length - out.length;
    }
    assert.ok(count.crowded[0] > 0 && count.crowded[1] > 0, 'figura lotada: há números fora e, sem lugar, dentro');
    const share = count.labels[0] / (count.labels[0] + count.labels[1]);
    assert.ok(share >= 0.95, `rótulos de diagrama: o número quase sempre fica fora (${count.labels[0]} fora, ${count.labels[1]} dentro)`);
  }
  let areas = [];
  for (let i = 0; i < 20; i++) areas = figures.withArea(areas, area(i / 25, 0.1, 0.03, 0.03));
  assert.throws(() => figures.withArea(areas, area(0.9, 0.9)), /Cubra até 20 partes numa figura\./);
  assert.deepEqual(figures.withoutArea(areas, 0).map(value => value.x), areas.slice(1).map(value => value.x));

  // ---- Domínio: validação do cartão ------------------------------------------------------------------------------------------
  const card = figureCard();
  assert.equal(types.validateFlashcardContent(card), null);
  assert.deepEqual([card.kind, card.title, card.statement, card.front, card.explanation, card.tags, card.dueAt], ['occlusion', 'Figura da página 7', figures.FIGURE_DEFAULT_PROMPT, figures.FIGURE_DEFAULT_PROMPT, '', ['figura'], 0]);
  assert.deepEqual([card.source.bookId, card.source.sourcePage, card.source.anchor], ['book-1', 7, { version: 1, kind: 'pdf-page', sourcePage: 7 }], 'Ver no livro abre a página');
  assert.equal(types.isSelfGradedKind('occlusion'), true, 'a pessoa avalia a própria lembrança');
  assert.equal(types.isBattleReadyFlashcard(card), false, 'Batalha só recebe V/F');
  const input = { id: 'x', deckId: 'd', book, page: 3, image: picture(), areas: [area(0.1, 0.1)], note: '', now: 0 };
  assert.equal(figures.figureFlashcard({ ...input, prompt: '  Quais   rios\n estão cobertos? ' }).statement, 'Quais rios estão cobertos?', 'espaços repetidos viram um');
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: 'p'.repeat(241) }), /Use até 240 caracteres na pergunta\./);
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: '', note: 'n'.repeat(2001) }), /Use até 2\.000 caracteres na nota\./);
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: '', image: { ...picture(), dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(900_000) } }), /grande demais/);
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: '', image: { ...picture(), dataUrl: 'https://exemplo.com/figura.jpg' } }), /grande demais/, 'só imagem guardada no aparelho');
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: '', areas: [] }), /Cubra pelo menos uma parte da figura\./);
  assert.throws(() => figures.figureFlashcard({ ...input, prompt: '', areas: [area(0.9, 0.1, 0.3, 0.1)] }), /saiu da figura/);
  const owned = [area(0.1, 0.1)], copied = figures.figureFlashcard({ ...input, prompt: '', areas: owned });
  owned[0].x = 0.7; assert.equal(copied.figure.areas[0].x, 0.1, 'o cartão guarda a própria cópia das partes');
  assert.equal(types.validateFlashcardContent({ ...card, imageUrl: null }), 'A imagem desta figura não pôde ser lida.');
  assert.equal(types.validateFlashcardContent({ ...card, figure: { ...card.figure, areas: [] } }), 'Cubra pelo menos uma parte da figura.');
  assert.equal(types.validateFlashcardContent({ ...card, figure: { ...card.figure, width: 9000 } }), 'Cubra pelo menos uma parte da figura.');
  assert.equal(types.validFlashcardFigure({ ...card.figure, page: 0 }), false);
  assert.equal(types.validFlashcardFigure({ ...card.figure, page: null }), true, 'imagem sem página conhecida ainda é figura');
  assert.equal(types.isFigureImage('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(types.isFigureImage('data:image/svg+xml;base64,PHN2Zz4='), false);

  // ---- Domínio: limites por aparelho e resposta do visualizador ----------------------------------------------------------------
  assert.deepEqual(figures.figureUsage({ cards: [card, { ...card, id: 'q', kind: 'question', imageUrl: jpeg('B', 500) }] }), { cards: 1, chars: card.imageUrl.length }, 'só figuras contam');
  const many = Array.from({ length: 40 }, (_, index) => ({ ...card, id: `f${index}` }));
  assert.equal(figures.figureLimitMessage({ cards: many.slice(1) }), null);
  assert.equal(figures.figureLimitMessage({ cards: many }), 'Você já tem 40 cartões de figura neste aparelho. Exclua algum para criar outro.');
  assert.match(figures.figureLimitMessage({ cards: [card] }, 12_000_000), /já ocupam todo o espaço reservado a elas/);
  assert.deepEqual(pdf.readPdfFigureImage(jpeg()), null, 'texto solto não é resposta');
  assert.deepEqual(pdf.readPdfFigureImage({ dataUrl: jpeg(), width: 640, height: 480 }), { dataUrl: jpeg(), width: 640, height: 480 });
  for (const bad of [{ dataUrl: 'data:image/png;base64,AAAA', width: 1, height: 1 }, { dataUrl: jpeg(), width: 0, height: 1 }, { dataUrl: jpeg(), width: 1.5, height: 1 }, { dataUrl: jpeg(), width: 1, height: 9000 }, null, 'x'])
    assert.equal(pdf.readPdfFigureImage(bad), null, `recusa ${JSON.stringify(bad)?.slice(0, 40)}`);
  assert.equal(pdf.readPdfFigureImage({ dataUrl: jpeg('A', 200), width: 1, height: 1 }, 100), null, 'maior que o pedido');
  assert.equal(answers.sessionCopy(card, 's').imageUrl, null, 'a cópia da sessão não repete a imagem');
  assert.equal(answers.sessionCopy({ ...card, kind: 'question', imageUrl: jpeg('B') }, 's').imageUrl, jpeg('B'), 'imagem anexada a outro tipo continua na cópia');

  // ---- Repositório real: a imagem fica uma vez no estudo e volta em toda sessão --------------------------------------------------
  {
    const repository = flashcardsForUser(A), key = `${FLASHCARD_STORAGE_KEY}:${A}`, url = jpeg('Q', 300), stored = () => storage.get(key).split(url).length - 1;
    const deck = passage.newBookDeck(book, 'deck-fig', 0), figure = figureCard({ image: { dataUrl: url, width: 800, height: 400 }, note: 'Rio Paraná' });
    const question = { ...figure, id: 'q-1', kind: 'question', title: undefined, statement: 'Capital do Paraná?', explanation: 'Curitiba', front: 'Capital do Paraná?', back: 'Curitiba', imageUrl: null, figure: undefined, tags: [] };
    await repository.createDeck(deck); await repository.createCards([figure, question]);
    assert.equal(stored(), 1);
    let session = await repository.studySession('deck-fig');
    assert.equal(session.cards.find(value => value.id === 'fig-1').imageUrl, url, 'a sessão entrega a figura com a imagem'); assert.equal(stored(), 1, 'e não a grava de novo');
    const today = await repository.todaySession({ now: 10 });
    assert.equal(today.cards.find(value => value.id === 'fig-1')?.imageUrl, url, 'Hoje também'); assert.equal(stored(), 1);
    // A sessão segue a ordem dela: responde o que vier antes da figura.
    for (let current = session.cards[session.index]; current.id !== 'fig-1'; current = session.cards[session.index]) {
      session = await repository.answerStudy(session.id, current.id, { kind: 'self', rating: 3 }); session = await repository.advanceStudy(session.id, current.id);
    }
    session = await repository.answerStudy(session.id, 'fig-1', { kind: 'self', rating: 3 });
    assert.equal(session.cards.find(value => value.id === 'fig-1').imageUrl, url); assert.equal(stored(), 1);
    session = await repository.advanceStudy(session.id, 'fig-1');
    assert.equal(session.cards.find(value => value.id === 'fig-1').imageUrl, url); assert.equal(stored(), 1, 'uma vez só depois de responder e avançar');
    const again = await repository.studySession('deck-fig');
    assert.equal(again.cards.find(value => value.id === 'fig-1').imageUrl, url, 'retomar a sessão também');
    // Planilha e texto: a figura fica no aparelho; a exportação conta quantas ficaram.
    assert.equal(csv.deckCsv([question, figure]), csv.deckCsv([question]));
    assert.equal(csv.deckPlainText([question, figure]), csv.deckPlainText([question]));
    assert.equal(csv.fileKind(figure), null); assert.equal(csv.fileKind(question), 'question');
    const sheet = csv.parseDeckFile(`${csv.DECK_CSV_COLUMNS.join(';')}\r\nFigura;;O que está coberto?;Nota;;;;;;;\r\n`);
    assert.equal(sheet.cards.length, 0); assert.match(sheet.rejected[0].reason, /Tipo desconhecido: Figura\./, 'planilha não cria figura sem imagem');
    await assert.rejects(transfer.exportDeck(deck, [figure], 'csv'), /Cartões de figura não vão em arquivo: a imagem fica neste aparelho\./);
    assert.equal(files.length, 0, 'nada salvo');
    assert.equal(await transfer.exportDeck(deck, [question, figure, { ...figure, id: 'fig-2' }], 'csv'), '1 flashcard exportado; 2 cartões de figura ficaram só neste aparelho. Desenhos, imagens e datas de revisão não vão no arquivo.');
    assert.equal(await transfer.exportDeck(deck, [question, figure], 'txt'), '1 flashcard exportado; 1 cartão de figura ficou só neste aparelho. Desenhos, imagens e datas de revisão não vão no arquivo.');
    assert.ok(files.every(([, , content]) => !content.includes(url)), 'a imagem não vai para o arquivo');
  }

  // ---- Pedido ao visualizador: um por vez, resposta velha ignorada, prazo e saída da tela ----------------------------------------
  {
    let hook, probe; const Probe = () => { hook = usePdfFigure(40); return null; };
    await act(async () => { probe = create(h(Probe)); });
    let first, second, third, fourth;
    await act(async () => { first = hook.render(3, null, pdf.PDF_FIGURE_PREVIEW); });
    assert.deepEqual(hook.request, { id: 1, page: 3, region: null, maxSide: 1400, maxChars: 3_000_000 });
    await act(async () => { second = hook.render(3, area(0.1, 0.1, 0.5, 0.5), pdf.PDF_FIGURE_CARD); });
    assert.equal(await first, null, 'um pedido novo encerra o anterior');
    assert.deepEqual([hook.request.id, hook.request.maxSide, hook.request.maxChars], [2, 1280, 900_000]);
    await act(async () => hook.onFigure(1, picture()));
    assert.equal(hook.request.id, 2, 'a resposta velha não encerra o pedido atual');
    const answer = picture(400, 300);
    await act(async () => hook.onFigure(2, answer));
    assert.strictEqual(await second, answer); assert.equal(hook.request, null);
    await act(async () => { third = hook.render(1, null, pdf.PDF_FIGURE_PREVIEW); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 80)); });
    assert.equal(await third, null, 'sem resposta no prazo, desiste'); assert.equal(hook.request, null);
    await act(async () => { fourth = hook.render(1, null, pdf.PDF_FIGURE_PREVIEW); });
    await act(async () => probe.unmount());
    assert.equal(await fourth, null, 'sair da tela encerra o pedido');
  }

  // ---- A figura coberta e revelada ---------------------------------------------------------------------------------------------
  {
    const figure = { width: 800, height: 400, page: 7, areas: [area(0.1, 0.1), area(0.5, 0.5, 0.01, 0.01)] };
    let view; await act(async () => { view = create(h(FigureView, { uri: null, figure, mode: 'cover' })); });
    assert.match(words(view.root), /A imagem desta figura não está neste aparelho\./, 'sem imagem, explica');
    await act(async () => view.update(h(FigureView, { uri: jpeg(), figure, mode: 'cover', maxHeight: 100 })));
    const image = () => view.root.findAll(node => node.type === 'View' && node.props.accessibilityRole === 'image')[0];
    assert.equal(image(), undefined, 'antes de medir a largura, nada');
    await act(async () => view.root.findAll(node => node.type === 'View' && node.props.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: 358.7 } } }));
    assert.equal(image().props.accessibilityLabel, 'Figura da página 7 com 2 partes cobertas');
    assert.deepEqual([flat(image().props.style).width, flat(image().props.style).height], [200, 100], 'cabe na altura pedida, sem distorcer');
    const boxes = () => view.root.findAll(node => node.type === 'View' && flat(node.props.style).position === 'absolute').map(node => ({ style: flat(node.props.style), label: textOf(node) }));
    assert.deepEqual(boxes().map(box => [box.style.left, box.style.top, box.style.width, box.style.height, box.style.backgroundColor, box.label]),
      [[20, 10, 40, 20, '#2E4A62', '1'], [100, 50, 2, 1, '#2E4A62', '']], 'partes opacas; número só onde cabe');
    await act(async () => view.update(h(FigureView, { uri: jpeg(), figure, mode: 'reveal', maxHeight: 100 })));
    assert.equal(image().props.accessibilityLabel, 'Figura da página 7 com as partes reveladas');
    // O número fica fora da parte: dentro, escondia o começo da resposta (17/12/2026). Sem lugar acima, vai para baixo.
    assert.deepEqual(boxes().map(box => [box.style.left, box.style.top, box.style.width, box.style.height, box.style.backgroundColor, box.style.borderColor, box.style.borderWidth, box.label]),
      [[20, 10, 40, 20, undefined, '#D99A00', 3, ''], [100, 50, 2, 1, undefined, '#D99A00', 3, ''], [20, 30, 22, 18, '#D99A00', undefined, undefined, '1'], [100, 32, 22, 18, '#D99A00', undefined, undefined, '2']],
      'no verso, só o contorno; cada número fora da sua parte, também o da parte pequena');
    await act(async () => view.update(h(FigureView, { uri: jpeg(), figure: { ...figure, page: null, areas: [area(0.1, 0.1)] }, mode: 'cover', maxHeight: 100 })));
    assert.equal(image().props.accessibilityLabel, 'Figura com uma parte coberta');
    await act(async () => view.unmount());
  }

  // ---- Estudo: frente com a pergunta e as partes cobertas; verso com as partes e a nota ------------------------------------------
  {
    const studied = figureCard({ prompt: 'Quais rios estão cobertos?', note: 'Paraná e Iguaçu' });
    let tree; await act(async () => { tree = create(h(FlashcardCardView, { card: studied, isFlipped: false, evaluation: null, palette, onOpenSource: no })); });
    const shown = () => tree.root.findAllByType(FigureView).map(node => [node.props.mode, node.props.uri, node.props.figure]);
    assert.deepEqual(shown(), [['cover', studied.imageUrl, studied.figure]]);
    assert.match(words(tree.root), /Quais rios estão cobertos\?/); assert.doesNotMatch(words(tree.root), /Paraná e Iguaçu/, 'a nota não aparece na frente');
    assert.match(words(tree.root), /Figura da página 7/);
    await act(async () => tree.update(h(FlashcardCardView, { card: studied, isFlipped: true, evaluation: null, palette, onOpenSource: no })));
    assert.deepEqual(shown(), [['reveal', studied.imageUrl, studied.figure]], 'o verso mostra a mesma figura, revelada');
    assert.match(words(tree.root), /Paraná e Iguaçu/); assert.match(words(tree.root), /Quais rios estão cobertos\?/);
    await act(async () => tree.unmount());
  }

  // ---- Editar o cartão: muda pergunta e nota; a figura e as partes ficam -------------------------------------------------------
  {
    const original = figureCard({ prompt: 'Quais rios?', note: 'Nota' }), deck = passage.newBookDeck(book, 'deck-fig', 0), saved = []; let closed = 0, tree;
    await act(async () => { tree = create(h(FlashcardCreateModal, { visible: true, decks: [deck], initialCard: original, onClose: () => closed++, onSave: async value => { saved.push(value); }, palette })); });
    await settle();
    const text = words(tree.root);
    assert.doesNotMatch(text, /Tipo de flashcard/, 'a figura não troca de tipo'); assert.doesNotMatch(text, /Imagem ou desenho \(opcional\)/);
    assert.match(text, /As partes cobertas são escolhidas no leitor do PDF/); assert.match(text, /Pergunta \(opcional\)/);
    assert.deepEqual(tree.root.findAllByType(FigureView).map(node => [node.props.mode, node.props.uri, node.props.figure]), [['cover', original.imageUrl, original.figure]]);
    const field = label => tree.root.findAll(node => node.type === 'TextInput' && node.props.accessibilityLabel === label)[0];
    await act(async () => field('Pergunta').props.onChangeText('  '));
    await act(async () => field('Explicação').props.onChangeText('Bacia do Paraná'));
    await press(tree.root, 'Salvar');
    assert.equal(saved.length, 1, 'salvou'); assert.equal(closed, 1);
    const [value] = saved;
    assert.deepEqual([value.id, value.kind, value.statement, value.front, value.explanation, value.title], ['fig-1', 'occlusion', figures.FIGURE_DEFAULT_PROMPT, figures.FIGURE_DEFAULT_PROMPT, 'Bacia do Paraná', 'Figura da página 7'], 'pergunta vazia volta à padrão');
    assert.deepEqual([value.imageUrl, value.figure, value.source], [original.imageUrl, original.figure, original.source], 'imagem, partes e página continuam');
    assert.equal(types.validateFlashcardContent(value), null);
    await act(async () => tree.unmount());
  }

  // ---- Editor de figura completo ---------------------------------------------------------------------------------------------
  const calls = []; let reply = () => null;
  const render = (page, region, size) => { calls.push({ page, region, size }); return Promise.resolve(reply(page, region, size)); };
  const done = []; let closed = 0;
  const mount = async (props = {}) => {
    let tree; await act(async () => { tree = create(h(FigureCardComposer, { book, page: 4, totalPages: 9, render, onClose: () => { closed++; }, onDone: message => done.push(message), ...props })); });
    await settle(); return tree;
  };
  const surface = root => root.findAll(node => node.type === 'View' && typeof node.props.onPanResponderRelease === 'function')[0];
  const measure = root => act(async () => root.findAll(node => node.type === 'View' && typeof node.props.onLayout === 'function')[0].props.onLayout({ nativeEvent: { layout: { width: 390 } } }));
  const drag = async (root, [x0, y0], [x1, y1]) => {
    const target = surface(root); assert.ok(target, 'superfície de desenho');
    await act(async () => target.props.onPanResponderGrant({ nativeEvent: { locationX: x0, locationY: y0 } }));
    await act(async () => surface(root).props.onPanResponderMove({}, { dx: x1 - x0, dy: y1 - y0 }));
    await act(async () => surface(root).props.onPanResponderRelease({}, { dx: x1 - x0, dy: y1 - y0 }));
  };
  const alert = root => root.findAll(node => node.type === 'Text' && node.props.accessibilityRole === 'alert').map(textOf).join('\n');

  {
    auth.user = { id: B }; reply = (page, region) => region ? picture(640, 480, 'C') : picture(800, 600, 'P');
    const tree = await mount();
    assert.deepEqual(calls.map(call => [call.page, call.region, call.size]), [[4, null, pdf.PDF_FIGURE_PREVIEW]], 'desenha a página do leitor');
    assert.match(words(tree.root), /1 de 3 · Recorte a figura · Página 4/);
    assert.equal(surface(tree.root), undefined, 'antes de medir a largura, não desenha');
    await measure(tree.root);
    const crop = surface(tree.root);
    assert.equal(crop.props.accessibilityLabel, 'Página 4. Arraste para recortar a figura.');
    assert.deepEqual([flat(crop.props.style).width, flat(crop.props.style).height], [358, 268], 'largura da tela menos as margens; proporção da página');
    await drag(tree.root, [35.8, 26.8], [214.8, 160.8]);
    assert.ok(button(tree.root, 'Avançar com o recorte'), 'recorte marcado'); assert.ok(button(tree.root, 'Desfazer o recorte'));
    await press(tree.root, 'Avançar com o recorte');
    assert.deepEqual(calls.slice(1).map(call => [call.page, call.region, call.size]), [[4, { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, pdf.PDF_FIGURE_CARD]], 'o recorte em resolução própria');
    assert.match(words(tree.root), /2 de 3 · Cubra as partes · Página 4/);
    assert.equal(button(tree.root, 'Avançar').props.disabled, true, 'sem parte coberta, não avança');
    assert.match(words(tree.root), /Nenhuma parte coberta ainda/);
    await drag(tree.root, [50, 50], [52, 51]);
    assert.match(words(tree.root), /Nenhuma parte coberta ainda/, 'um toque não cobre nada');
    for (let i = 0; i < 20; i++) await drag(tree.root, [10 + i * 15, 10], [22 + i * 15, 22]);
    assert.equal(surface(tree.root).props.accessibilityLabel, 'Figura recortada. 20 partes cobertas. Arraste para cobrir outra.');
    await drag(tree.root, [40, 120], [90, 170]);
    assert.equal(alert(tree.root), 'Cubra até 20 partes numa figura.', 'a 21ª parte vira aviso, e a tela continua');
    assert.match(words(tree.root), /20 partes cobertas/);
    await press(tree.root, 'Desfazer a última parte');
    assert.equal(alert(tree.root), '', 'desfazer limpa o aviso'); assert.match(words(tree.root), /19 partes cobertas/);
    await press(tree.root, 'Voltar ao recorte');
    assert.equal(surface(tree.root).props.accessibilityLabel, 'Página 4. Arraste para recortar a figura.');
    await press(tree.root, 'Avançar com o recorte');
    assert.equal(calls.length, 2, 'o mesmo recorte não é desenhado de novo'); assert.match(words(tree.root), /19 partes cobertas/, 'as partes continuam');
    await press(tree.root, 'Avançar');
    assert.match(words(tree.root), /3 de 3 · Pergunta e nota · Página 4/);
    assert.equal(surface(tree.root), undefined, 'a área de desenho sai, o teclado não espreme a figura');
    const preview = tree.root.findByType(FigureView).props;
    assert.deepEqual([preview.mode, preview.uri, preview.figure.width, preview.figure.height, preview.figure.page, preview.figure.areas.length], ['cover', jpeg('C'), 640, 480, 4, 19]);
    assert.match(words(tree.root), /Vai para o deck “Grifos: Atlas escolar”, neste aparelho\./);
    const field = label => tree.root.findAll(node => node.type === 'TextInput' && node.props.accessibilityLabel === label)[0];
    assert.equal(field('Pergunta (opcional)').props.maxLength, 240); assert.equal(field('Nota (opcional)').props.maxLength, 2000);
    await act(async () => field('Pergunta (opcional)').props.onChangeText('  Quais   rios  ficaram cobertos? '));
    await act(async () => field('Nota (opcional)').props.onChangeText('Bacia do Paraná '));
    // O deck nasce, mas o cartão não cabe: o aviso explica e a nova tentativa não duplica nada.
    failWrite = value => value.includes('"kind":"occlusion"');
    await press(tree.root, 'Salvar cartão');
    assert.equal(alert(tree.root), 'O armazenamento do aparelho está cheio ou indisponível. Libere espaço e tente de novo.');
    assert.deepEqual([done.length, closed], [0, 0], 'continua aberto, com o que foi feito');
    failWrite = null;
    await press(tree.root, 'Salvar cartão');
    assert.deepEqual(done, ['Cartão de figura criado no deck “Grifos: Atlas escolar”.']); assert.equal(closed, 1);
    const snapshot = JSON.parse(storage.get(`${FLASHCARD_STORAGE_KEY}:${B}`));
    assert.deepEqual(snapshot.decks.map(deck => [deck.title, deck.category, deck.bookIds]), [['Grifos: Atlas escolar', 'Grifos', ['book-1']]], 'um deck do livro');
    assert.equal(snapshot.cards.length, 1, 'um cartão, sem repetição');
    const [saved] = snapshot.cards;
    assert.deepEqual([saved.kind, saved.deckId, saved.statement, saved.explanation, saved.imageUrl, saved.figure.page, saved.figure.areas.length, saved.source.bookId, saved.source.sourcePage],
      ['occlusion', snapshot.decks[0].id, 'Quais rios ficaram cobertos?', 'Bacia do Paraná', jpeg('C'), 4, 19, 'book-1', 4]);
    assert.equal(types.validateFlashcardContent(saved), null);
    await act(async () => tree.unmount());
  }

  {
    // Outra página, desenho que falha e "Tentar de novo"; cancelar pergunta antes de perder as partes.
    calls.length = 0; done.length = 0; closed = 0; let failPage = true;
    reply = (page, region) => page === 2 && failPage && !region ? (failPage = false, null) : picture(600, 800, 'R');
    const tree = await mount({ page: 1, totalPages: 2 });
    await measure(tree.root);
    assert.equal(button(tree.root, 'Página anterior').props.disabled, true, 'não há página antes da primeira');
    await press(tree.root, 'Próxima página');
    assert.equal(button(tree.root, 'Próxima página').props.disabled, true, 'nem depois da última');
    assert.equal(alert(tree.root), 'Não foi possível desenhar esta página. Volte à leitura e tente de novo.');
    assert.equal(button(tree.root, 'Avançar com a página inteira').props.disabled, true);
    await press(tree.root, 'Tentar de novo');
    assert.deepEqual(calls.map(call => call.page), [1, 2, 2]); assert.equal(alert(tree.root), '');
    assert.deepEqual([flat(surface(tree.root).props.style).width, flat(surface(tree.root).props.style).height], [316, 422], 'página em pé cabe na metade da altura');
    await press(tree.root, 'Avançar com a página inteira');
    assert.deepEqual([calls[3].page, calls[3].region, calls[3].size], [2, null, pdf.PDF_FIGURE_CARD], 'sem recorte, a página inteira');
    assert.match(words(tree.root), /2 de 3 · Cubra as partes · Página 2/);
    await drag(tree.root, [20, 20], [120, 90]);
    await press(tree.root, 'Cancelar');
    assert.match(words(tree.root), /Descartar este cartão de figura\?/); assert.equal(closed, 0, 'nada sai antes da resposta');
    await press(tree.root, 'Continuar editando');
    assert.doesNotMatch(words(tree.root), /Descartar este cartão de figura\?/); assert.match(words(tree.root), /1 parte coberta/);
    await press(tree.root, 'Fechar o cartão de figura');
    assert.match(words(tree.root), /Descartar este cartão de figura\?/);
    await press(tree.root, 'Descartar');
    assert.deepEqual([closed, done.length], [1, 0]);
    await act(async () => tree.unmount());
  }

  {
    // Enquanto a página é desenhada, dá para cancelar; nada fica pela metade.
    closed = 0; done.length = 0;
    const tree = await mount({ render: () => new Promise(no) });
    await measure(tree.root);
    assert.match(words(tree.root), /Desenhando a página 4…/);
    assert.equal(button(tree.root, 'Avançar com a página inteira').props.disabled, true);
    await press(tree.root, 'Cancelar');
    assert.deepEqual([closed, done.length], [1, 0]);
    await act(async () => tree.unmount());
  }

  {
    // Limite de figuras do aparelho e conta sem flashcards: explica e não abre.
    auth.user = { id: C }; closed = 0; done.length = 0;
    const repository = flashcardsForUser(C);
    await repository.createDeck(passage.newBookDeck(book, 'deck-c', 0));
    await repository.createCards(Array.from({ length: 40 }, (_, index) => figureCard({ id: `c-${index}`, deckId: 'deck-c' })));
    let tree = await mount();
    assert.deepEqual([done, closed], [['Você já tem 40 cartões de figura neste aparelho. Exclua algum para criar outro.'], 1]);
    await act(async () => tree.unmount());
    auth.allowed = false; closed = 0; done.length = 0;
    tree = await mount();
    assert.deepEqual([done, closed], [['Flashcards não estão disponíveis para esta conta.'], 1]);
    await act(async () => tree.unmount());
    auth.allowed = true;
  }

  console.log('PASS figure occlusion: recorte e partes (arraste para trás, corte na borda, toque ignorado, 20 partes), cartão validado com página de origem, limite de 40 figuras e de espaço, imagem gravada uma vez e devolvida em Hoje, sessão, resposta e avanço, planilha/texto sem figuras com a contagem, pedido ao visualizador um por vez com prazo, figura coberta/revelada (número de cada parte fora dela no verso e no editor), edição mantém a figura e o editor completo (recorte, partes, aviso da 21ª, falha ao salvar sem duplicar, outra página, nova tentativa, descarte).');
})().catch(error => { console.error(error); process.exit(1); });
