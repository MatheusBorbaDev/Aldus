// New formats in Chromium (30/11/2026): each generated file is converted by the real service with the site's own file access and image
// decoder, parsed by the app's EPUB parser and opened in the real viewers. For every text format: opens, turns pages, keeps the
// position in the app's own saved format, returns to the same text after a reload, and a word can be selected and its highlight drawn.
// For CBZ: each page shows its own picture, in order, and the saved page opens again. Loopback only. The parent wiring mirrors
// ReaderScreen; saving to the database is unchanged and covered by test-reader-screen. Not Android, the account or a real book.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const F = require('./book-format-fixtures.cjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'book-formats-web'); fs.mkdirSync(out, { recursive: true });
  const books = { 'livro.txt': Buffer.from(F.txt()), 'livro.fb2': F.fb2(), 'livro.docx': await F.docx(), 'livro.mobi': F.mobi({ flags: 3 }), 'livro.azw3': F.azw3(), 'quadrinhos.cbz': await F.cbz() };
  const esbuild = require('../.expo/reader-matrix-tools/node_modules/esbuild');
  const entry = `
    import React from 'react'; import { createRoot } from 'react-dom/client'; import { View } from 'react-native';
    import { BookConversionService } from './src/data/formats/BookConversionService'; import { conversionFiles } from './src/data/formats/conversionFiles';
    import { EpubParserService } from './src/data/epub/EpubParserService';
    import { EpubPageViewer } from './src/presentation/components/EpubPageViewer.web'; import { PdfPageViewer } from './src/presentation/components/PdfPageViewer.web';
    import { encodeReaderLocation, decodeReaderLocation } from './src/domain/types/readerLocation';
    import { createStudyHighlight } from './src/domain/usecases/StudyHighlights';
    const service = new BookConversionService(conversionFiles), name = new URLSearchParams(location.search).get('book');
    window.fixture = { state: 'loading', info: null, results: [] };
    function Epub({ chapters }) {
      const saved = React.useRef(localStorage.getItem('position:' + name)).current, anchor = React.useRef(saved ? decodeReaderLocation(saved, 'epub') : null).current;
      const [pending, setPending] = React.useState(!!anchor), [info, setInfo] = React.useState(null), [nav, setNav] = React.useState(null), [request, setRequest] = React.useState(null), [highlights, setHighlights] = React.useState([]);
      const id = React.useRef(0);
      Object.assign(window.fixture, { chapters: chapters.map(c => c.title), info, pending,
        go: pageNumber => setNav({ id: ++id.current, pageNumber }), save: () => localStorage.setItem('position:' + name, encodeReaderLocation('epub', info.readingAnchor)),
        select: (x, y) => setRequest({ id: ++id.current, type: 'studySelectAt', x, y }),
        highlight: a => setHighlights([createStudyHighlight({ bookId: 'b', anchor: a, chapterTitle: '', color: 'yellow', mode: 'epub', id: 'h', now: 1 })]) });
      return <EpubPageViewer chapters={chapters} pageNumber={info?.pageNumber ?? 1} initialRestorePending={pending} restoreTargetReady={pending && !!info?.layoutReady} restoreTextAnchor={anchor} navigationRequest={nav}
        fontSize={20} fontFamily="Georgia" marginSize={20} textColor="#222" backgroundColor="#fff" studyRequest={request} studyHighlights={highlights}
        onStudyResult={r => window.fixture.results.push(r)} onPageInfo={i => { setInfo(i); if (i.layoutReady && (i.anchorRestoreStatus || !anchor)) setPending(false); window.fixture.state = 'epub'; }} />;
    }
    function Pdf({ uri }) {
      const [page, setPage] = React.useState(Number(localStorage.getItem('position:' + name)) || 1);
      Object.assign(window.fixture, { page, go: setPage, save: () => localStorage.setItem('position:' + name, String(page)) });
      return <PdfPageViewer uri={uri} pageNumber={page} pageMode="single" fitMode="page" zoom={1} rotation={0} onTotalPages={n => { window.fixture.total = n; window.fixture.state = 'pdf'; }} />;
    }
    function App() {
      const [view, setView] = React.useState(null);
      React.useEffect(() => { (async () => {
        try {
          const blob = await (await fetch('/books/' + name)).blob();
          const prepared = await service.prepare({ uri: 'blob:original', name, mimeType: '', size: blob.size, file: blob }, new AbortController().signal);
          const file = prepared.file;
          Object.assign(window.fixture, { converted: prepared.converted, fileName: file.name, mimeType: file.mimeType });
          if (file.mimeType === 'application/pdf') setView(<Pdf uri={file.uri} />);
          else { const book = await new EpubParserService().parse(new Uint8Array(await file.file.arrayBuffer())); window.fixture.title = book.title; setView(<Epub chapters={book.chapters.map(c => ({ ...c, bookId: 'b' }))} />); }
        } catch (error) { window.fixture.state = 'error'; window.fixture.error = String(error.stack || error); }
      })(); }, []);
      return <View style={{ flex: 1, overflow: 'hidden' }}>{view}</View>;
    }
    createRoot(document.getElementById('root')).render(<App />);`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: root, sourcefile: 'formats-fixture.jsx', loader: 'jsx' }, outfile: path.join(out, 'fixture.js'), bundle: true, platform: 'browser', format: 'esm', jsx: 'automatic',
    alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, logLevel: 'error' });
  await esbuild.build({ entryPoints: [path.join(root, 'src/presentation/components/pdfjs.worker.ts')], outfile: path.join(out, 'pdfjs.worker.ts'), bundle: true, platform: 'browser', format: 'iife', logLevel: 'error' });
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url.startsWith('/books/')) { res.setHeader('Content-Type', 'application/octet-stream'); res.end(books[url.slice(7)]); return; }
    if (url === '/fixture.js' || url === '/pdfjs.worker.ts') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, url.slice(1))).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script type="module" src="/fixture.js"></script></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-formats-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} await wait(100); }
    assert(port, 'Chrome unavailable');
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let seq = 0; const jobs = new Map(), errors = [], frames = new Set();
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data), job = jobs.get(m.id);
      if (job) { jobs.delete(m.id); m.error ? job.reject(Error(m.error.message)) : job.resolve(m.result); }
      else if (m.method === 'Target.attachedToTarget') frames.add(m.params.sessionId);
      else if (m.method === 'Target.detachedFromTarget') frames.delete(m.params.sessionId);
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    };
    const command = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => { const id = ++seq; jobs.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    const evaluate = async expression => { const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    const until = async (expression, label) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await wait(100); } throw Error(label + ': ' + await evaluate('JSON.stringify({...window.fixture,results:window.fixture.results.slice(-2)}).slice(0,900)') + ' ' + errors.join('|')); };
    // The book frame is sandboxed on purpose; only the debugger can look inside it.
    const inBook = async expression => {
      for (const frame of [...frames].reverse()) {
        const r = await command('Runtime.evaluate', { expression: `document.querySelector('.epub-chapter')?(${expression}):null`, returnByValue: true }, frame).catch(() => null);
        if (r && !r.exceptionDetails && r.result.value) return r.result.value;
      }
      return null;
    };
    const open = async (name, state) => { await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?book=${encodeURIComponent(name)}&t=${Date.now()}` }); await until(`window.fixture?.state==='${state}'||window.fixture?.state==='error'`, name + ' opens'); assert.equal(await evaluate('window.fixture.error'), undefined, name); };
    const capture = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await command('Runtime.enable'); await command('Page.enable'); await command('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });

    for (const name of ['livro.txt', 'livro.fb2', 'livro.docx', 'livro.mobi', 'livro.azw3']) {
      await open(name, 'epub'); await until('window.fixture.info?.layoutReady===true', name + ' layout');
      assert.deepEqual(await evaluate('[window.fixture.converted,window.fixture.fileName,window.fixture.mimeType]'), [true, 'livro.epub', 'application/epub+zip'], name);
      const total = await evaluate('window.fixture.info.totalPages'); assert.ok(total >= 12, `${name}: ${total} pages`);
      assert.ok((await evaluate('window.fixture.chapters.length')) >= 3, name + ': chapters');
      const destination = Math.floor(total * 0.6);
      await evaluate(`window.fixture.go(${destination})`); await until(`window.fixture.info.pageNumber===${destination} && !!window.fixture.info.readingAnchor`, name + ' page turn'); await wait(500);
      const anchor = await evaluate('window.fixture.info.readingAnchor'); assert.match(anchor.quote, /\S/); await evaluate('window.fixture.save()'); await capture(name.replace('.', '-'));
      // Reload: converted again from the original file, the saved position must still be exact.
      await open(name, 'epub'); await until("!window.fixture.pending && window.fixture.info?.layoutReady===true && !!window.fixture.info.readingAnchor", name + ' restore'); await wait(600);
      const back = await evaluate('window.fixture.info'); assert.equal(back.pageNumber, destination, name + ': same page'); assert.equal(back.readingAnchor.quote, anchor.quote, name + ': same text'); assert.equal(back.readingAnchor.start, anchor.start);
      // Press-and-hold on a visible word, then draw its highlight.
      const spot = await inBook(`(()=>{const w=document.createTreeWalker(document.querySelector('#reader-content'),NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const i=n.data.indexOf('memórias');if(i<0)continue;const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+8);const b=r.getBoundingClientRect();if(b.left>0&&b.right<innerWidth&&b.top>0&&b.bottom<innerHeight)return {x:b.left+b.width/2,y:b.top+b.height/2}}return null})()`);
      assert.ok(spot, name + ': a visible word'); await evaluate(`window.fixture.select(${spot.x},${spot.y})`); await until("window.fixture.results.some(r=>r.status==='captured'||r.status==='error')", name + ' selection');
      const selected = await evaluate("window.fixture.results.find(r=>r.status==='captured')"); assert.equal(selected?.anchor.quote, 'memórias', name + ': the exact word');
      await evaluate(`window.fixture.highlight(${JSON.stringify(selected.anchor)})`); await until("window.fixture.results.some(r=>r.id===-1&&r.status==='rendered'&&!r.missing&&!r.ambiguous)&&window.fixture.results.at(-1).status==='rendered'", name + ' highlight');
      assert.ok((await inBook('CSS.highlights.size')) >= 1, name + ': highlight drawn');
    }

    // CBZ: page order by the real colour of each picture (the third one is WebP, converted by the browser's decoder).
    const name = 'quadrinhos.cbz', expected = [[204, 34, 34], [34, 170, 34], [34, 68, 204], [221, 170, 34]];
    const color = () => evaluate("(()=>{const c=document.querySelector('canvas'),d=c.getContext('2d').getImageData(c.width>>1,Math.floor(c.height*.8),1,1).data;return [d[0],d[1],d[2]]})()");
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 14);
    const shows = async (n, label) => { for (let i = 0; i < 80; i++) { if (await evaluate("Boolean(document.querySelector('canvas')?.width)&&!document.body.innerText.includes('Carregando')") && near(await color(), expected[n - 1])) return; await wait(100); } assert.fail(`${label}: page ${n} shows ${await color()}`); };
    await open(name, 'pdf'); assert.deepEqual(await evaluate('[window.fixture.converted,window.fixture.fileName,window.fixture.mimeType,window.fixture.total]'), [true, 'quadrinhos.pdf', 'application/pdf', 4]);
    for (const page of [1, 2, 3, 4]) { await evaluate(`window.fixture.go(${page})`); await shows(page, 'CBZ'); }
    await evaluate('window.fixture.go(3)'); await shows(3, 'CBZ back'); await evaluate('window.fixture.save()'); await capture('quadrinhos-cbz');
    await open(name, 'pdf'); assert.equal(await evaluate('window.fixture.page'), 3); await shows(3, 'CBZ after reload');
    // A plain PNG goes in without being decoded; a damaged page must give a message, never freeze the tab.
    const JSZip = require('jszip'), direct = new JSZip(); direct.file('1.png', F.plainPng(60, 90, 2, 8, [20, 120, 220])); books['direto.cbz'] = await direct.generateAsync({ type: 'nodebuffer' });
    await open('direto.cbz', 'pdf'); for (let i = 0; i < 80 && !near(await color().catch(() => [0, 0, 0]), [20, 120, 220]); i++) await wait(100); assert.ok(near(await color(), [20, 120, 220]), 'direct PNG: ' + await color());
    const damaged = F.image(80, 80, '#123456'); damaged.fill(0xff, 60, damaged.length - 20); const broken = new JSZip(); broken.file('1.png', damaged); books['quebrado.cbz'] = await broken.generateAsync({ type: 'nodebuffer' });
    await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?book=quebrado.cbz` }); await until("window.fixture?.state==='error'", 'damaged comic'); assert.match(await evaluate('window.fixture.error'), /A página 1 deste CBZ não pôde ser lida/);

    assert.deepEqual(errors, []);
    console.log('PASS book formats in Chromium (390 px): TXT, FB2, DOCX, MOBI and AZW3 open in the real EPUB viewer, turn pages, return to the exact saved text after a reload, select a word and draw its highlight; CBZ shows every page in order (JPEG, PNG, WebP), reopens on the saved page and refuses a damaged image without freezing. Captures in .expo/book-formats-web.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
