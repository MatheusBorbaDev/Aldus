// "Definir" and "Traduzir" in Chromium (30/11/2026): the real EPUB viewer and document, the real touch zones, the real pop-up, lookup
// actions and web service, with real mouse input on loopback. New tabs are recorded instead of opened, so nothing leaves this computer.
// The parent wiring mirrors ReaderScreen, whose own flow is in test-reader-screen. Not the Android WebView, ML Kit or the real sites.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'text-lookup-web'); fs.mkdirSync(out, { recursive: true });
  const esbuild = require('../.expo/reader-matrix-tools/node_modules/esbuild');
  const entry = `
    import React from 'react'; import { createRoot } from 'react-dom/client'; import { View } from 'react-native';
    import { EpubPageViewer } from './src/presentation/components/EpubPageViewer.web';
    import { ReadingTouchZones } from './src/presentation/components/reader/ReadingTouchZones';
    import { HighlightSelectionPopup } from './src/presentation/components/reader/HighlightSelectionPopup';
    import { LookupActions } from './src/presentation/components/reader/LookupActions';
    import { readerThemes } from './src/theme/tokens';
    window.opened = []; window.open = (url, target, features) => { window.opened.push({ url, target, features }); return null; };
    const words = [['en', 'It was the best of times, it was the worst of times, it was the age of wisdom.'], ['pt', 'Não havia uma saudade mais funda do que aquela, e ele também não sabia.']];
    const chapters = [{ id: 'c1', title: 'Um', html: words.map(w => '<p id="' + w[0] + '">' + w[1] + '</p>').join('') }];
    const palette = readerThemes.paper;
    function App() {
      const [popup, setPopup] = React.useState(null), [request, setRequest] = React.useState(null), [ready, setReady] = React.useState(false), [state, set] = React.useState({ target: 'pt' });
      const id = React.useRef(0);
      window.fixture = { ready, popup, colors: window.fixture?.colors ?? [], set: v => set(s => ({ ...s, ...v })), state };
      const select = (x, y) => { setPopup({ busy: true }); setRequest({ id: ++id.current, type: 'studySelectAt', x, y }); };
      return <View style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <EpubPageViewer chapters={chapters} pageNumber={1} fontSize={20} fontFamily="Georgia" marginSize={20} textColor={palette.text} backgroundColor={palette.background}
          onDocumentLongPress={select} onPageInfo={i => { if (i.layoutReady) setReady(true); }} studyRequest={request}
          onStudyResult={r => { if (r.id === id.current) setPopup(r.anchor ? { anchor: r.anchor, text: r.text } : { error: r.message }); }} />
        {!popup ? <ReadingTouchZones onPreviousPage={() => {}} onNextPage={() => {}} onToggleControls={() => {}} onLongPressText={select} /> : null}
        {popup ? <HighlightSelectionPopup quote={popup.anchor?.quote ?? null} error={popup.error ?? null} busy={!!popup.busy} palette={palette} bottom={12}
          onColor={c => window.fixture.colors.push([c, popup.anchor.quote])} onAdjust={op => setRequest({ id: ++id.current, type: 'studyAdjust', anchor: popup.anchor, op })} onNote={() => {}} onShare={() => {}} onCancel={() => setPopup(null)}
          lookup={popup.anchor ? <LookupActions text={popup.text} context={popup.anchor.prefix + popup.anchor.quote + popup.anchor.suffix} target={state.target} busy={false} palette={palette} /> : null} /> : null}
      </View>;
    }
    createRoot(document.getElementById('root')).render(<App />);`;
  const stub = { name: 'stubs', setup(build) {
    build.onResolve({ filter: /^@expo\/vector-icons$/ }, () => ({ path: 'icons', namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Ionicons = () => null;' }));
    build.onResolve({ filter: /StudyPanelControls$/ }, () => ({ path: 'study', namespace: 'study' }));
    build.onLoad({ filter: /.*/, namespace: 'study' }, () => ({ contents: "export const studyColorNames={yellow:'Amarelo',green:'Verde',blue:'Azul',pink:'Rosa',purple:'Roxo'};export const studyColorSwatches={yellow:'#F2D66F',green:'#A6D8AF',blue:'#A5CEEF',pink:'#F0B7CE',purple:'#C7B6E6'};" }));
  } };
  await esbuild.build({ stdin: { contents: entry, resolveDir: root, sourcefile: 'lookup-fixture.jsx', loader: 'jsx' }, outfile: path.join(out, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic',
    alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, plugins: [stub], logLevel: 'error' });
  const server = http.createServer((req, res) => {
    if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, 'fixture.js')).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script src="/fixture.js"></script></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-lookup-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} await wait(100); }
    assert(port, 'Chrome unavailable');
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let seq = 0; const jobs = new Map(), errors = [], requests = [], frames = new Set();
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data), job = jobs.get(m.id);
      if (job) { jobs.delete(m.id); m.error ? job.reject(Error(m.error.message)) : job.resolve(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      else if (m.method === 'Target.attachedToTarget') frames.add(m.params.sessionId);
      else if (m.method === 'Target.detachedFromTarget') frames.delete(m.params.sessionId);
      else if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
    };
    const command = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => { const id = ++seq; jobs.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    const evaluate = async expression => { const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    const until = async (expression, label) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await wait(100); } throw Error(label + ': ' + await evaluate('document.body.innerText.slice(0,400)') + ' ' + errors.join('|')); };
    const mouse = (type, x, y) => command('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const named = label => `[...document.querySelectorAll('[role="button"]')].find(b=>b.getAttribute('aria-label')?.startsWith(${JSON.stringify(label)}))`;
    const click = async label => {
      await until(`Boolean(${named(label)})`, 'button ' + label);
      const p = await evaluate(`(()=>{const b=${named(label)};b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()`);
      assert.ok(p.hit, label + ' is reachable by the mouse'); await mouse('mousePressed', p.x, p.y); await mouse('mouseReleased', p.x, p.y); await wait(150);
    };
    // The book frame is sandboxed on purpose: the page cannot read it, so the debugger evaluates inside it.
    const inBook = async expression => {
      for (const frame of [...frames].reverse()) {
        const r = await command('Runtime.evaluate', { expression: `document.querySelector('.epub-chapter')?(${expression}):null`, returnByValue: true }, frame).catch(() => null);
        if (r && !r.exceptionDetails && r.result.value) return r.result.value;
      }
      return null;
    };
    // Screen position of a word inside the book frame, then a real press-and-hold on it.
    const hold = async (paragraph, word) => {
      const inside = await inBook(`(()=>{const n=document.querySelectorAll('.epub-chapter p')[${paragraph === 'en' ? 0 : 1}].firstChild,i=n.data.indexOf(${JSON.stringify(word)}),r=document.createRange();r.setStart(n,i);r.setEnd(n,i+${word.length});const b=r.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      assert.ok(inside, 'word in the book: ' + word);
      const frame = await evaluate(`(()=>{const o=document.querySelector('iframe').getBoundingClientRect();return {x:o.left,y:o.top}})()`), p = { x: frame.x + inside.x, y: frame.y + inside.y };
      await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y); await wait(800); await mouse('mouseReleased', p.x, p.y);
      await until(`Boolean(window.fixture.popup?.anchor||window.fixture.popup?.error)`, 'selection of ' + word);
      assert.equal(await evaluate('window.fixture.popup.anchor?.quote'), word);
    };
    const capture = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const fits = async label => {
      const bad = await evaluate(`(()=>{const p=document.querySelector('[aria-label="Grifar trecho"]'),r=p.getBoundingClientRect(),out=[];if(r.left<0||r.right>innerWidth+.5||r.top<0||r.bottom>innerHeight+.5)out.push('popup '+JSON.stringify(r));p.querySelectorAll('[role="button"]').forEach(b=>{const q=b.getBoundingClientRect();if(q.height<43.5)out.push(b.ariaLabel+' height '+q.height);if(q.left<r.left||q.right>r.right+.5)out.push(b.ariaLabel+' overflows');if(b.scrollWidth>b.clientWidth+1)out.push(b.ariaLabel+' text cut')});return out})()`);
      assert.deepEqual(bad, [], label);
    };
    const size = (width, height) => command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const load = async () => { await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?${Date.now()}` }); await until(`window.fixture?.ready===true`, 'book ready'); await wait(400); };
    await command('Runtime.enable'); await command('Page.enable'); await command('Network.enable');
    await command('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

    for (const [width, height] of [[390, 844], [320, 640], [1280, 800]]) {
      await size(width, height); await load(); await hold('en', 'wisdom'); await fits(`${width} px`); await capture(`popup-${width}`);
      const order = await evaluate(`[...document.querySelectorAll('[aria-label="Grifar trecho"] [role="button"]')].map(b=>b.getAttribute('aria-label'))`);
      assert.deepEqual(order.slice(-5), ['Adicionar nota', 'Compartilhar', 'Ajustar trecho', 'Definir no Wikcionário (abre o navegador)', 'Traduzir no Google Tradutor (abre outra aba)']);
      await click('Definir'); await click('Traduzir');
      const opened = await evaluate('window.opened');
      assert.deepEqual(opened, [
        { url: 'https://pt.wiktionary.org/w/index.php?title=Especial:Pesquisar&go=Ir&search=wisdom', target: '_blank', features: 'noopener,noreferrer' },
        { url: 'https://translate.google.com/?sl=auto&tl=pt&op=translate&text=wisdom', target: '_blank', features: 'noopener,noreferrer' }], 'only the selected word, without opener or referrer');
      assert.equal(await evaluate('window.fixture.popup.anchor.quote'), 'wisdom', 'the selection survives looking up');
      await click('Grifar em verde'); assert.deepEqual(await evaluate('window.fixture.colors'), [['green', 'wisdom']], 'highlighting still works after looking up');
    }

    await size(390, 844); await load(); await evaluate("window.fixture.set({target:'es'})"); await hold('en', 'age');
    await click('Ajustar'); await click('Palavra depois'); await until(`window.fixture.popup.anchor?.quote==='age of'`, 'longer selection');
    await click('Traduzir'); assert.equal((await evaluate('window.opened.at(-1).url')), 'https://translate.google.com/?sl=auto&tl=es&op=translate&text=age%20of', 'short passage and chosen target');
    await click('Cancelar'); await evaluate("window.fixture.set({target:'pt'})");

    await size(320, 640); await hold('pt', 'saudade'); const before = await evaluate('window.opened.length');
    await click('Traduzir'); await until(`document.body.innerText.includes('parece estar em português')`, 'same language notice');
    assert.equal(await evaluate('window.opened.length'), before); await fits('same language at 320 px'); await capture('same-language-320');
    await click('Para Inglês'); assert.equal(await evaluate('window.opened.at(-1).url'), 'https://translate.google.com/?sl=auto&tl=en&op=translate&text=saudade');

    await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    const online = await evaluate('window.opened.length');
    for (const name of ['Definir', 'Traduzir']) {
      if (name === 'Traduzir') { await click('Cancelar'); await hold('en', 'wisdom'); }
      await click(name); await until(`document.querySelector('[role="alert"]')?.textContent.includes('Sem internet')`, name + ' offline message');
    }
    assert.equal(await evaluate('window.opened.length'), online, 'offline opens nothing'); await fits('offline'); await capture('offline-320');
    await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await click('Definir'); await until(`!document.querySelector('[role="alert"]') && window.opened.length===${online + 1}`, 'works again online');

    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter(url => /wiktionary|translate\.google/.test(url)), [], 'the page itself contacts no dictionary or translator');
    console.log('PASS text lookup in Chromium (1280/390/320 px): real press-and-hold, popup order and 44 px targets, only the selected text in a new tab without opener/referrer, short passage and target language, same-language choice, offline message and recovery, highlight preserved. Captures in .expo/text-lookup-web.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
