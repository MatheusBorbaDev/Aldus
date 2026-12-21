// M35 (auditoria 08/12/2026): aba do site aberta antes de uma publicação. Os arquivos sob demanda da versão antiga (pdf.js, conversor
// de livros, worker do PDF) saíram do ar. Depois de uma falha dessas o Aldus confere a versão publicada e, só quando ela é outra, troca
// a falha pelo aviso para recarregar, com botão (decisão do dono, 09/12). Navegador falso (document, fetch, location), sem rede; o
// visualizador de PDF real com o worker sumido roda em scripts/test-pdf-viewer-browser.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const OLD = '/_expo/static/js/web/entry-0ld0ld.js', NEW = '/_expo/static/js/web/entry-n3wn3w.js';
const page = entry => `<!DOCTYPE html><html><head><script src="${entry}" defer></script></head><body><div id="root"></div></body></html>`;
const fetches = [];
/** Página aberta com o script `entry` (null = sem script de entrada, como no Android); `deployed` responde pelo /app publicado. */
function browser(entry, deployed) {
  if (entry === null) delete global.document;
  else global.document = { querySelector: selector => selector.includes('/_expo/static/js/web/entry-') ? { getAttribute: name => name === 'src' ? entry : null } : null };
  global.fetch = async (url, init) => { fetches.push({ url, init }); return deployed(init); };
}
const published = entry => () => ({ ok: true, text: async () => page(entry) });
const chunkFailure = () => Object.assign(new Error('Loading module /_expo/static/js/web/pdfjs-0ld0ld.js failed.\n(error: http://site/_expo/static/js/web/pdfjs-0ld0ld.js)'), { name: 'AsyncRequireError' });

let pdfjsOnline = false;
const fakePdfjs = { GlobalWorkerOptions: {}, getDocument() {} };
let viewerProps = null;
const palette = { text: '#222', secondaryText: '#555', separator: '#ddd', panel: '#fff', overlay: '#0008', accent: '#854', surfaceSecondary: '#eee', background: '#fff' };
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: x => x }, Platform: { OS: 'web', select: o => o.web ?? o.default } },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  './pdfjsCompat': {},
  '@/src/data/imports/LocalBookImportService': {},
  '@/src/presentation/components/PdfPageViewer': { PdfPageViewer: props => { viewerProps = props; return null; } },
  '@/src/presentation/components/EpubPageViewer': { EpubPageViewer: 'EpubPageViewer' },
  '@/src/presentation/components/ReaderContent': { ReaderContent: 'ReaderContent' },
  '@/src/presentation/components/reader/ReadingTouchZones': { ReadingTouchZones: 'ReadingTouchZones' },
  '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {}, info() {}, warn() {}, error() {} } },
};
// Os pedaços do site carregados sob demanda: fora do ar (aba antiga) até o teste dizer o contrário.
Object.defineProperty(overrides, 'pdfjs-dist', { enumerable: true, get() { if (!pdfjsOnline) throw chunkFailure(); return fakePdfjs; } });
Object.defineProperty(overrides, './readers', { enumerable: true, get() { throw chunkFailure(); } });
const load = require('./community-test-loader.cjs')(overrides);
const update = load('src/core/utils/appUpdate.ts');

