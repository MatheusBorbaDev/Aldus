// Tabela da Leitura Livre no documento real do leitor, no Chromium (14/12/2026): 320 e 392 px, páginas e rolagem, letra comum e grande.
// Cabe na largura (nada cortado nem rolagem lateral), uma tabela longa passa de uma página para a outra sem perder linha, a letra é a do
// leitor, nenhuma palavra é cortada no meio e, quando a tabela não cabe, cada linha vira uma ficha. Não é teste de aparelho.
const assert = require('node:assert/strict'), cp = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), ts = require('typescript');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file); const exports = {}; cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name.startsWith('@/') || name.startsWith('.')) { const base = name.startsWith('@/') ? name.slice(2) : path.posix.join(path.posix.dirname(file), name); for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return load(base + ext); }
    return require(name);
  }, exports); return exports;
}
const { createEpubReaderDocument } = load('src/presentation/components/EpubReaderDocument.ts'), { buildPdfReflowDocument, toStoredReflowChapters } = load('src/data/local/PdfReflowDocumentBuilder.ts');
const at = (text, x, y, more = {}) => ({ text, direction: 'ltr', x, y, width: text.length * 5.5, height: 12, fontName: 'f', hasEOL: false, ...more });
const sentence = 'Uma frase comum do livro, escrita antes e depois da tabela, para ocupar a linha inteira da página.';
const names = Array.from({ length: 36 }, (_, n) => [`Cidade ${n + 1}`, `Descrição número ${n + 1} da cidade`, `${1800 + ((n * 37) % 120)}`]);
const items = [at(sentence, 70, 800), at('Cidade', 70, 770, { bold: true }), at('Descrição', 180, 770, { bold: true }), at('Ano', 440, 770, { bold: true }), ...names.flatMap((row, n) => row.map((cell, c) => at(cell, [70, 180, 440][c], 752 - n * 18))), at(sentence, 70, 70)];
const built = buildPdfReflowDocument([{ pageNumber: 1, pageWidth: 595, pageHeight: 842, images: [], textItems: items }], 1), table = built.chapters[0].blocks.find(block => block.type === 'table');
assert.equal(table.rows.length, 37); assert.equal(table.header, true);
const chapters = toStoredReflowChapters('livro', built), wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-reflow-table-')), shots = process.argv[2];
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--allow-file-access-from-files', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} await wait(100); }
    assert(port, 'Chrome unavailable');
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const jobs = new Map(); ws.onmessage = ({ data }) => { const m = JSON.parse(data), j = jobs.get(m.id); if (j) { jobs.delete(m.id); j(m); } };
    const send = (method, params = {}) => new Promise(r => { const n = ++id; jobs.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert(!r.result.exceptionDetails, JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
    await send('Page.enable');
    for (const [width, fontSize, flow] of [[392, 18, 'paged'], [320, 18, 'paged'], [320, 30, 'paged'], [320, 18, 'scroll']]) {
      const label = `${width}px letra ${fontSize} ${flow}`;
      await send('Emulation.setDeviceMetricsOverride', { width, height: 720, deviceScaleFactor: 2, mobile: true });
      const html = createEpubReaderDocument(chapters, { fontSize, fontFamily: 'Georgia', marginSize: 20, lineHeight: 1.5, paragraphSpacing: 1, textColor: '#e8e2d6', backgroundColor: '#1d1b18' })
        .replace(/<script nonce="([^"]+)">/, '<script nonce="$1">window.messages=[];window.ReactNativeWebView={postMessage:function(x){messages.push(JSON.parse(x))}};');
      const file = path.join(profile, 'book.html'); fs.writeFileSync(file, html); await send('Page.navigate', { url: 'file:///' + file.split(path.sep).join('/') + '?' + Date.now() });
      await wait(200); for (let i = 0; i < 100 && !(await evaluate('(window.messages||[]).some(m=>m.type==="page"&&m.layoutReady)')); i++) await wait(100);
      if (flow === 'scroll') { await evaluate(`window.updateFlow({flow:'scroll'})`); await wait(400); assert.ok(await evaluate(`document.documentElement.classList.contains('reader-scroll')`)); }
      const total = await evaluate('messages.filter(m=>m.type==="page").at(-1).totalPages'), seen = new Set();
      assert.equal(await evaluate(`document.querySelector('td span').ownerDocument.defaultView.getComputedStyle(document.querySelector('td span')).fontSize`), fontSize + 'px', label + ': a letra é a do leitor');
      assert.equal(await evaluate(`document.querySelector('.pdf-reflow-table').classList.contains('is-stacked')`), fontSize === 30, label + ': ficha só quando não cabe');
      // Uma palavra em mais de uma linha teria mais de um retângulo.
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('td span,th span')).flatMap(s=>{const t=s.firstChild.firstChild||s.firstChild,out=[];for(const m of t.data.matchAll(/\\S+/g)){const r=document.createRange();r.setStart(t,m.index);r.setEnd(t,m.index+m[0].length);if(r.getClientRects().length>1)out.push(m[0]);}return out;})`), [], label + ': palavra cortada');
      for (let page = 1; page <= total; page++) {
        await evaluate(`window.goToPage(${page})`); await wait(120);
        const cells = await evaluate(`Array.from(document.querySelectorAll('tr')).map((row,n)=>{const W=innerWidth,H=innerHeight;return Array.from(row.querySelectorAll('span')).map(s=>Array.from(s.getClientRects()).filter(r=>r.width)).map(list=>({n,on:list.every(r=>r.bottom>0&&r.top<H&&r.left>=-1&&r.left<W),out:list.some(r=>r.left>=-1&&r.left<W&&r.bottom>0&&r.top<H&&r.right>W+1)}));}).flat()`);
        assert.ok(!cells.some(cell => cell.out), `${label}: célula cortada na página ${page}`);
        const rows = new Map(); for (const cell of cells) rows.set(cell.n, (rows.get(cell.n) ?? true) && cell.on); for (const [n, on] of rows) if (on) seen.add(n);
        if (shots && page === 1) { const shot = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, `table-${width}-${fontSize}-${flow}.png`), Buffer.from(shot.result.data, 'base64')); }
      }
      assert.ok(total > 1, label + ': a tabela longa ocupa mais de uma página');
      // Na rolagem a tela para em qualquer ponto: ali basta não cortar na largura.
      if (flow === 'paged') assert.equal(seen.size, 37, `${label}: toda linha aparece inteira em alguma página (${seen.size}/37)`);
      // Trocar só a margem ou só a letra com o livro aberto refaz a conta, nos dois sentidos.
      if (width === 320 && flow === 'paged' && fontSize === 18) for (const [change, stacked] of [[{ marginSize: 48 }, true], [{}, false], [{ fontSize: 30 }, true], [{}, false]]) {
        await evaluate(`window.updateTypography(${JSON.stringify({ fontSize, fontFamily: 'Georgia', marginSize: 20, lineHeight: 1.5, paragraphSpacing: 1, ...change })})`); await wait(500);
        assert.equal(await evaluate(`document.querySelector('.pdf-reflow-table').classList.contains('is-stacked')`), stacked, `${label}: ficha depois de mudar ${JSON.stringify(change)}`);
      }
    }
    console.log('PASS Leitura Livre table in the real reader document: 320/392 px, pages and scrolling, common and large letters; nothing cut, 37/37 rows whole on some page. Not a device test.');
  } finally { try { ws?.close(); } catch {} chrome.kill(); await wait(300); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
})().catch(error => { console.error(error); process.exitCode = 1; });
