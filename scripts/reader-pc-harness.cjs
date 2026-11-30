// O leitor do site, como é publicado (export de dist/), no Chromium: conta fictícia, nada sai do navegador e os livros são criados aqui.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process'), http = require('node:http');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const UID = '77777777-7777-4777-8777-777777777777';

const WORDS = 'a casa do rio guardava cartas antigas e ninguém sabia quem as tinha escrito naquela tarde de chuva enquanto a cidade dormia o menino abriu a janela para ouvir o vento entre as árvores altas do quintal depois voltou devagar com um livro debaixo do braço e contou aos irmãos uma história sobre mapas ilhas e estrelas que mudavam de lugar'.split(' ');
/** Texto sempre igual, sem nenhum livro real. Cada parágrafo começa com um número, para saber que trecho está na tela. */
function paragraph(number, words = 70) {
  let seed = number * 7919 + 13; const out = [];
  for (let i = 0; i < words; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; out.push(WORDS[seed % WORDS.length]); }
  return `Parágrafo ${number}: ${out.join(' ')}.`;
}

async function makeEpub({ chapters = 6, paragraphs = 24, title = 'Livro fictício do PC' } = {}) {
  const JSZip = require('jszip'), zip = new JSZip(); let count = 0;
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const names = Array.from({ length: chapters }, (_, i) => `c${i + 1}`);
  zip.file('OEBPS/content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">fixture-${title.length}</dc:identifier><dc:title>${title}</dc:title><dc:creator>Autora Fictícia</dc:creator><dc:language>pt-BR</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${names.map(n => `<item id="${n}" href="${n}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${names.map(n => `<itemref idref="${n}"/>`).join('')}</spine></package>`);
  const page = body => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="pt-BR"><head><title>${title}</title></head><body>${body}</body></html>`;
  zip.file('OEBPS/nav.xhtml', page(`<nav epub:type="toc"><ol>${names.map((n, i) => `<li><a href="${n}.xhtml">Capítulo ${i + 1}</a></li>`).join('')}</ol></nav>`));
  names.forEach((n, i) => zip.file(`OEBPS/${n}.xhtml`, page(`<h1>Capítulo ${i + 1}</h1>${Array.from({ length: paragraphs }, () => `<p>${paragraph(++count)}</p>`).join('')}`)));
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makePdf({ pages = 24 } = {}) {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman);
  let count = 0;
  for (let n = 1; n <= pages; n++) {
    const page = pdf.addPage([595, 842]); let y = 770;
    for (let block = 0; block < 4; block++) {
      const words = paragraph(++count, 85).split(' '); let line = '';
      for (const word of [...words, null]) {
        if (word !== null && font.widthOfTextAtSize(`${line} ${word}`, 12) < 455) { line = line ? `${line} ${word}` : word; continue; }
        page.drawText(line, { x: 70, y, size: 12, font }); y -= 17; line = word ?? '';
      }
      y -= 12;
    }
    page.drawText(String(n), { x: 292, y: 30, size: 10, font });
  }
  return Buffer.from(await pdf.save());
}

/** Quadrinho com três páginas de cor lisa. */
async function makeCbz() {
  const JSZip = require('jszip'), { PNG } = require('pngjs'), zip = new JSZip();
  for (let n = 1; n <= 3; n++) { const png = new PNG({ width: 60, height: 90 }); for (let i = 0; i < png.data.length; i += 4) png.data.set([60 * n, 90, 140, 255], i); zip.file(`pagina-${n}.png`, PNG.sync.write(png)); }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Páginas deitadas (apresentação). */
async function makeWidePdf() {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman);
  for (let n = 1; n <= 4; n++) pdf.addPage([960, 540]).drawText(`Slide ${n}`, { x: 60, y: 420, size: 40, font });
  return Buffer.from(await pdf.save());
}

async function cdp(url) {
  const socket = new WebSocket(url); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  const pending = new Map(), listeners = []; let id = 0;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data), waiting = pending.get(message.id);
    if (waiting) { pending.delete(message.id); if (message.error) waiting.reject(Error(message.error.message)); else waiting.resolve(message.result); } else listeners.forEach(listener => listener(message));
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); socket.send(JSON.stringify({ id: n, method, params })); });
  return { command, on: listener => listeners.push(listener), close: () => socket.close() };
}

/**
 * Abre o app exportado em `dist`, com os cabeçalhos de segurança que vão ao ar (`_headers`). `live` abre o site publicado em vez do
 * export, com a mesma conta fictícia e sem falar com o servidor. `fn` recebe as ferramentas; tudo é fechado no fim, mesmo quando falha.
 */
async function withReader({ dist = path.resolve('dist'), shots, width = 1440, height = 900, live = null, project: liveProject = null }, fn) {
  const published = live ? [] : fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).map(line => line.trim().match(/^([^:]+): (.*)$/)).filter(Boolean);
  const entry = live ? null : fs.readdirSync(path.join(dist, '_expo/static/js/web')).find(name => name.startsWith('entry-'));
  const project = live ? [null, liveProject] : fs.readFileSync(path.join(dist, '_expo/static/js/web', entry), 'utf8').match(/https:\/\/([a-z0-9-]+)\.supabase\.co/); assert.ok(project, 'exporte o site antes: npm run export:web');
  fs.mkdirSync(shots, { recursive: true });
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm' };
  const server = http.createServer((req, res) => {
    const where = new URL(req.url, 'http://fixture').pathname; let target = path.resolve(dist, '.' + decodeURIComponent(where));
    if (!target.startsWith(dist + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(dist, where === '/' ? 'index.html' : 'app.html');
    for (const [, name, value] of published) res.setHeader(name, value);
    res.setHeader('Content-Type', types[path.extname(target)] ?? 'application/octet-stream'); fs.createReadStream(target).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = live ?? `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-reader-pc-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process', '--remote-debugging-port=0', `--window-size=${width},${height}`, `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let client; const errors = [], blocked = [];
  try {
    let port; for (let i = 0; i < 100 && !port; i++) { const file = path.join(profile, 'DevToolsActivePort'); if (fs.existsSync(file)) port = fs.readFileSync(file, 'utf8').split('\n')[0]; else await wait(100); } assert.ok(port, 'Chrome');
    client = await cdp((await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(tab => tab.type === 'page').webSocketDebuggerUrl);
    // Bloqueios da CSP na página, nos workers e no iframe do livro.
    client.on(message => { if (message.method === 'Audits.issueAdded' && message.params.issue.code === 'ContentSecurityPolicyIssue') { const d = message.params.issue.details.contentSecurityPolicyIssueDetails; blocked.push({ directive: d.violatedDirective, url: d.blockedURL ?? '', type: d.contentSecurityPolicyViolationType }); } });
    client.on(message => { if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description?.slice(0, 400) ?? message.params.exceptionDetails.text); });
    await client.command('Page.enable'); await client.command('Runtime.enable'); await client.command('Audits.enable');
    await client.command('Page.addScriptToEvaluateOnNewDocument', { source: `if (window.top === window) {
      const uid = '${UID}', user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'leitora@example.invalid', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString(), factors: [] };
      const token = [btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), btoa(JSON.stringify({ sub: uid, exp: Math.floor(Date.now() / 1000) + 86400 })), 'fixture'].join('.');
      localStorage.setItem('sb-${project[1]}-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture-only', token_type: 'bearer', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user }));
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, options) => {
        const url = typeof input === 'string' ? input : input.url ?? String(input), json = value => Promise.resolve(new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }));
        if (url.includes('/auth/v1/user')) return json(user);
        if (url.includes('/rest/v1/profiles')) return json({ id: uid, username: 'leitora_ficticia', display_name: 'Leitora fictícia', role: 'user', account_status: 'active' });
        if (url.includes('/rest/v1/user_')) return json([]);
        if (url.includes('.supabase.co/')) return Promise.resolve(new Response('{}', { status: 404 }));
        if (/^https?:/.test(url) && !url.startsWith(location.origin)) return Promise.reject(Error('External requests blocked'));
        return originalFetch(input, options);
      };
      setInterval(() => { const b = [...document.querySelectorAll('[role="button"]')].find(e => ['Continuar', 'Entendi'].includes((e.getAttribute('aria-label') || e.textContent || '').trim())); if (b) b.click(); }, 150);
    }` });
    const evaluate = async expression => {
      const result = await client.command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(`${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}\n${expression.slice(0, 200)}`);
      return result.result.value;
    };
    // O documento do livro fica num iframe isolado; o CDP cria um contexto só para ler o que está na tela dele.
    const inBook = async expression => {
      const tree = (await client.command('Page.getFrameTree')).frameTree, frame = tree.childFrames?.[0]?.frame; assert.ok(frame, 'iframe do livro');
      const { executionContextId } = await client.command('Page.createIsolatedWorld', { frameId: frame.id });
      const result = await client.command('Runtime.evaluate', { expression, contextId: executionContextId, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const tools = {
      client, evaluate, inBook, errors, blocked, wait, origin,
      text: () => evaluate('document.body?.innerText ?? ""'),
      shot: async name => { fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await client.command('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
      size: async (w, h, mobile = false) => { await client.command('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await wait(900); },
      until: async (check, label = String(check), timeout = 45000) => {
        const start = Date.now();
        while (Date.now() - start < timeout) { try { if (typeof check === 'string' ? (await tools.text()).includes(check) : await check()) return; } catch { /* a página ainda está mudando */ } await wait(120); }
        await tools.shot('error'); throw Error(`Não apareceu: ${label}\n${(await tools.text()).slice(0, 900)}`);
      },
      go: async (route, label) => { await client.command('Page.navigate', { url: origin + route }); if (label) await tools.until(label); await tools.until(() => evaluate(`document.readyState === 'complete' && !document.body.innerText.includes('Castro Alves') && ![...document.querySelectorAll('[role="button"]')].some(e => e.getAttribute('aria-label') === 'Continuar')`), 'tela de abertura fechada'); await wait(600); },
      click: async label => {
        await tools.until(() => evaluate(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && e.getAttribute('aria-disabled') !== 'true')`), label);
        await evaluate(`[...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).at(-1).click()`); await wait(250);
      },
      there: label => evaluate(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && getComputedStyle(e).visibility !== 'hidden')`),
      /** Tecla de verdade (CDP), com foco onde o navegador deixou. */
      key: async (key, { code = key, shift = false, ctrl = false, text } = {}) => {
        const keyCode = { ' ': 32, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PageUp: 33, PageDown: 34, Home: 36, End: 35, Tab: 9, Enter: 13 }[key] ?? key.toUpperCase().charCodeAt(0);
        const event = { key, code: key === ' ' ? 'Space' : code, windowsVirtualKeyCode: keyCode, modifiers: (shift ? 8 : 0) | (ctrl ? 2 : 0) };
        await client.command('Input.dispatchKeyEvent', { type: text || key === ' ' || key.length === 1 ? 'keyDown' : 'rawKeyDown', ...(key.length === 1 && !ctrl ? { text: text ?? key } : key === 'Enter' ? { text: '\r' } : {}), ...event });
        await client.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event }); await wait(60);
      },
      // Posições inteiras: com meio pixel, o Chrome ignora o arraste simulado.
      mouse: (type, x, y, extra = {}) => client.command('Input.dispatchMouseEvent', { type, x: Math.round(x), y: Math.round(y), button: type === 'mouseMoved' && !extra.buttons ? 'none' : type === 'mouseWheel' ? 'none' : 'left', clickCount: type === 'mouseWheel' ? 0 : 1, ...extra }),
      importBook: async (name, type, buffer) => {
        await tools.go('/library', () => evaluate(`!!document.querySelector('[aria-label="Adicionar livros"], [aria-label="Adicionar"], [aria-label="Importar arquivo"]') || document.body.innerText.includes('Biblioteca')`)); await wait(1500);
        const before = await tools.books();
        await evaluate(`(async () => {
          const bytes = Uint8Array.from(atob(${JSON.stringify(buffer.toString('base64'))}), c => c.charCodeAt(0)), data = new DataTransfer();
          data.items.add(new File([bytes], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
          const all = [...document.querySelectorAll('div')].filter(e => e.getBoundingClientRect().width > 600).reverse();
          for (const target of all) { const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }); target.dispatchEvent(event); if (event.defaultPrevented) return true; }
          throw Error('nenhum lugar aceitou o arquivo');
        })()`);
        await tools.until(async () => (await tools.books()).length > before.length, `importar ${name}`, 90000);
        return (await tools.books()).find(book => !before.some(old => old.id === book.id)).id;
      },
      books: () => evaluate(`(async () => {
        const found = [];
        for (const { name } of await indexedDB.databases()) {
          const db = await new Promise((resolve, reject) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
          for (const store of db.objectStoreNames) if (/^books?$/i.test(store)) found.push(...await new Promise((resolve, reject) => { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => resolve(all.result); all.onerror = () => reject(all.error); }));
          db.close();
        }
        return found.filter(book => book && typeof book.id === 'string').map(book => ({ id: book.id, title: book.title, type: book.mimeType }));
      })()`),
    };
    await tools.size(width, height);
    return await fn(tools);
  } finally {
    client?.close(); chrome.kill(); await wait(400); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    if (path.dirname(fs.realpathSync(profile)).toLowerCase() === fs.realpathSync(os.tmpdir()).toLowerCase() && path.basename(profile).startsWith('aldus-reader-pc-')) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

module.exports = { withReader, makeCbz, makeEpub, makePdf, makeWidePdf, paragraph, wait };