(async () => {
  // 1. A regra: só uma versão publicada diferente e conhecida vira o aviso.
  const failure = chunkFailure();
  browser(OLD, published(NEW));
  const explained = await update.explainLoadFailure(failure);
  assert.ok(update.isAppUpdated(explained), 'versão nova publicada: aviso');
  assert.equal(explained.message, 'O Aldus foi atualizado. Recarregue a página para abrir este arquivo.');
  assert.equal(fetches.at(-1).url, '/app'); assert.equal(fetches.at(-1).init.cache, 'no-store', 'a página publicada vem sem cache');
  browser(OLD, published(OLD));
  assert.equal(await update.explainLoadFailure(failure), failure, 'mesma versão: a falha original (internet instável)');
  browser(OLD, () => { throw new TypeError('Failed to fetch'); });
  assert.equal(await update.explainLoadFailure(failure), failure, 'sem internet: nada de afirmar atualização');
  browser(OLD, () => ({ ok: false, status: 503, text: async () => '' }));
  assert.equal(await update.explainLoadFailure(failure), failure, 'resposta de erro');
  browser(OLD, () => ({ ok: true, text: async () => '<html><body>Entre na rede do hotel</body></html>' }));
  assert.equal(await update.explainLoadFailure(failure), failure, 'página sem o script de entrada (portal de wi-fi)');
  browser(null, published(NEW));
  const asked = fetches.length;
  assert.equal(await update.explainLoadFailure(failure), failure, 'Android: sem script de entrada');
  assert.equal(fetches.length, asked, 'e nem consulta o site');
  browser(OLD, init => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
  const started = Date.now();
  assert.equal(await update.explainLoadFailure(failure, { timeoutMs: 40 }), failure, 'sem resposta: desiste no prazo');
  assert.ok(Date.now() - started < 2000);

  // 2. Worker que não carrega: rejeita (antes o pdf.js esperava para sempre); aviso só com versão nova.
  browser(OLD, published(NEW));
  let worker = new EventTarget();
  let workerFailed = update.workerFailure(worker, 'Não foi possível abrir este PDF.');
  worker.dispatchEvent(new Event('error'));
  await assert.rejects(workerFailed, error => update.isAppUpdated(error));
  browser(OLD, published(OLD));
  worker = new EventTarget();
  workerFailed = update.workerFailure(worker, 'Não foi possível abrir este PDF.');
  worker.dispatchEvent(new Event('error'));
  await assert.rejects(workerFailed, error => !update.isAppUpdated(error) && error.message === 'Não foi possível abrir este PDF.');
  worker = new EventTarget();
  const healthy = update.workerFailure(worker, 'x').then(() => 'resolveu', () => 'rejeitou');
  assert.equal(await Promise.race([healthy, new Promise(resolve => setTimeout(() => resolve('esperando'), 30))]), 'esperando', 'worker que carregou não falha');

  // 3. pdf.js sob demanda: a falha vira o aviso só com versão nova, não fica guardada, e o leitor mostra a frase do aviso.
  const runtime = load('src/presentation/components/pdfjsRuntime.web.ts');
  browser(OLD, published(OLD));
  await assert.rejects(runtime.loadPdfJs(), error => error.name === 'AsyncRequireError', 'mesma versão: a falha original');
  browser(OLD, published(NEW));
  let pdfError = null;
  await runtime.loadPdfJs().catch(error => { pdfError = error; });
  assert.ok(update.isAppUpdated(pdfError), 'aba antiga: aviso');
  const { pdfFailureMessage } = load('src/domain/reader/pdfFailure.ts');
  assert.equal(pdfFailureMessage(pdfError, 'Não foi possível abrir este PDF.'), update.APP_UPDATED_MESSAGE, 'o PDF mostra o aviso, não a frase genérica');
  pdfjsOnline = true;
  assert.equal((await runtime.loadPdfJs()).getDocument, fakePdfjs.getDocument, 'a próxima tentativa carrega');

  // 4. Conversor de livros: aba antiga → aviso na importação; mesma versão → a mensagem de antes.
  const { BookConversionService } = load('src/data/formats/BookConversionService.ts');
  const { friendlyImportError } = load('src/domain/import/importErrors.ts');
  const text = new TextEncoder().encode('Capítulo 1\n\nEra uma vez um conto curto.');
  const files = { maxBytes: 50e6, size: async f => f.data.length, head: async f => f.data.subarray(0, 64), bytes: async f => f.data,
    store: async () => { throw new Error('não deveria guardar nada'); }, remove: async () => undefined, toJpeg: async () => new Uint8Array() };
  const convert = () => new BookConversionService(files).prepare({ uri: 'x', name: 'conto.txt', mimeType: 'text/plain', data: text }, new AbortController().signal);
  browser(OLD, published(OLD));
  await assert.rejects(convert(), error => error.name === 'BookFormatError' && error.message === 'Não foi possível carregar o conversor. Confira a internet e tente de novo.');
  browser(OLD, published(NEW));
  let convertError = null;
  await convert().catch(error => { convertError = error; });
  assert.ok(update.isAppUpdated(convertError));
  assert.equal(friendlyImportError(convertError), update.APP_UPDATED_MESSAGE, 'a importação mostra o aviso');

  // 5. Janela de importação: com o aviso, "Recarregar" recarrega a página; outras falhas seguem com "Importar outro".
  const reloads = [];
  global.location = { reload: () => reloads.push('reload') };
  const { BookImportModal } = load('src/presentation/components/BookImportModal.tsx');
  const closed = [], again = [];
  const state = error => ({ operationId: 'op', source: 'local', format: null, phase: 'error', fileName: 'conto.txt', fileSize: text.length, progress: null, cancellable: false, error, bookId: null, startedAt: 1, endedAt: 2 });
  const label = node => node.findAll(n => n.type === 'Text').map(t => [].concat(t.props.children).join('')).join('');
  const buttons = renderer => renderer.root.findAll(n => n.type === 'Pressable');
  let modal;
  act(() => { modal = create(React.createElement(BookImportModal, { state: state(friendlyImportError(convertError)), onCancel() {}, onClose: () => closed.push(1), onOpenBook() {}, onImportAnother: () => again.push(1) })); });
  assert.deepEqual(modal.root.findAll(n => n.type === 'Text' && n.props.accessibilityRole === 'alert').map(n => n.props.children), [update.APP_UPDATED_MESSAGE], 'o aviso aparece');
  assert.deepEqual(buttons(modal).map(label), ['Recarregar', 'Fechar']);
  act(() => buttons(modal)[0].props.onPress());
  assert.deepEqual(reloads, ['reload'], 'Recarregar recarrega a página');
  act(() => buttons(modal)[1].props.onPress());
  assert.equal(closed.length, 1);
  act(() => modal.update(React.createElement(BookImportModal, { state: state('Arquivo inválido: o EPUB não tem capítulos legíveis.'), onCancel() {}, onClose() {}, onOpenBook() {}, onImportAnother: () => again.push(1) })));
  assert.deepEqual(buttons(modal).map(label), ['Importar outro', 'Fechar'], 'outras falhas: como antes');
  act(() => buttons(modal)[0].props.onPress());
  assert.equal(again.length, 1); assert.equal(reloads.length, 1);
  act(() => modal.unmount());

  // 6. Leitor: com o aviso no PDF Original, as zonas de toque saem de cima do botão; somem só enquanto ele está na tela.
  const { DocumentReaderAdapter } = load('src/presentation/components/reader/DocumentReaderAdapter.tsx');
  const reader = { mimeType: 'application/pdf', filePath: 'blob:livro.pdf', chapters: [], pdfPage: 1, pdfPageMode: 'single', pdfFitMode: 'page', pdfZoom: 1, pdfRotation: 0,
    pdfReadingMode: 'original', pdfReflowChapters: [], searchTerm: '', onSearchResult() {}, epubPage: 0,
    settings: { fontSize: 18, fontFamily: 'serif', marginSize: 16, palette: { text: '#222', background: '#fff' }, theme: 'light' },
    onPdfTotalPages() {}, onEpubPageInfo() {}, onProgressChange() {}, onPreviousPage() {}, onNextPage() {}, onToggleControls() {} };
  let adapter;
  act(() => { adapter = create(React.createElement(DocumentReaderAdapter, reader)); });
  const zones = () => adapter.root.findAll(n => n.type === 'ReadingTouchZones').length;
  assert.equal(zones(), 1, 'PDF Original com zonas de toque');
  act(() => viewerProps.onReloadPrompt(true));
  assert.equal(zones(), 0, 'aviso de site atualizado: o botão fica livre');
  act(() => viewerProps.onReloadPrompt(false));
  assert.equal(zones(), 1, 'sem o aviso, as zonas voltam');
  act(() => adapter.unmount());

  // 7. Leitura Livre: o worker que não carrega passa pela mesma regra (a falha vem pelo aviso do leitor).
  const reflow = fs.readFileSync('src/presentation/components/PdfReflowProcessor.web.tsx', 'utf8');
  assert.match(reflow, /void workerFailure\(worker, engineFailed\)\.catch\(\(reason: unknown\) => fail\(pdfFailureMessage\(reason, engineFailed\)\)\)/);
  assert.doesNotMatch(reflow, /worker\.onerror/);
  console.log('PASS app update: aba antiga + versão nova publicada → aviso para recarregar (pdf.js, conversor, worker); mesma versão, sem internet, erro, portal ou sem resposta → a falha original; Android nem consulta; a importação e o PDF Original mostram "Recarregar", que recarrega; no leitor as zonas de toque saem de cima do botão.');
})().catch(error => { console.error(error); process.exitCode = 1; });
