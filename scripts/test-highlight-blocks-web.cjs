// GRIFO 03 (30/11/2026; corrigido em 03/12): com o título colado ao parágrafo no arquivo ("1Parágrafo"), "Tirar a última" e "Tirar a primeira"
// respeitam a troca de bloco. Página real do leitor no Chromium, com mensagens capturadas como no Android.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process'), http = require('node:http');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const load = require('./community-test-loader.cjs')({ '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {} } } });
const { createEpubReaderDocument } = load('src/presentation/components/EpubReaderDocument.ts');
const chapterHtml = '<h2>1</h2><p>Parágrafo seguinte com mais palavras.</p><h2>Fim</h2><p>Depois.</p>';
const html = createEpubReaderDocument([{ id: 'c1', bookId: 'b', title: 'Um', html: chapterHtml, orderIndex: 0, characterCount: chapterHtml.length }],
  { fontSize: 18, fontFamily: 'Georgia', marginSize: 20, textColor: '#2b2b2b', backgroundColor: '#f5ebd9', scriptNonce: 'abcdef0123456789abcdef' })
  .replace(/<script nonce="([^"]+)">/, '<script nonce="$1">window.messages=[];window.ReactNativeWebView={postMessage:function(x){messages.push(JSON.parse(x));}};');
const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-grifo03-')), chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 120; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; if (port) break; } catch {} await wait(150); }
    const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pending = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)(m.result); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const k = ++id; pending.set(k, r); ws.send(JSON.stringify({ id: k, method, params })); });
    const ev = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description); return r.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port }); await wait(1500);
    const result = await ev(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms)), start = messages.length, study = id => messages.slice(start).filter(m => m.type === 'study' && m.id === id).at(-1);
      const h2 = document.querySelector('.epub-chapter h2').firstChild, p = document.querySelector('.epub-chapter p').firstChild;
      window.readerStudy({ type: 'studySelection', id: 1, enabled: true });
      const range = document.createRange(); range.setStart(h2, 0); range.setEnd(p, 'Parágrafo'.length);
      window.getSelection().removeAllRanges(); window.getSelection().addRange(range); await sleep(1000);
      const captured = study(1);
      window.readerStudy({ type: 'studyAdjust', id: 2, anchor: captured.anchor, op: 'shrinkEnd' }); const end = study(2);
      window.readerStudy({ type: 'studyAdjust', id: 3, anchor: captured.anchor, op: 'shrinkStart' }); const begin = study(3);
      window.readerStudy({ type: 'studyAdjust', id: 4, anchor: end.anchor, op: 'shrinkEnd' }); const single = study(4);
      return { captured: captured.anchor.quote, end: end.anchor.quote, begin: begin.anchor.quote, single: single.anchor.quote, status: [captured.status, end.status, begin.status] };
    })()`);
    assert.equal(result.captured, '1Parágrafo', 'o trecho colado chega como no arquivo');
    assert.equal(result.end, '1', 'Tirar a última respeita a troca de bloco');
    assert.equal(result.begin, 'Parágrafo', 'Tirar a primeira também');
    assert.equal(result.single, '1', 'uma palavra só não some');
    console.log('PASS highlight blocks (Chromium): "1Parágrafo" sem espaço no arquivo; Tirar a última vira "1", Tirar a primeira vira "Parágrafo", e uma palavra só fica. Página real do leitor.');
  } finally { ws?.close(); chrome.kill(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
