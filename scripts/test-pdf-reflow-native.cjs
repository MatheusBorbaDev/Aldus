// Extração da Leitura Livre no Android: a página da WebView não alcança o código do app, então as regras de estilo são escritas de novo nela.
// Aqui, o script real roda com um pdf.js falso e é comparado com as regras do site. O mesmo script no Chromium: test-pdf-native-viewer-browser.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), Module = require('node:module'), ts = require('typescript');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, file);
const resolve = Module._resolveFilename; Module._resolveFilename = function (name, ...rest) { return resolve.call(this, name.startsWith('@/') ? path.resolve(__dirname, '..', name.slice(2)) : name, ...rest); };
const load = Module._load, inert = new Proxy(function () {}, { get: (_, key) => (key === '__esModule' ? false : key === 'create' ? value => value : inert), apply: () => inert });
Module._load = function (name, ...rest) { return /^(?:react|react-native|react-native-webview|react\/jsx-runtime|expo.*|@expo.*)$|pdfOcr/.test(name) ? inert : load.call(this, name, ...rest); };
const native = require('../src/presentation/components/PdfReflowProcessor.native.tsx'), I = require('../src/presentation/components/pdfReflowImages.ts');
const script = native.getProcessorHtml().match(/<body>\s*<script>\s*([\s\S]*?)<\/script>/)[1];
const OPS = { save: 1, restore: 2, transform: 3, paintImageXObject: 4 }, KINDS = { GRAYSCALE_1BPP: 1, RGB_24BPP: 2, RGBA_32BPP: 3 };

/** Roda o script da WebView num "livro" de páginas prontas e devolve o que ele mandou para o app. */
async function run(pages, { fonts = {}, images = {} } = {}) {
  const messages = [], drawn = [], asked = [];
  const reply = (list, log) => (id, callback) => { log?.push(id); if (id in list) setTimeout(() => callback(list[id]), 3); else throw Error('não existe'); return null; };
  const document = { createElement: () => { const canvas = { width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: image => { canvas.pixels = [...image.data]; }, fillRect() {}, drawImage: picture => drawn.push(picture.name ?? picture.pixels) }), toDataURL: () => 'data:image/jpeg;base64,AAAA' }; return canvas; } };
  const pdfjsLib = { GlobalWorkerOptions:{workerSrc:'x'}, OPS, ImageKind: KINDS, getDocument: () => ({ destroy: async () => {}, promise: Promise.resolve({ numPages: pages.length, getPage: async n => ({
    getTextContent: async () => ({ items: pages[n - 1].items }), getOperatorList: async () => pages[n - 1].operators ?? { fnArray: [], argsArray: [] }, getViewport: () => ({ width: 500, height: 700 }), cleanup() {},
    objs: { get: reply(images) }, commonObjs: { get: reply(fonts, asked) },
  }) }) }) };
  const window = { ReactNativeWebView: { postMessage: text => messages.push(JSON.parse(text)) }, atob: () => '', addEventListener() {}, pdfjsLib };
  vm.runInNewContext(script, { window, document, pdfjsLib, Uint8Array, Promise, JSON, Error, setTimeout, clearTimeout });
  window.receivePdf(1, 0, 0, ''); await window.processPdf(1);
  const failed = messages.find(message => message.type === 'error'); assert.equal(failed, undefined, failed?.message);
  return { pages: messages.filter(message => message.type === 'page').map(message => message.page), drawn, asked };
}

(async () => {
  const names = ['ABCDEF+Georgia-Bold', 'Times-BoldItalic', 'Helvetica-Oblique', 'MinionPro-It', 'MinionPro-BoldIt', 'ArnoPro-SemiboldIt', 'QRSTUV+CMBX10', 'CMTI10', 'CMSL12', 'CMMI10', 'SFBX1095', 'Frutiger-Blk', 'Roboto Black', 'Times-Roman', 'Blackadder', 'CMR10', 'Arial', ''];
  const fonts = Object.fromEntries([...names.map(name => ({ name })), { name: 'F1', bold: true }, { name: 'F1', black: true }, { name: 'F1', italic: true }, null].map((font, n) => [`g_f${n}`, font]));
  const transforms = [[12, 0, 0, 12, 30, 600], [12, 0, 3.2, 12, 30, 580], [12, 0, 1, 12, 30, 560], [0, 12, -12, 3.2, 30, 540], [0, 0, 0, 0, 30, 520]];
  const items = [...Object.keys(fonts), 'g_desconhecida'].flatMap(fontName => transforms.map(transform => ({ str: 'letra', dir: 'ltr', width: 40, height: 12, hasEOL: false, fontName, transform })));
  // As mesmas fontes e inclinações, pelas regras do site.
  const known = new Map(Object.entries(fonts).map(([id, font]) => [id, I.fontStyle(font)]));
  const expected = I.placeText(items, { transform: [1, 0, 0, -1, 0, 700], height: 700 }, known).map(item => [item.text, item.x, item.y, item.bold, item.italic]);
  const { pages, asked } = await run([{ items }, { items }], { fonts });
  for (const page of pages) assert.deepEqual(page.textItems.map(item => [item.text, item.x, item.y, item.bold, item.italic]), expected, 'o estilo no Android é o mesmo do site');
  assert.ok(expected.some(item => item[3]) && expected.some(item => item[4]) && expected.some(item => !item[3] && !item[4]), 'há negrito, itálico e comum');
  assert.equal(asked.length, new Set(asked).size, 'cada fonte é pedida uma vez por livro');

  // Imagens: pronta em `bitmap` (sem `data`), em dados e preto e branco; máscara (só o nome) não vira imagem nem derruba a página.
  const place = [100, 0, 0, 80, 50, 300], draw = id => ({ fnArray: [OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore], argsArray: [[], place, [id], []] });
  const picture = async image => { const result = await run([{ items: [], operators: draw('img') }], { images: { img: image } }); return [result.pages[0].images.length, result.drawn[0]]; };
  let closed = 0;
  assert.deepEqual(await picture({ width: 10, height: 5, data: null, bitmap: { name: 'bitmap', close() { closed++; } } }), [1, 'bitmap']); assert.equal(closed, 0, 'o bitmap é do pdf.js');
  assert.deepEqual(await picture({ width: 1, height: 1, kind: 2, data: Uint8Array.from([9, 8, 7]) }), [1, [9, 8, 7, 255]]);
  const [count, pixels] = await picture({ width: 3, height: 2, kind: 1, data: Uint8Array.from([0b10100000, 0b01000000]) });
  assert.equal(count, 1); assert.deepEqual(pixels.filter((_, n) => n % 4 === 0), [255, 0, 255, 0, 255, 0], '1 é branco, e cada linha começa num byte novo');
  for (const image of [{ width: 5, height: 5, data: 'mask_1' }, { width: 5, height: 5, data: null }, null]) assert.equal((await picture(image))[0], 0);
  console.log('PASS Android Leitura Livre extraction: same bold and italic as the site for every font name and slant, each font asked once, pictures from bitmap and data, 1-bit pictures not inverted');
})().catch(error => { console.error(error); process.exitCode = 1; });
