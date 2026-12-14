// Fórmulas na Leitura Livre do site (14/12/2026): só a fórmula em linha própria e com partes em mais de uma altura vira recorte. Na dúvida, o texto
// fica. O recorte desenhado, no navegador de verdade, está em `npm run test:pdf:compat:web`.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const resolve = Module._resolveFilename; Module._resolveFilename = function (name, ...rest) { return resolve.call(this, name.startsWith('@/') ? path.resolve(__dirname, '..', name.slice(2)) : name, ...rest); };
const M = require('../src/presentation/components/pdfReflowFormulas.ts'), I = require('../src/presentation/components/pdfReflowImages.ts'), F = require('../src/presentation/components/pdfReflowFigures.ts');
const { buildPdfReflowDocument, toStoredReflowChapters } = require('../src/data/local/PdfReflowDocumentBuilder.ts'), { buildPdfReflowPreviewAsync } = require('../src/data/local/pdfReflowPreview.ts'), { formulasPdf, SENTENCES } = require('./pdf-formulas-fixture.cjs');
const PAGE = { width: 595, height: 842 };

(async () => {
  assert.deepEqual(['ABCDEF+CMMI10', 'CMSY10', 'CMEX10', 'CambriaMath', 'Symbol', 'MT-Extra', 'CMR10', 'TimesNewRoman', 'Georgia', undefined].map(M.mathFont), ['letters', 'letters', 'large', 'letters', 'letters', 'large', null, null, null, null]);
  assert.equal(I.fontStyle({ name: 'ABCDEF+CMMI10' }).math, 'letters'); assert.ok(!('math' in I.fontStyle({ name: 'Georgia-Bold' })));

  const item = (text, x, y, height = 12, fontName = 'f', width = text.length * height * 0.5) => ({ text, direction: 'ltr', x, y, width, height, fontName, hasEOL: false });
  const line = (n, text = 'Uma linha comum do livro, com palavras que enchem a largura inteira.') => item(text, 70, 760 - n * 16, 12, 'f', 455);

  // O PDF fictício inteiro, lido pelo pdf.js.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(await formulasPdf()), verbosity: 0 }).promise, page = await doc.getPage(1);
  const raw = (await page.getTextContent()).items.filter(item => typeof item.str === 'string' && item.transform), operators = await page.getOperatorList(), view = page.getViewport({ scale: 1 }), fonts = new Map();
  await I.readFontStyles(page, raw, fonts); const items = I.placeText(raw, view, fonts), rules = F.readDrawings(operators.fnArray, operators.argsArray, pdfjs.OPS, view.transform, view).drawings.filter(drawing => drawing.kind === 'rule').map(drawing => drawing.bounds);
  const found = M.findFormulas(items, rules, name => fonts.get(name)?.math ?? null, view); assert.equal(found.length, 3, 'raízes, soma e índices; "a + b = c" fica como texto');
  const [roots, sum, indexes] = found.map(formula => M.formulaText(formula.items)); assert.match(roots, /√/); assert.match(roots, /4ac/); assert.match(roots, /2a/); assert.match(roots, /\(3\.1\)/); assert.match(sum, /∑/); assert.match(sum, /i = 1/); assert.match(indexes, /y.*k/);
  const end = Math.max(...found[0].items.filter(item => item.text !== '(3.1)').map(item => item.x + item.width), ...rules.filter(rule => rule.y < 170).map(rule => rule.x + rule.width));
  assert.ok(found[0].gap && found[0].gap.x > end + 5 && found[0].gap.x + found[0].gap.width < 497, 'a faixa vazia antes do número sai do recorte, sem tocar nas letras'); assert.ok(!found[1].gap && !found[2].gap);
  for (const { bounds, items: inside } of found) for (const item of items) if (item.text.trim()) {
    const base = PAGE.height - item.y, within = item.x >= bounds.x && base - item.height * 0.7 >= bounds.y && base <= bounds.y + bounds.height && item.x + item.width <= bounds.x + bounds.width;
    assert.equal(within, inside.includes(item), `o recorte tem só a fórmula, inteira: "${item.text}"`);
  }

  // No livro: a fórmula fica no meio da frase (o resto das imagens espera o parágrafo acabar), com qualquer altura, e as letras não se repetem.
  const pages = () => [{ pageNumber: 1, pageWidth: 595, pageHeight: 842, textItems: items.filter(item => !found.some(formula => formula.items.includes(item))), images: found.map((formula, n) => ({ src: `data:image/jpeg;base64,${n}`, ...formula.bounds, height: n === 2 ? 16 : formula.bounds.height, width: formula.bounds.width - (formula.gap?.width ?? 0), formula: true, alt: `Fórmula: ${M.formulaText(formula.items)}` })) }];
  const built = buildPdfReflowDocument(pages(), 1), blocks = built.chapters.flatMap(chapter => chapter.blocks), S = SENTENCES;
  assert.deepEqual(blocks.map(block => block.type === 'image' ? block.presentation : block.text), [S.first, 'formula', S.second, 'formula', S.third, 'a + b = c', S.fourth, 'formula', S.fifth]);
  assert.ok(!/\.$/.test(S.first), 'a primeira frase está aberta: é o caso que saía do lugar');
  // A frase aberta numa página continua depois da fórmula que abre a outra.
  const open = [{ pageNumber: 1, pageWidth: 595, pageHeight: 842, images: [], textItems: [7, 6, 5].map(n => line(n, 'Uma frase que começa aqui e continua na outra página, onde a conta')).reverse() }, { pageNumber: 2, pageWidth: 595, pageHeight: 842, images: [{ src: 'f', x: 250, y: 70, width: 80, height: 18, formula: true, alt: 'Fórmula: x' }], textItems: [line(3, 'mostra o resultado que a frase anunciou antes de mudar de página.')] }];
  assert.deepEqual(buildPdfReflowDocument(open, 2).chapters.flatMap(chapter => chapter.blocks).map(block => block.type === 'image' ? 'formula' : block.text.slice(0, 8)), ['Uma fras', 'formula', 'mostra o']);
  const html = toStoredReflowChapters('x', built).map(chapter => chapter.html).join(''); assert.equal(html.match(/<figure class="pdf-reflow-formula"><img [^>]*alt="Fórmula: /g).length, 3);
  const prose = [{ pageNumber: 2, pageWidth: 595, pageHeight: 842, images: [{ src: 'foto', x: 70, y: 100, width: 200, height: 100 }], textItems: Array.from({ length: 30 }, (_, n) => ({ text: `Linha comum número ${n} com palavras para a prévia do livro ser aceita.`, direction: 'ltr', x: 70, y: 700 - n * 16, width: 400, height: 12, fontName: 'f', hasEOL: true })) }];
  const preview = await buildPdfReflowPreviewAsync([...pages(), ...prose], new AbortController().signal); assert.equal(preview.blocks.filter(block => block.text.startsWith('Fórmula: ')).length, 3, 'na prévia, sem imagens, as letras aparecem'); assert.equal(preview.blocks[1].text.startsWith('Fórmula: '), true);
  const repeated = [1, 2, 3].map(pageNumber => ({ pageNumber, pageWidth: 595, pageHeight: 842, textItems: [], images: [{ src: 'f', x: 200, y: 20, width: 90, height: 30, formula: true }] })); I.keepFirstRepeated(repeated); assert.ok(repeated.every(entry => entry.images.length === 1), 'uma fórmula no alto da página não é logotipo');

  // Falha ao desenhar a página: nenhuma letra sai do texto.
  global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,AAAA' }) };
  const draw = render => I.extractPagePictures({ render, getViewport: () => view, objs: page.objs, commonObjs: page.commonObjs }, operators.fnArray, operators.argsArray, items, view, { OPS: pdfjs.OPS, ImageKind: pdfjs.ImageKind }, I.createPictureStore(), fonts);
  const broken = await draw(() => ({ promise: Promise.reject(Error('sem memória')) })); assert.deepEqual(broken, { images: [], textItems: items });
  const fine = await draw(() => ({ promise: Promise.resolve() })); assert.equal(fine.images.filter(image => image.formula).length, 3); assert.equal(fine.textItems.length + found.reduce((total, formula) => total + formula.items.length, 0), items.length, 'cada letra está no texto ou na descrição, uma vez');

  // Regras, com linhas escritas à mão.
  const math = name => (name === 'math' ? 'letters' : name === 'ex' ? 'large' : null);
  const count = (list, bars = []) => M.findFormulas(list, bars, math, PAGE).length, fraction = (x, y) => [item('v =', x - 24, y), item('d', x + 4, y + 8), item('t', x + 4, y - 9)], rule = (x, y, width = 16) => ({ x, y: 842 - y - 3, width, height: 0.6 });
  const above = [0, 1, 2].map(n => line(n)), below = [0, 1, 2].map(n => line(n + 6)), middle = 760 - 4 * 16 + 4;
  assert.equal(count([...above, ...fraction(290, middle), ...below], [rule(290, middle)]), 1, 'fração');
  assert.equal(count([...above, ...fraction(290, middle), ...below]), 1, 'sem o traço, as letras em duas alturas bastam');
  assert.equal(count([...above, item('v = d + t', 270, middle), ...below]), 0, 'conta numa linha só');
  assert.equal(count([...above, item('v = d + t', 270, middle), ...below], [rule(270, middle - 5, 54)]), 0, 'conta sublinhada');
  assert.equal(count([...above, item('E = mc', 270, middle), item('2', 306, middle + 5, 8), ...below]), 0, 'número elevado, que o texto já mostra');
  assert.equal(count([...above, item('y = x', 270, middle), item('2', 300, middle - 3, 8), ...below]), 1, 'número rebaixado, que o texto não mostra');
  assert.equal(count([...above, item('y = x', 270, middle), item('n', 300, middle + 5, 8), ...below]), 1, 'letra elevada');
  assert.equal(count([...above, item('onde a velocidade média = espaço', 200, middle), item('n', 392, middle - 3, 8), ...below]), 0, 'frase com índice');
  assert.equal(count([...above, item('y = sen x + cos', 240, middle), item('n', 330, middle - 3, 8), ...below]), 1, 'nome de função não é palavra');
  // O fim de um parágrafo, encostado na margem e com o espaço de sempre; e a mesma conta, afastada do texto.
  const tail = y => [item('x', 70, y), item('1', 77, y - 3, 8), item('= 3.', 86, y)];
  assert.equal(count([...above, ...tail(760 - 48), ...[4, 5, 6].map(n => line(n))]), 0, 'fim de parágrafo'); assert.equal(count([...above, ...tail(middle - 4), ...below]), 1, 'na margem, mas afastada');
  assert.equal(count([...above, item('x', 200, middle, 12, 'math'), item('∑', 230, middle + 6, 12, 'ex'), item('n', 250, middle, 12, 'math'), ...below]), 1, 'sinal grande do LaTeX'); assert.equal(count([...above, ...below]), 0);
  const [integral] = M.findFormulas([...above, item('∫', 262, middle), item('0', 267, middle - 11.9, 8.8, 'math'), item('∞', 271, middle + 13.6, 8.8, 'math'), item('x = 1', 281, middle), ...below], [], math, PAGE); assert.equal(integral.items.length, 4, 'os limites de uma integral, acima e abaixo da linha');
  // No LaTeX, a letra do ∑ pode sair como "X", pendurada abaixo da linha de base: o limite de baixo e o próprio sinal entram no recorte.
  const [latex] = M.findFormulas([...above, item('X', 230, middle + 9, 12, 'ex'), item('i', 232, middle - 13, 8, 'math'), item('x', 250, middle, 12, 'math'), ...below], [], math, PAGE); assert.equal(latex.items.length, 3); assert.ok(latex.bounds.y + latex.bounds.height >= 842 - middle + 13, 'até o limite de baixo');
  // Contas em linhas seguidas são uma fórmula só; afastadas, são duas.
  const step = y => [item('y = x', 270, y), item('n', 300, y - 3, 8)]; assert.equal(count([...above, ...step(middle), ...step(middle - 18), ...[8, 9].map(n => line(n))]), 1); assert.equal(count([...above, ...step(middle), ...step(middle - 70), ...[12, 13].map(n => line(n))]), 2);
  // Duas colunas: a fórmula de uma não leva o texto da outra.
  const columns = [...Array.from({ length: 20 }, (_, n) => (n > 7 && n < 13 ? null : item('Texto da coluna da esquerda aqui.', 50, 760 - n * 16, 12, 'f', 230))), ...Array.from({ length: 20 }, (_, n) => item('Texto da coluna da direita aqui.', 310, 760 - n * 16, 12, 'f', 230))].filter(Boolean), y = 760 - 160 + 4;
  const [side, ...others] = M.findFormulas([...columns, ...fraction(160, y)], [rule(160, y)], math, PAGE); assert.ok(side && others.length === 0 && side.bounds.x + side.bounds.width < 300, 'coluna da esquerda'); assert.equal(side.items.length, 3);
  // Fonte sem tabela de letras: parece conta, mas é texto ilegível, que segue para a checagem de sempre.
  assert.equal(count([...above.map(entry => ({ ...entry, text: '\u0003\u0012 4 = \u0007 ;<' })), ...fraction(290, middle)], [rule(290, middle)]), 0);
  await doc.loadingTask.destroy();
  console.log('PASS Leitura Livre formulas: fraction, sum, root, indexes and matrix rows cropped whole and in place, number kept near, letters moved once to the description and never lost, one-line sums, sentences, paragraph ends, underlines and unreadable text left alone');
})().catch(error => { console.error(error); process.exitCode = 1; });
