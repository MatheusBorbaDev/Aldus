// PDF WEB 01 e 02 (01/12/2026): o complemento do pdf.js para navegadores sem alguns recursos. Comportamento com os recursos retirados, nada
// trocado quando eles existem, e a ordem de carga na página e no worker. Os navegadores ficam em `npm run test:pdf:compat:web`.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const FILE = 'src/presentation/components/pdfjsCompat.ts';
const code = ts.transpileModule(fs.readFileSync(FILE, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

/** Um ambiente novo, como uma página ou um worker. Os streams são os do Node, com a leitura por `for await` retirada. */
function environment({ missing = true } = {}) {
  class Stream { // só o que o complemento usa, sobre um stream de verdade
    #inner; constructor(source) { this.#inner = new ReadableStream(source); } getReader() { return this.#inner.getReader(); } get locked() { return this.#inner.locked; }
  }
  const context = vm.createContext({ ReadableStream: Stream, exports: {} });
  if (missing) vm.runInContext('for (const C of [Map, WeakMap]) { delete C.prototype.getOrInsert; delete C.prototype.getOrInsertComputed; }', context);
  else vm.runInContext(`for (const C of [Map, WeakMap]) for (const n of ['getOrInsert', 'getOrInsertComputed']) Object.defineProperty(C.prototype, n, { configurable: true, value: function native() { return 'native'; } });
    for (const n of ['values', Symbol.asyncIterator]) Object.defineProperty(ReadableStream.prototype, n, { configurable: true, value: function native() { return 'native'; } });`, context);
  vm.runInContext(code, context);
  return { context, run: source => vm.runInContext(source, context), Stream };
}
const chunks = (list, log = {}) => ({ pull(controller) { const next = list.shift(); if (next === undefined) controller.close(); else if (next instanceof Error) controller.error(next); else controller.enqueue(next); }, cancel(reason) { log.cancelled = [reason]; } });

(async () => {
  // Map e WeakMap: calcula uma vez, recebe a chave, guarda até undefined e não aparece ao percorrer o objeto.
  const { run, Stream } = environment();
  for (const [type, key] of [['Map', '"k"'], ['WeakMap', 'key']]) {
    assert.deepEqual(JSON.parse(run(`(() => { const key = {}, m = new ${type}(), seen = []; const a = m.getOrInsertComputed(${key}, k => { seen.push(k === ${key}); return 5; }), b = m.getOrInsertComputed(${key}, () => { seen.push('again'); return 6; });
      const other = {}, c = m.getOrInsert(other, 7), d = m.getOrInsert(other, 8); let calls = 0; const empty = {}; m.getOrInsertComputed(empty, () => { calls++; }); m.getOrInsertComputed(empty, () => { calls++; });
      return JSON.stringify([a, b, seen, c, d, m.get(other), calls, Object.keys(${type}.prototype)]); })()`)), [5, 5, [true], 7, 7, 7, 1, []], type);
  }

  // ReadableStream com `for await`: tudo em ordem, e o leitor é liberado no fim, no erro e na parada.
  const read = async (stream, stop) => { const out = []; for await (const value of stream) { out.push(value); if (value === stop) break; } return out; };
  let stream = new Stream(chunks([1, 2, 3])); assert.deepEqual(await read(stream), [1, 2, 3]); assert.equal(stream.locked, false);
  let log = {}; stream = new Stream(chunks([1, 2, 3], log)); assert.deepEqual(await read(stream, 2), [1, 2]); assert.equal(log.cancelled.length, 1, 'parar no meio cancela a leitura'); assert.equal(stream.locked, false);
  stream = new Stream(chunks([1, Error('falhou')])); await assert.rejects(read(stream), /falhou/); assert.equal(stream.locked, false, 'erro também libera o leitor');
  log = {}; stream = new Stream(chunks([1, 2, 3], log)); const kept = stream.values({ preventCancel: true }); assert.equal((await kept.next()).value, 1); await kept.return(); assert.equal(log.cancelled, undefined); assert.equal(stream.locked, false);
  assert.deepEqual(await read(stream), [2, 3], 'sem cancelar, a leitura continua de onde parou'); assert.deepEqual({ ...(await kept.next()) }, { done: true, value: undefined });
  stream = new Stream(chunks([1])); stream.values(); assert.equal(stream.locked, true); assert.throws(() => stream.values(), /locked/i, 'um leitor por vez, como no padrão');

  // Navegador que já tem os recursos: nada é trocado. Sem ReadableStream, nada falha.
  const native = environment({ missing: false });
  assert.deepEqual(native.run(`[new Map().getOrInsertComputed(), new WeakMap().getOrInsert(), new ReadableStream().values(), new ReadableStream()[Symbol.asyncIterator]()].join()`), 'native,native,native,native');
  vm.runInContext(code, vm.createContext({ exports: {} }));

  // Ordem de carga: o complemento vem antes do pdf.js, na página e no worker; nenhum outro arquivo do site carrega o pdf.js; o Android não usa isto.
  const worker = fs.readFileSync('src/presentation/components/pdfjs.worker.ts', 'utf8').split(/\r?\n/).filter(line => line.startsWith('import '));
  assert.deepEqual(worker, ['import "./pdfjsCompat";', 'import "pdfjs-dist/build/pdf.worker.min.mjs";']);
  const runtime = fs.readFileSync('src/presentation/components/pdfjsRuntime.web.ts', 'utf8');
  assert.match(runtime, /^import "\.\/pdfjsCompat";$/m); assert.equal(runtime.split('import("pdfjs-dist")').length, 2);
  for (const folder of ['app', 'src']) for (const name of fs.readdirSync(folder, { recursive: true }).map(String).filter(file => /\.tsx?$/.test(file))) {
    const file = `${folder}/${name.replace(/\\/g, '/')}`, source = fs.readFileSync(file, 'utf8');
    if (!/pdfjs(?:Runtime\.web|\.worker)\.ts$/.test(file)) assert.doesNotMatch(source, /^import (?!type\b)[^\n]*["']pdfjs-dist|import\(["']pdfjs-dist/m, file);
    if (/\.native\.tsx?$/.test(file)) assert.doesNotMatch(source, /pdfjsCompat/, file);
  }
  assert.ok(JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['verify:publish'].includes('npm run test:pdf:compat:web'));
  console.log('PASS pdf compat: missing Map/WeakMap methods and stream iteration added (order, early stop, errors, lock), nothing replaced when native, loaded before pdf.js on the page and in the worker; Android untouched.');
})().catch(error => { console.error(error); process.exitCode = 1; });
