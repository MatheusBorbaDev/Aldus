// Sync notice and state over the reader's real controls in Chromium (30/11/2026): 1280, 390 and 320 px and text 130%. Real ReaderControls
// and ReaderSyncStatus with a controlled sync; real mouse. Not the Android font scale, a real account or a real book.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'sync-status-web'); fs.mkdirSync(out, { recursive: true });
  const entry = `
    import React from 'react'; import { createRoot } from 'react-dom/client'; import { Text, View } from 'react-native'; import { SafeAreaProvider } from 'react-native-safe-area-context';
    import { ReaderControls } from './src/presentation/components/ReaderControls'; import { ReaderSyncStatus } from './src/presentation/components/reader/ReaderSyncStatus';
    import { useReaderStore } from './src/presentation/stores/readerStore'; import { syncFixture } from 'sync-fixture';
    window.clicks = []; window.reloads = 0; useReaderStore.setState({ controlsVisible: true, progress: 0.7 });
    function App() {
      const [, tick] = React.useState(0), store = useReaderStore(); window.fixture = { set: v => { Object.assign(syncFixture, v); tick(n => n + 1); }, store: v => useReaderStore.setState(v), sync: syncFixture };
      const log = name => () => window.clicks.push(name);
      return <SafeAreaProvider><View style={{ flex: 1 }}><View style={{ flex: 1 }}><View style={{ position: 'absolute', inset: 0, padding: 24 }}><Text>{'Ao verme que primeiro roeu as frias carnes do meu cadáver. '.repeat(30)}</Text></View>
        <ReaderControls visible={store.controlsVisible} layoutMode="overlay" title="Memórias Póstumas de Brás Cubas" chapterTitle="Óbito do autor" progress={store.progress} timeLeftLabel="cerca de 2 min por página · 3 h no livro" pageNumber={70} totalPages={100} accent="#854" text="#222" secondaryText="#555" background="#fff"
          onBack={log('back')} onSettings={log('settings')} onSearch={log('search')} onContents={log('contents')} onStudy={log('study')} onProgressChange={() => {}} onPagePrevious={log('previous')} onPageNext={log('next')} /></View>
        <ReaderSyncStatus bookId="b" ready onReload={() => window.reloads++} /></View></SafeAreaProvider>;
    }
    createRoot(document.getElementById('root')).render(<App />);`;
  const modules = {
    'sync-fixture': 'export const syncFixture={state:"synced",choice:null,answers:[],bookSyncState:()=>syncFixture.state,positionChoice:()=>syncFixture.choice,choosePosition:async(id,t)=>{syncFixture.answers.push(t);syncFixture.choice=null;}};',
    controls: 'import{syncFixture}from"sync-fixture";export const useLibrarySync=()=>syncFixture;',
    theme: 'import{appPalettes}from"theme-tokens";const palette={surface:"#fffdf8",background:"#f6f1e7",border:"#d9cdb8",text:"#2b2118",secondaryText:"#6b5a49",accent:"#8f4528",danger:"#a3261b",separator:"#d9cdb8",panel:"#fffdf8",accentSoft:"#f1e2d3",overlay:"#0008"};export const useAppTheme=()=>({palette});export const useResolvedAppTheme=()=>"light";export const useAppPaletteName=()=>"classic";',
    'theme-tokens': 'export const appPalettes={};',
    icons: 'import React from"react";import{Text}from"react-native-web";export const Ionicons=({size,color})=>React.createElement(Text,{style:{fontSize:size,lineHeight:size+2,color}},"•");export default Ionicons;',
  };
  const stub = { name: 'stubs', setup(b) {
    const map = [[/^sync-fixture$/, 'sync-fixture'], [/^theme-tokens$/, 'theme-tokens'], [/LibrarySyncControls$/, 'controls'], [/AppThemeContext$/, 'theme'], [/^@expo\/vector-icons/, 'icons']];
    for (const [filter, name] of map) b.onResolve({ filter }, () => ({ path: name, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: name }) => ({ contents: modules[name], resolveDir: root }));
  } };
  await require('../.expo/reader-matrix-tools/node_modules/esbuild').build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, outfile: path.join(out, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic',
    alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, loader: { '.js': 'jsx' }, plugins: [stub], logLevel: 'error' });
  const server = http.createServer((req, res) => {
    if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, 'fixture.js')).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script src="/fixture.js"></script></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-sync-web-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} await wait(100); }
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let seq = 0; const jobs = new Map(), errors = [];
    ws.onmessage = ({ data }) => { const m = JSON.parse(data), job = jobs.get(m.id); if (job) { jobs.delete(m.id); m.error ? job.reject(Error(m.error.message)) : job.resolve(m.result); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
    const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; jobs.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => { const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    const until = async (expression, label) => { for (let i = 0; i < 80; i++) { if (await evaluate(expression)) return; await wait(100); } throw Error(label + ': ' + await evaluate('document.body.innerText.slice(0,300)') + errors.join('|')); };
    const mouse = (type, p) => command('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    const named = label => `[...document.querySelectorAll('[role="button"]')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)})`;
    const click = async label => { const p = await evaluate(`(()=>{const b=${named(label)},r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()`); assert.ok(p.hit, label + ' receives the click'); await mouse('mousePressed', p); await mouse('mouseReleased', p); await wait(150); };
    const capture = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await command('Runtime.enable'); await command('Page.enable');
    for (const [width, height, scale] of [[1280, 800, 1], [390, 844, 1], [320, 640, 1], [390, 844, 1.3], [320, 640, 1.3]]) {
      const label = `${width}px x${scale}`;
      await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?${label}` }); await until('Boolean(window.fixture) && document.body.innerText.includes("Sincronizado")', label);
      const enlarge = () => scale === 1 ? null : evaluate(`document.querySelectorAll('[dir="auto"]').forEach(t=>{if(t.dataset.big)return;t.dataset.big=1;const s=getComputedStyle(t);t.style.fontSize=parseFloat(s.fontSize)*${scale}+'px';t.style.lineHeight=(parseFloat(s.lineHeight)||parseFloat(s.fontSize)*1.3)*${scale}+'px'})`);
      for (const state of ['synced', 'syncing', 'pending', 'error', 'decision']) {
        await evaluate(`window.fixture.set({state:'${state}'})`); await wait(80); await evaluate(`document.querySelectorAll('[data-big]').forEach(t=>{delete t.dataset.big;t.style.fontSize='';t.style.lineHeight=''})`); await enlarge(); await wait(60);
        // The label is inside the screen and over no button, slider or text of the controls.
        const bad = await evaluate(`(()=>{const pills=[...document.querySelectorAll('[dir="auto"]')].filter(t=>/^(Sincroniz|Pendente:|Erro ao|Há uma escolha)/.test(t.textContent));if(pills.length!==1)return ['pills '+pills.length];const pill=pills[0].parentElement,r=pill.getBoundingClientRect(),out=[];if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)out.push('outside '+JSON.stringify(r));const over=e=>{const q=e.getBoundingClientRect();return q.width&&q.height&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top};document.querySelectorAll('[role="button"],[role="slider"],input').forEach(b=>{if(over(b))out.push('covers '+(b.getAttribute('aria-label')||b.tagName))});[...document.querySelectorAll('[dir="auto"]')].filter(t=>!pill.contains(t)&&/% lido|Página 70/.test(t.textContent)&&!t.querySelector('[dir]')).forEach(t=>{if(over(t))out.push('covers '+t.textContent)});return out})()`);
        assert.deepEqual(bad, [], `${label} ${state}`);
      }
      if (scale === 1.3 || width === 390) await capture(`state-${width}-${scale}`);
      await evaluate('window.clicks.length=0'); await click('Próxima página'); assert.deepEqual(await evaluate('window.clicks'), ['next'], 'the controls still work under the state');
      await evaluate("window.fixture.set({choice:{here:.7,there:.3}})"); await until(`Boolean(${named('Ir para 30%')})`, 'question'); await enlarge(); await wait(80);
      const card = await evaluate(`(()=>{const a=${named('Ir para 30%')},b=${named('Ficar em 70%')},c=a.parentElement.parentElement.getBoundingClientRect(),out=[];if(c.left<0||c.right>innerWidth+.5||c.top<0||c.bottom>innerHeight)out.push('card '+JSON.stringify(c));for(const x of [a,b]){const q=x.getBoundingClientRect();if(q.height<43.5)out.push('height '+q.height);if(q.right>c.right||x.scrollWidth>x.clientWidth+1)out.push('cut '+x.ariaLabel)}if(/Sincronizado/.test(document.body.innerText))out.push('state and question together');const box=a.parentElement.parentElement;for(const t of box.querySelectorAll('[dir="auto"]')){const q=t.getBoundingClientRect();for(const y of [q.top+2,q.bottom-2])if(!box.contains(document.elementFromPoint(q.left+q.width/2,y)))out.push('hidden '+t.textContent.slice(0,30))}for(const x of document.querySelectorAll('[role="button"]')){if(box.contains(x))continue;const q=x.getBoundingClientRect();if(q.width&&q.left<c.right&&q.right>c.left&&q.top<c.bottom&&q.bottom>c.top)out.push('covers '+x.ariaLabel)}return {out,width:c.width}})()`);
      assert.deepEqual(card.out, [], label); assert.ok(card.width <= 562, 'card width on the PC: ' + card.width); if (width !== 1280 || scale === 1) await capture(`question-${width}-${scale}`);
      await evaluate('window.clicks.length=0'); await click(await evaluate(`[...document.querySelectorAll('[role="button"]')].map(b=>b.ariaLabel).find(l=>/^Voltar/.test(l))`)); assert.deepEqual(await evaluate('window.clicks'), ['back'], 'Back works with the question open');
      await click('Ficar em 70%'); assert.deepEqual(await evaluate('[window.fixture.sync.answers.at(-1),window.reloads]'), ['local', 0]);
      await evaluate("window.fixture.store({controlsVisible:false});window.fixture.set({choice:{here:null,there:.9}})"); await until(`Boolean(${named('Ir para 90%')})`, 'question without the controls'); await click('Ir para 90%');
      assert.deepEqual(await evaluate('[window.fixture.sync.answers.at(-1),window.reloads]'), ['remote', 1]); await wait(100); assert.doesNotMatch(await evaluate('[...document.querySelectorAll(\'[dir="auto"]\')].map(t=>t.textContent).join("|")'), /Sincronizado|escolha pendente/, 'nothing over the text while reading');
    }
    assert.deepEqual(errors, []);
    console.log('PASS sync in the reader (Chromium 1280/390/320 px, text 130%): five states inside the screen, over no control or counter; question fits, 44 px answers, real clicks, reopens only when going there; nothing over the text while reading. Captures in .expo/sync-status-web.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
