// Imagens da Leitura Livre de PDF no site (PDF WEB 03, 01/12/2026): nenhuma imagem sai por falta de espaço. Aqui, as regras (com um canvas falso e
// comandos do pdf.js escritos à mão); o site exportado, no navegador de verdade, fica em `npm run test:pdf:compat:web`.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const resolve = Module._resolveFilename; Module._resolveFilename = function (name, ...rest) { return resolve.call(this, name.startsWith('@/') ? path.resolve(__dirname, '..', name.slice(2)) : name, ...rest); };
const I = require('../src/presentation/components/pdfReflowImages.ts'), F = require('../src/presentation/components/pdfReflowFigures.ts'), { createPdfOcrPlan } = require('../src/data/local/pdfOcrPolicy.ts');
const KINDS = { GRAYSCALE_1BPP: 1, RGB_24BPP: 2, RGBA_32BPP: 3 }, PAGE = { width: 600, height: 800 }, VIEW = [1, 0, 0, -1, 0, 800];
const box = (x, y, width, height) => ({ x, y, width, height });

(async () => {
  // Cada imagem é pedida à lista certa: "g_" na comum, as outras na da página. Falha ou erro viram "sem imagem", sem espera.
  const calls = [], store = (name, reply) => ({ get(id, callback) { calls.push(`${name}:${id}`); reply(callback); return null; } });
  const page = { objs: store('página', callback => callback({ from: 'página' })), commonObjs: store('comum', callback => setTimeout(() => callback({ from: 'comum' }), 5)) }, started = Date.now();
  assert.deepEqual(await I.getPdfImageObject(page, 'img_p0_1'), { from: 'página' });
  assert.deepEqual(await I.getPdfImageObject(page, 'g_d0_img_p1_1'), { from: 'comum' });
  assert.deepEqual(calls, ['página:img_p0_1', 'comum:g_d0_img_p1_1']);
  assert.equal(await I.getPdfImageObject({ ...page, objs: store('página', callback => callback(null)) }, 'img_x'), undefined);
  assert.equal(await I.getPdfImageObject({ ...page, objs: { get() { throw Error('liberada'); } } }, 'img_x'), undefined);
  assert.ok(Date.now() - started < 1000, 'nenhuma espera de 1,5 s');

  // Desenho: bitmap (ImageBitmap e VideoFrame), src e os três tipos de dados, sobre fundo branco, e o bitmap sempre aberto.
  let canvases = [];
  global.document = { createElement: () => { const canvas = { width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: image => { canvas.pixels = [...image.data]; } }) }; canvases.push(canvas); return canvas; } };
  const draw = image => { const log = []; canvases = []; const ok = I.drawPdfImage({ set fillStyle(value) { log.push(value); }, fillRect: () => log.push('fundo'), drawImage: (picture, ...place) => { if (picture.broken) throw Error('fechada'); log.push(picture.name ?? picture.pixels, place.join()); } }, image, KINDS, box(1, 2, 30, 40)); return ok ? log : ok; };
  let closed = 0; const bitmap = { name: 'bitmap', close() { closed++; } };
  assert.deepEqual(draw({ width: 10, height: 5, data: null, bitmap }), ['#FFFFFF', 'fundo', 'bitmap', '1,2,30,40']); assert.equal(closed, 0, 'o bitmap é do pdf.js');
  assert.deepEqual(draw({ width: 4, height: 4, src: { name: 'src' } }), ['#FFFFFF', 'fundo', 'src', '1,2,30,40']);
  assert.deepEqual(draw({ width: 1, height: 1, kind: 3, data: Uint8Array.from([1, 2, 3, 4]) })[2], [1, 2, 3, 4]);
  assert.deepEqual(draw({ width: 1, height: 1, kind: 2, data: Uint8Array.from([9, 8, 7]) })[2], [9, 8, 7, 255]);
  assert.ok(canvases.length > 0 && canvases.every(canvas => canvas.width === 0 && canvas.height === 0), 'a memória dos canvas é devolvida');
  // Preto e branco: 1 é branco, e cada linha começa num byte novo (3 pontos de largura, 2 linhas, 2 bytes).
  assert.deepEqual(draw({ width: 3, height: 2, kind: 1, data: Uint8Array.from([0b10100000, 0b01000000]) })[2].filter((_, n) => n % 4 === 0), [255, 0, 255, 0, 255, 0]);
  for (const image of [{ width: 0, height: 5, bitmap }, { width: 1, height: 1, bitmap, data: 'mask_p0_1' }, { width: 10, height: 5, data: null }, { width: 10, height: 5, bitmap: { broken: true } }]) assert.equal(draw(image), false, 'imagem com problema não impede a leitura');
  assert.equal(I.isFlat([10, 20, 30, 255, 14, 24, 28, 255]), true); for (const other of [[40, 20, 30], [10, 40, 30], [10, 20, 60]]) assert.equal(I.isFlat([10, 20, 30, 255, ...other, 255]), false, 'qualquer cor conta');

  // Sentido da leitura: o da maior parte do texto; sem texto, o da página. O texto de uma página virada vira linhas normais.
  const item = (str, transform) => ({ str, transform, dir: 'ltr', width: 50, height: 12, fontName: 'f', hasEOL: false });
  assert.equal(I.readingRotation([item('texto comprido', [12, 0, 0, 12, 0, 0]), item('lado', [0, 12, -12, 0, 0, 0])], 90), 0);
  assert.equal(I.readingRotation([item('a', [12, 0, 0, 12, 0, 0]), item('texto virado', [0, 12, -12, 0, 0, 0])], 0), 90);
  assert.equal(I.readingRotation([item('virado', [0, -12, 12, 0, 0, 0])], 0), 270); assert.equal(I.readingRotation([item('  ', [0, 12, -12, 0, 0, 0])], 180), 180); assert.equal(I.readingRotation([], -90), 270);
  assert.deepEqual((([first]) => [first.text, first.x, first.y])(I.placeText([item('x', [12, 0, 0, 12, 1070, 1700])], { transform: [1, 0, 0, -1, -1000, 1800], height: 800 })), ['x', 70, 700], 'página que não começa no zero');

  // Negrito e itálico pelas marcas, pelo nome da fonte ou pela letra inclinada. Cada fonte é pedida uma vez só.
  const look = font => { const { bold, italic } = I.fontStyle(font); return (bold ? 'b' : '') + (italic ? 'i' : ''); };
  for (const [name, expected] of Object.entries({ 'ABCDEF+Georgia-Bold': 'b', 'Times-BoldItalic': 'bi', 'Helvetica-Oblique': 'i', 'MinionPro-It': 'i', 'MinionPro-BoldIt': 'bi', 'ArnoPro-SemiboldIt': 'bi', 'QRSTUV+CMBX10': 'b', CMTI10: 'i', CMSL12: 'i', SFBX1095: 'b', 'Frutiger-Blk': 'b', 'Roboto Black': 'b', 'Times-Roman': '', Blackadder: '', 'Garamond-Italian': '', CMR10: '', 'Kit-Regular': '', Summit: '' })) assert.equal(look({ name }), expected, name);
  assert.deepEqual([look({ name: 'F1', bold: true }), look({ name: 'F1', black: true }), look({ name: 'F1', italic: true }), look({}), look(undefined)], ['b', 'b', 'i', '', '']);
  let asked = 0; const fontPage = { objs: { get() { throw Error('lista errada'); } }, commonObjs: { get(id, callback) { asked++; setTimeout(() => callback(id === 'g_f2' ? { name: 'X-Bold' } : null), 5); } } }, fonts = new Map();
  for (let n = 0; n < 2; n++) await I.readFontStyles(fontPage, [{ fontName: 'g_f1' }, { fontName: 'g_f2' }, { fontName: 'g_f2' }], fonts); assert.equal(asked, 2); assert.deepEqual(fonts.get('g_f2'), { bold: true, italic: false }); assert.deepEqual(fonts.get('g_f1'), { bold: false, italic: false });
  const flat = { transform: [1, 0, 0, -1, 0, 800], height: 800 }, styleOf = (transform, fontName = 'g_f1') => { const [{ bold, italic }] = I.placeText([{ ...item('x', transform), fontName }], flat, fonts); return [bold, italic]; };
  assert.deepEqual([styleOf([12, 0, 0, 12, 0, 0]), styleOf([12, 0, 0, 12, 0, 0], 'g_f2'), styleOf([12, 0, 3.2, 12, 0, 0]), styleOf([0, 12, -12, 3.2, 0, 0]), styleOf([0, 12, -12, 0, 0, 0])], [[undefined, undefined], [true, undefined], [undefined, true], [undefined, true], [undefined, undefined]]);

  // Comandos do pdf.js: posição nos blocos, rotação, texto invisível, caminhos só de recorte e imagens repetidas ou em grupo.
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const read = (...steps) => F.readDrawings(steps.map(([op]) => { assert.ok(OPS[op], op); return OPS[op]; }), steps.map(([, args]) => args ?? null), OPS, VIEW, PAGE);
  assert.deepEqual(read(['save'], ['transform', [200, 0, 0, 100, 50, 600]], ['paintImageXObject', ['img']], ['restore'], ['transform', [50, 0, 0, 50, 10, 10]], ['paintImageXObject', ['two']]).drawings.map(d => [d.source, d.upright, d.bounds]), [['img', true, box(50, 100, 200, 100)], ['two', true, box(10, 740, 50, 50)]]);
  assert.deepEqual(read(['paintFormXObjectBegin', [[8, 0, 0, 8, 0, 300]]], ['transform', [20, 0, 0, 20, 5, 5]], ['paintImageXObject', ['in']], ['paintFormXObjectEnd'], ['transform', [60, 0, 0, 60, 0, 0]], ['paintImageXObject', ['out']]).drawings.map(d => d.bounds), [box(40, 300, 160, 160), box(0, 740, 60, 60)]);
  assert.deepEqual([[0, 100, -100, 0, 300, 300], [-100, 0, 0, 100, 300, 300], [100, 0, 0, -100, 300, 300]].map(matrix => read(['transform', matrix], ['paintImageXObject', ['img']]).drawings[0].upright), [false, false, false], 'virada ou espelhada sai pelo recorte');
  assert.deepEqual(read(['constructPath', [OPS.fill, [], [10, 10, 60, 90]]], ['constructPath', [OPS.stroke, [], [10, 10, 300, 10]]], ['constructPath', [OPS.endPath, [], [0, 0, 500, 500]]], ['constructPath', [OPS.fill, [], null]], ['constructPath', [OPS.fill, [], [Infinity, 0, 1, 1]]]).drawings.map(d => d.kind), ['path', 'rule']);
  assert.deepEqual(read(['paintImageXObjectRepeat', ['img', 10, 20, [0, 0, 100, 100]]], ['paintImageMaskXObjectRepeat', [{}, 10, 0, 0, 20, [50, 50]]], ['paintImageMaskXObjectGroup', [[{ transform: [5, 0, 0, 5, 7, 7] }]]], ['paintInlineImageXObjectGroup', [{}, [{ transform: [5, 0, 0, 5, 9, 9] }]]], ['transform', [30, 0, 0, 30, 0, 0]], ['paintImageMaskXObject', [{}]]).drawings.map(d => [d.kind, d.bounds.x, d.bounds.y]), [['painted', 0, 780], ['painted', 100, 680], ['painted', 50, 730], ['painted', 7, 788], ['painted', 9, 786], ['painted', 0, 770]]);
  assert.equal(read(['setTextRenderingMode', [3]], ['showText', []]).invisibleText, true); assert.equal(read(['save'], ['setTextRenderingMode', [3]], ['restore'], ['showText', []]).invisibleText, false);
  assert.deepEqual((({ firstText, lastText }) => [firstText, lastText])(read(['save'], ['showText', []], ['restore'], ['showText', []])), [1, 3]);

  // Que desenhos viram figura.
  let order = 0; const d = (kind, bounds, more = {}) => ({ kind, bounds, order: order++, ...more }), photo = (bounds, more) => d('image', bounds, { upright: true, source: 'x', ...more });
  const line = (y, text = 'Uma linha de texto comum com mais de quarenta letras.', x = 70, width = 400) => ({ text, bounds: box(x, y, width, 12) }), lines = Array.from({ length: 30 }, (_, n) => line(60 + n * 24)), low = lines.slice(20);
  const figures = (drawings, text = [], more = {}) => F.findFigures({ drawings, invisibleText: false, firstText: -1, lastText: 1e9, ...more }, text, PAGE), kinds = (...args) => figures(...args).map(figure => figure.kind).join();
  assert.equal(kinds([photo(box(60, 60, 200, 150))], low), 'image');
  assert.equal(kinds([photo(box(60, 60, 200, 150), { upright: false })], low), 'crop', 'imagem virada');
  assert.equal(kinds([photo(box(60, 60, 20, 20))], low), '', 'ícone pequeno');
  assert.equal(kinds([photo(box(60, 60, 100, 100)), photo(box(60, 163, 100, 100))], []), 'image,image', 'fotos perto, mas separadas');
  assert.deepEqual(figures([photo(box(60, 60, 300, 10)), photo(box(60, 70, 300, 10)), photo(box(60, 80, 300, 40))]).map(f => [f.kind, f.bounds]), [['crop', box(60, 60, 300, 60)]], 'foto em faixas volta inteira');
  assert.equal(kinds([photo(box(60, 60, 200, 150)), d('painted', box(100, 80, 30, 30))]), 'crop', 'foto com máscara por cima');
  assert.equal(kinds([d('painted', box(60, 60, 200, 150))]), 'crop', 'máscara sozinha');
  const bars = [d('rule', box(100, 300, 1, 150)), d('rule', box(100, 450, 250, 1)), ...[0, 1, 2, 3].map(n => d('path', box(110 + n * 12, 450 - 30 * (n + 1), 10, 30 * (n + 1))))], labels = [line(436, '1893', 120, 30), line(436, '1901', 180, 30)];
  const chart = figures(bars, [...low, ...labels]); assert.equal(chart.length, 1); assert.equal(chart[0].kind, 'crop'); assert.deepEqual(chart[0].label.map(entry => entry.text), ['1893', '1901'], 'os rótulos viram a descrição');
  assert.deepEqual(figures(bars, labels)[0].label, [], 'com pouco texto na página, os rótulos ficam no texto');
  assert.equal(kinds([d('path', box(60, 300, 450, 50))], [...low, line(305), line(320), line(335)]), '', 'caixa colorida em volta do texto');
  assert.equal(kinds([d('rule', box(60, 100, 450, 1)), d('rule', box(60, 110, 450, 1))], lines), '', 'linhas de enfeite');
  assert.equal(figures([d('path', box(0, 0, 600, 800)), ...bars], low)[0].bounds.width < 300, true, 'o fundo da página não aumenta a figura');
  const grid = [...[0, 1, 2, 3].map(n => d('rule', box(70, 300 + n * 20, 300, 1))), ...[0, 1, 2].map(n => d('rule', box(70 + n * 150, 300, 1, 60)))], cells = [line(305, 'Curitiba', 80, 60), line(325, '1893', 230, 30)];
  const ruled = Array.from({ length: 11 }, (_, n) => d('rule', box(70, 300 + n * 6, 300, 1)));
  for (const rules of [grid, ruled]) assert.deepEqual(figures(rules, [...low, ...cells]).filter(f => f.bounds.width > 200 && f.bounds.height > 40).map(f => [f.kind, f.table, f.label.length]), [['crop', true, 0]], 'a tabela aparece como imagem, e o texto dela também fica');
  assert.deepEqual(figures(Array.from({ length: 6 }, (_, n) => d('path', box(50 + n, 50, 500, 700)))).map(f => f.bounds), [box(0, 0, 600, 800)], 'capa vetorial, sem texto');
  assert.equal(kinds([photo(box(0, 0, 600, 800))]), 'image', 'capa em foto');
  // Texto visível por cima da foto: ela continua. Página digitalizada (texto invisível ou por baixo): as figuras saem da própria foto.
  assert.equal(kinds([photo(box(0, 0, 600, 800))], lines), 'image'); assert.equal(kinds([photo(box(60, 60, 450, 600))], lines), 'image');
  for (const more of [{ invisibleText: true }, { lastText: -1 }]) assert.equal(kinds([photo(box(0, 0, 600, 800))], lines, more), '');
  assert.equal(kinds([photo(box(0, 0, 600, 400)), photo(box(0, 400, 600, 400))], lines, { invisibleText: true }), '', 'digitalizada em faixas');
  assert.equal(kinds([photo(box(60, 60, 200, 150))], lines, { invisibleText: true }), 'image', 'texto invisível, mas a foto é pequena');
  assert.equal(kinds([photo(box(0, 0, 600, 800))], [line(300, 'Machado de Assis')], { invisibleText: true }), 'image', 'capa com poucas letras');
  const many = Array.from({ length: 60000 }, (_, n) => d('path', box(50 + n % 400, 50 + (n * 7) % 500, 3, 3))), clock = Date.now(); assert.equal(figures(many, lines.slice(25)).length, 1); assert.ok(Date.now() - clock < 3000, 'mapa com 60 mil traços');

  // Figuras dentro da foto de uma página digitalizada.
  const paint = (...areas) => { const pixels = new Uint8ClampedArray(600 * 800 * 4).fill(245); for (const [area, color] of areas) for (let y = area.y; y < area.y + area.height; y++) for (let x = area.x; x < area.x + area.width; x++) pixels.set([...color, 255], (y * 600 + x) * 4); return pixels; };
  const written = lines.slice(15), dark = [40, 40, 40], ink = written.map(({ bounds }) => [bounds, dark]), scan = (pixels, text = written) => F.findScanFigures(pixels, 600, 800, text, PAGE).map(figure => figure.bounds);
  const found = scan(paint([box(104, 96, 200, 160), dark], ...ink)); assert.equal(found.length, 1); assert.ok(Math.abs(found[0].x - 104) <= 8 && Math.abs(found[0].width - 200) <= 16 && Math.abs(found[0].height - 160) <= 16, JSON.stringify(found));
  assert.equal(scan(paint([box(104, 96, 200, 160), [250, 200, 90]], ...ink)).length, 1, 'figura clara, mas colorida');
  const dense = Array.from({ length: 20 }, (_, n) => line(200 + n * 14)); assert.equal(scan(paint(...ink)).length, 0, 'só texto'); assert.equal(scan(paint(...dense.map(({ bounds }) => [bounds, dark])), dense).length, 0, 'texto com linhas bem juntas'); assert.equal(scan(paint([box(0, 0, 20, 800), dark], [box(300, 100, 30, 30), dark])).length, 0, 'sombra da borda e mancha'); assert.equal(scan(paint([box(0, 0, 600, 800), dark]), []).length, 0, 'página toda escura');
  const half = new Uint8ClampedArray(300 * 400 * 4).fill(245); for (let y = 50; y < 130; y++) for (let x = 50; x < 150; x++) half.set([30, 30, 30, 255], (y * 300 + x) * 4); assert.ok(Math.abs(F.findScanFigures(half, 300, 400, [], PAGE)[0].bounds.width - 200) <= 16, 'a escala vem do tamanho da página');

  // Logotipo da margem repetido em três páginas fica só na primeira. No meio da página, nada sai. Em duas páginas, ou em lugares diferentes, também não.
  const pages = (...lists) => lists.map((images, n) => ({ pageNumber: n + 1, pageWidth: 595, pageHeight: 842, textItems: [], images: images.map(([src, x, y, width = 80, height = 40]) => ({ src, x, y, width, height })) }));
  const after = list => { I.keepFirstRepeated(list); return list.map(entry => entry.images.map(image => image.src).join()); };
  assert.deepEqual(after(pages([['logo', 60, 20], ['foto', 60, 300]], [['logo', 61, 21]], [['logo', 60, 20]])), ['logo,foto', '', '']);
  assert.deepEqual(after(pages([['a', 60, 300]], [['a', 60, 300]], [['a', 60, 300]], [['a', 60, 300]])), ['a', 'a', 'a', 'a'], 'imagem repetida no meio da página');
  assert.deepEqual(after(pages([['a', 60, 20]], [['a', 60, 20]], [])), ['a', 'a', '']); assert.deepEqual(after(pages([['a', 60, 20]], [['a', 200, 20]], [['a', 340, 20]])), ['a', 'a', 'a']);
  assert.deepEqual(after(pages([['base', 60, 790]], [['base', 60, 790]], [['base', 60, 790]])), ['base', '', '']); assert.deepEqual(after(pages([['f', 0, 0, 595, 842]], [['f', 0, 0, 595, 842]], [['f', 0, 0, 595, 842]])), ['f', '', ''], 'fundo de página inteira');
  { const list = pages([['logo', 60, 20]], [['logo', 60, 20]], [['logo', 60, 20]], [['logo', 60, -227]], [['logo', 60, 20]]); list[3].pageHeight = 595; list[4].pageHeight = 600; assert.deepEqual(after(list), ['logo', '', '', '', ''], 'página virada (base igual) e mais curta (topo igual)'); }

  // Limite do livro: nenhuma imagem sai. As pequenas ficam como estão, e só as maiores diminuem.
  assert.equal(F.sizeLimit([10, 20, 30], 60), Infinity); assert.equal(F.sizeLimit([10, 100, 100], 110), 50); assert.equal(F.sizeLimit([90, 5, 5], 40), 30); assert.equal(F.sizeLimit([], 10), Infinity);
  const blob = (name, size) => ({ name, size, type: 'image/jpeg' }); let opened = 0, shut = 0;
  global.createImageBitmap = async source => { if (source.name === 'ruim') throw Error('ilegível'); opened++; return { width: 1400, height: 1000, close() { shut++; } }; };
  global.FileReader = class { readAsDataURL(source) { this.result = `data:image/jpeg;base64,${source.name}:${Math.round(source.size)}`; queueMicrotask(() => this.onload()); } };
  global.document.createElement = () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }), toDataURL() { return 'data:image/jpeg;base64,' + this.width * this.height / 10; } });
  // O arquivo falso guarda só o tamanho, escrito no lugar dos dados da imagem.
  global.atob = value => value; global.Blob = class { constructor([bytes], { type }) { Object.assign(this, blob('menor', Number(String.fromCharCode(...bytes))), { type }); } };
  const finish = async (entries, budget, active = true) => { const list = pages(entries.map(([name]) => [name, 60, 300])), kept = I.createPictureStore(); for (const [name, size] of entries) kept.pictures.set(name, blob(name, size)); await I.finishPictures(list, kept, () => active, budget); if (active) assert.equal(kept.pictures.size, 0, 'a memória é devolvida'); return list[0].images.map(image => image.src.replace('data:image/jpeg;base64,', '')); };
  assert.deepEqual(await finish([['a', 1000], ['b', 2000]], 5000), ['a:1000', 'b:2000']); assert.equal(opened, 0);
  const tight = await finish([['pequena', 1000], ['grande', 900000], ['enorme', 1800000]], 150000); assert.equal(tight.length, 3, 'nenhuma imagem sai'); assert.equal(tight[0], 'pequena:1000'); assert.ok(tight.slice(1).every(value => value.startsWith('menor:') && Number(value.split(':')[1]) <= 82500), tight.join()); assert.ok(opened > 0 && shut === opened, 'as imagens abertas são fechadas');
  const tiny = await finish([['grande', 900000]], 10); assert.equal(tiny.length, 1); assert.ok(Number(tiny[0].split(':')[1]) >= 640 * 457 / 10 - 100, 'nunca menor que 640 de lado: ' + tiny);
  assert.deepEqual(await finish([['ruim', 900000]], 10), ['ruim:900000'], 'se a redução falha, a imagem fica como está'); assert.deepEqual(await finish([['a', 10]], 100, false), ['a'], 'cancelado');
  assert.equal((await finish([['a', 100], ['a', 100]], 1000)).length, 2, 'a mesma imagem em dois lugares');

  // OCR no site: a capa de página inteira não impede a leitura, mas um PDF sem texto continua pedindo OCR. A regra do Android não muda.
  const text = 'Texto legível de um livro fictício. '.repeat(20), book = [{ pageNumber: 1, pageWidth: 595, pageHeight: 842, textItems: [], images: [{ src: 'x', ...box(0, 0, 595, 842) }] }, { pageNumber: 2, pageWidth: 595, pageHeight: 842, textItems: [{ text, x: 70, y: 700 }], images: [] }];
  assert.equal(createPdfOcrPlan(I.pagesForWebOcrPlan(book)).state, 'TEXT_VALID'); assert.equal(createPdfOcrPlan(book).state, 'OCR_REQUIRED'); assert.equal(book[0].images.length, 1, 'a capa continua no livro');
  assert.equal(createPdfOcrPlan(I.pagesForWebOcrPlan([book[0]])).state, 'OCR_REQUIRED');

  // Ligações no processador do site; o Android segue com o próprio código.
  const web = fs.readFileSync('src/presentation/components/PdfReflowProcessor.web.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(web, /createPdfOcrPlanAsync\(pagesForWebOcrPlan\(pages\), operation\.signal\)/);
  assert.ok(['keepFirstRepeated(pages);', 'await finishPictures(pages, store, () => operation.active);', 'if (!operation.active) return;\n          update({ stage: "building"', 'await buildPdfReflowDocumentAsync('].map(part => web.indexOf(part)).every((at, n, all) => at > 0 && (n === 0 || at > all[n - 1])), 'repetidas, tamanho e só depois a montagem');
  assert.doesNotMatch(fs.readFileSync('src/presentation/components/pdfReflowImages.ts', 'utf8'), /\.toBlob\(/, 'toBlob quase para numa aba em segundo plano');
  assert.doesNotMatch(fs.readFileSync('src/presentation/components/PdfReflowProcessor.native.tsx', 'utf8'), /from "[^"]*pdfReflow(?:Images|Figures|Formulas)"/);
  console.log('PASS Leitura Livre images on the site: right pdf.js store without waiting, every data kind (1-bit not inverted), reading direction, drawings, charts, tables, split and masked pictures found, scans told apart from pictures behind visible text, figures inside scans, repeated margin logo kept once, and no picture ever dropped for space; Android untouched.');
})().catch(error => { console.error(error); process.exitCode = 1; });
