// PDF WEB 03 (01/12/2026): imagens da Leitura Livre de PDF no site. Regras puras e conversão com um canvas falso; o site exportado, com o
// navegador de verdade, fica em `npm run test:pdf:compat:web`.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const resolve = Module._resolveFilename; Module._resolveFilename = function (name, ...rest) { return resolve.call(this, name.startsWith('@/') ? path.resolve(__dirname, '..', name.slice(2)) : name, ...rest); };
const I = require('../src/presentation/components/pdfReflowImages.ts'), { createPdfOcrPlan } = require('../src/data/local/pdfOcrPolicy.ts');
const KINDS = { GRAYSCALE_1BPP: 1, RGB_24BPP: 2, RGBA_32BPP: 3 };

(async () => {
  // Cada imagem é pedida à lista certa: "g_" na comum, as outras na da página. Falha ou erro viram "sem imagem", sem espera.
  const calls = [], store = (name, reply) => ({ get(id, callback) { calls.push(`${name}:${id}`); reply(callback); return null; } });
  const page = { objs: store('página', callback => callback({ from: 'página' })), commonObjs: store('comum', callback => setTimeout(() => callback({ from: 'comum' }), 5)) };
  const started = Date.now();
  assert.deepEqual(await I.getPdfImageObject(page, 'img_p0_1'), { from: 'página' });
  assert.deepEqual(await I.getPdfImageObject(page, 'g_d0_img_p1_1'), { from: 'comum' });
  assert.deepEqual(calls, ['página:img_p0_1', 'comum:g_d0_img_p1_1']);
  assert.equal(await I.getPdfImageObject({ ...page, objs: store('página', callback => callback(null)) }, 'img_x'), undefined);
  assert.equal(await I.getPdfImageObject({ ...page, objs: { get() { throw Error('liberada'); } } }, 'img_x'), undefined);
  assert.ok(Date.now() - started < 1000, 'nenhuma espera de 1,5 s');

  // Conversão: bitmap (ImageBitmap e VideoFrame), src e os três tipos de dados, com fundo branco antes do desenho e o bitmap sempre aberto.
  let canvases = [];
  global.document = { createElement: () => { const log = []; const canvas = { width: 0, height: 0, log, getContext: () => ({ set fillStyle(value) { log.push(value); }, fillRect: () => log.push('fundo'), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: image => { canvas.pixels = [...image.data]; }, drawImage: (picture, x, y, w, h) => { if (picture.broken) throw Error('fechada'); log.push(picture.name ?? 'dados', w, h); canvas.drawn = picture.pixels; } }), toDataURL: () => canvas.result ?? 'data:image/jpeg;base64,AAAA' }; canvases.push(canvas); return canvas; } };
  const convert = image => { canvases = []; return I.pdfImageToDataUri(image, KINDS); };
  let closed = 0; const bitmap = { name: 'bitmap', close() { closed++; } };
  assert.equal(convert({ width: 10, height: 5, data: null, bitmap }), 'data:image/jpeg;base64,AAAA');
  assert.deepEqual(canvases[0].log, ['#FFFFFF', 'fundo', 'bitmap', 10, 5]); assert.equal(closed, 0, 'o bitmap é do pdf.js');
  assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0), 'a memória dos canvas é devolvida');
  convert({ width: 2800, height: 700, bitmap }); assert.deepEqual(canvases[0].log.slice(-2), [1400, 350], 'no máximo 1400 de lado');
  assert.ok(convert({ width: 4, height: 4, src: { name: 'src' } })); assert.deepEqual(canvases[0].log, ['#FFFFFF', 'fundo', 'src', 4, 4]);
  for (const [kind, data, pixels] of [[3, [1, 2, 3, 4], [1, 2, 3, 4]], [2, [9, 8, 7], [9, 8, 7, 255]]]) { assert.ok(convert({ width: 1, height: 1, kind, data: Uint8Array.from(data) })); assert.deepEqual(canvases[0].drawn, pixels); }
  assert.ok(convert({ width: 8, height: 1, kind: 1, data: Uint8Array.from([0b10000000]) })); assert.deepEqual([canvases[0].drawn[0], canvases[0].drawn[4]], [0, 255]);
  assert.equal(convert({ width: 10, height: 5, bitmap: { broken: true } }), undefined, 'imagem com problema não impede a leitura');
  assert.ok(canvases.every(canvas => canvas.width === 0), 'com erro, a memória também é devolvida');
  for (const image of [{ width: 0, height: 5, bitmap }, { width: 10, height: 5, data: null }]) assert.equal(convert(image), undefined);
  for (const size of [1, 10]) { assert.equal(convert({ width: size, height: size, data: 'mask_p0_1' }), undefined); assert.equal(canvases.length, 0, 'máscara nem começa a ser desenhada'); }
  const create = document.createElement; document.createElement = () => Object.assign(create(), { result: 'data:,' }); assert.equal(convert({ width: 10, height: 5, bitmap }), undefined, 'conversão vazia não vira imagem'); document.createElement = create;

  // Área: normal, página girada (tela 842x595, caixa 595x842), caixa que não começa no zero e corte fora da página.
  assert.deepEqual(I.pdfImageBounds([200, 0, 0, 100, 50, 600], [0, 0, 595, 842], 842), { x: 50, y: 142, width: 200, height: 100 });
  const rotated = I.pdfImageBounds([200, 0, 0, 100, 50, 700], [0, 0, 595, 842], 595); assert.deepEqual([rotated.width, rotated.height], [200, 100], 'a imagem da página girada não some');
  assert.deepEqual(I.pdfImageBounds([100, 0, 0, 100, 1050, 1000], [1000, 1000, 1100, 1200], 200), { x: 1050, y: -900, width: 50, height: 100 });
  assert.equal(I.pdfImageBounds([100, 0, 0, 100, 900, 0], [0, 0, 595, 842], 842).width, 0);

  // Texto por cima da imagem: some só a que está atrás dele.
  const image = (x, y, width, height, name = 'foto') => ({ name, bounds: { x, y, width, height } }), line = (y, text = 'Uma linha de texto de quarenta letras aqui.', x = 70) => ({ text, x, y });
  const lines = Array.from({ length: 30 }, (_, n) => line(800 - n * 24)), keep = (images, text) => I.withoutTextBackgrounds(images, text, 595, 842).map(item => item.name);
  assert.deepEqual(keep([image(0, 0, 595, 842)], lines), [], 'página digitalizada que já tem texto');
  assert.deepEqual(keep([image(0, 0, 595, 421, 'a'), image(0, 421, 595, 421, 'b')], lines), [], 'digitalizada em faixas');
  assert.deepEqual(keep([image(0, 0, 595, 560)], lines), [], 'foto em dois terços da página, atrás da maior parte do texto');
  assert.deepEqual(keep([image(0, 0, 595, 340)], Array.from({ length: 12 }, (_, n) => line(800 - n * 24))), ['foto'], 'imagem com menos de meia página continua, mesmo com texto por cima');
  assert.deepEqual(keep([image(0, 0, 595, 842)], [line(400, 'Fim do capítulo, com poucas letras.')]), [], 'página digitalizada quase vazia');
  assert.deepEqual(keep([image(0, 0, 595, 842)], []), ['foto'], 'capa sem texto');
  assert.deepEqual(keep([image(0, 0, 595, 842)], [line(400, 'Machado de Assis')]), ['foto'], 'capa com poucas letras');
  assert.deepEqual(keep([image(0, 0, 595, 500)], [line(200, 'Legenda '.repeat(40))]), ['foto'], 'ilustração com a legenda fora dela');
  assert.deepEqual(keep([image(0, 0, 595, 500)], [line(600, 'Foto: acervo da cidade, 1932, autor desconhecido')]), ['foto'], 'crédito curto sobre uma foto de meia página');
  assert.deepEqual(keep([image(60, 60, 200, 200)], lines), ['foto'], 'imagem pequena no meio do texto');
  assert.deepEqual(keep([image(0, 0, 595, 842, 'fundo'), image(400, 20, 100, 20, 'selo')], lines), ['selo'], 'a que não está atrás do texto continua');
  assert.deepEqual(keep([image(0, 0, 595, 440)], [...Array.from({ length: 6 }, (_, n) => line(800 - n * 20)), ...Array.from({ length: 10 }, (_, n) => line(380 - n * 20))]), ['foto'], 'maior parte do texto fora da imagem');

  // Repetida no mesmo lugar em três páginas some; em duas páginas, ou em lugares diferentes, continua.
  const pages = (...lists) => lists.map((images, n) => ({ pageNumber: n + 1, pageWidth: 595, pageHeight: 842, textItems: [], images: images.map(([src, x, y]) => ({ src, x, y, width: 80, height: 40 })) }));
  const after = list => { I.removeRepeatedImages(list); return list.map(item => item.images.map(entry => entry.src).join()); };
  assert.deepEqual(after(pages([['logo', 60, 20], ['foto', 60, 300]], [['logo', 61, 21]], [['logo', 60, 20]])), ['foto', '', '']);
  assert.deepEqual(after(pages([['a', 60, 20]], [['a', 60, 20]], [])), ['a', 'a', '']);
  assert.deepEqual(after(pages([['a', 60, 20]], [['a', 60, 200]], [['a', 60, 400]])), ['a', 'a', 'a']);
  assert.deepEqual(after(pages([['a', 60, 20], ['a', 60, 20], ['a', 60, 20]], [])), ['a,a,a', ''], 'três vezes na mesma página não é cabeçalho');

  { const list = pages([['logo', 60, 20]], [['logo', 60, 20]], [['logo', 60, 20]], [['logo', 60, -227]], [['logo', 60, 20]]); list[3].pageHeight = 595; list[4].pageHeight = 600; assert.deepEqual(after(list), ['', '', '', '', ''], 'página girada (base igual) e página mais curta (topo igual)'); }

  // OCR no site: a capa de página inteira não impede a leitura, mas um PDF sem texto continua pedindo OCR. A regra do Android não muda.
  const text = 'Texto legível de um livro fictício. '.repeat(20), cover = { src: 'x', x: 0, y: 0, width: 595, height: 842 };
  const book = [{ pageNumber: 1, pageWidth: 595, pageHeight: 842, textItems: [], images: [cover] }, { pageNumber: 2, pageWidth: 595, pageHeight: 842, textItems: [{ text, x: 70, y: 700 }], images: [] }];
  assert.equal(createPdfOcrPlan(I.pagesForWebOcrPlan(book)).state, 'TEXT_VALID'); assert.equal(createPdfOcrPlan(book).state, 'OCR_REQUIRED'); assert.equal(book[0].images.length, 1, 'a capa continua no livro');
  assert.equal(createPdfOcrPlan(I.pagesForWebOcrPlan([book[0]])).state, 'OCR_REQUIRED');

  // Ligações no processador do site; o Android segue com o próprio código.
  const web = fs.readFileSync('src/presentation/components/PdfReflowProcessor.web.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(web, /createPdfOcrPlanAsync\(pagesForWebOcrPlan\(pages\), operation\.signal\)/);
  assert.ok(web.indexOf('removeRepeatedImages(pages);') > 0 && web.indexOf('removeRepeatedImages(pages);') < web.indexOf('await buildPdfReflowDocumentAsync('));
  assert.ok(I.REFLOW_IMAGE_BUDGET > 0 && web.includes('left: REFLOW_IMAGE_BUDGET') && web.includes('store.left -= src.length;') && web.includes('if (store.left <= 0) return null;'), 'limite total de imagens');
  assert.doesNotMatch(fs.readFileSync('src/presentation/components/PdfReflowProcessor.native.tsx', 'utf8'), /pdfReflowImages/);
  console.log('PASS Leitura Livre images on the site: right pdf.js store without waiting, bitmap/src/data converted on white and never closed, bounds on rotated and offset pages, text backgrounds and repeated logos left out, covers never block the text, total limit; Android untouched.');
})().catch(error => { console.error(error); process.exitCode = 1; });
