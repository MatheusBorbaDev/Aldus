// PDF WEB 01, 02 e 03 (01/12/2026): PDF Original, Leitura Livre (texto e imagens) e capa no site exportado (`npm run export:web`), com conta e PDFs fictícios e o
// Supabase simulado; nada sai do computador. Sem argumento, usa o Chrome SEM os recursos que faltam no Firefox 142 e no WebKit 26, retirados da
// página e do worker. `--native` usa o navegador como ele é, e `--browser firefox|webkit` usa os do Playwright (PLAYWRIGHT_BROWSERS_PATH), com
// perfil normal: no modo temporário, o WebKit não guarda arquivos. Não comprova Safari real, iPhone, login ou Drive.
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const pw = require('../.expo/playwright-test/node_modules/playwright-core'), { makePdf, paragraph } = require('./reader-pc-harness.cjs');
const option = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : null; };
const engine = option('--browser') ?? 'chromium', old = engine === 'chromium' && !process.argv.includes('--native');
const dist = path.resolve('dist'), bundles = path.join(dist, '_expo/static/js/web'), shots = path.resolve('.expo/pdf-compat-web'), UID = '77777777-7777-4777-8777-777777777777';
const REMOVE = `for (const C of [Map, WeakMap]) { delete C.prototype.getOrInsert; delete C.prototype.getOrInsertComputed; } delete ReadableStream.prototype.values; delete ReadableStream.prototype[Symbol.asyncIterator];`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.epub': 'application/epub+zip' };

/** A página e o grupo de páginas têm recursos próprios, como em muitos PDFs. Só ao juntá-los o worker precisa de getOrInsertComputed. */
async function sharedPdf(options) {
  const { PDFDocument, PDFName, StandardFonts } = require('pdf-lib'), pdf = await PDFDocument.load(await makePdf(options)), font = await pdf.embedFont(StandardFonts.Courier);
  pdf.catalog.Pages().set(PDFName.of('Resources'), pdf.context.obj({ Font: { Compartilhada: font.ref } }));
  for (const page of pdf.getPages()) assert.ok(page.node.get(PDFName.of('Resources')), 'a página também tem os seus');
  return Buffer.from(await pdf.save());
}

/** Uma cor por imagem: capa (JPEG, página inteira, sem texto), ilustração com fundo transparente, imagem dentro de um bloco com posição própria
 *  e página girada devem aparecer, nesta ordem. O logotipo de todas as páginas e a foto atrás do texto (digitalizada) não. */
const IMAGES = { capa: [200, 30, 30], ilustracao: [30, 150, 30], bloco: [30, 30, 200], girada: [200, 160, 30] };
async function imagesPdf(jpeg) {
  const { PDFDocument, StandardFonts, degrees } = require('pdf-lib'), { PNG } = require('pngjs'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman); let count = 0;
  const png = async (color, hole = false) => { const image = new PNG({ width: 120, height: 80 }); for (let i = 0; i < image.data.length; i += 4) image.data.set([...color, hole && (i / 4) % 120 < 60 ? 0 : 255], i); return PNG.sync.write(image); };
  const text = (page, top, blocks) => { let y = top; for (let block = 0; block < blocks; block++) { let line = ''; for (const word of [...paragraph(++count, 60).split(' '), null]) { if (word !== null && font.widthOfTextAtSize(`${line} ${word}`, 12) < 455) { line = line ? `${line} ${word}` : word; continue; } page.drawText(line, { x: 70, y, size: 12, font }); y -= 17; line = word ?? ''; } y -= 14; } };
  pdf.addPage([595, 842]).drawImage(await pdf.embedJpg(Uint8Array.from(jpeg)), { x: 0, y: 0, width: 595, height: 842 });
  const logo = await pdf.embedPng(await png([120, 120, 120])), add = () => { const page = pdf.addPage([595, 842]); page.drawImage(logo, { x: 450, y: 790, width: 60, height: 40 }); return page; };
  let page = add(); text(page, 760, 2); page.drawImage(await pdf.embedPng(await png(IMAGES.ilustracao, true)), { x: 70, y: 380, width: 180, height: 120 }); text(page, 340, 1);
  const inner = await PDFDocument.create(), small = inner.addPage([20, 20]); small.drawImage(await inner.embedPng(await png(IMAGES.bloco)), { x: 0, y: 0, width: 20, height: 20 });
  // A escala (8x) e a altura estão na matriz do próprio bloco: sem ela, a imagem teria 20 pontos e sumiria. O logotipo vem depois: precisa voltar ao lugar.
  const block = await pdf.embedPage((await PDFDocument.load(await inner.save())).getPage(0), undefined, [8, 0, 0, 8, 0, 340]); page = pdf.addPage([595, 842]); text(page, 760, 2);
  page.drawPage(block, { x: 70, y: 0, xScale: 1, yScale: 1 }); page.drawImage(logo, { x: 450, y: 790, width: 60, height: 40 });
  page = add(); page.drawImage(await pdf.embedPng(await png([250, 240, 225])), { x: 0, y: 0, width: 595, height: 842 }); text(page, 760, 4);
  page = add(); text(page, 760, 1); page.drawImage(await pdf.embedPng(await png(IMAGES.girada)), { x: 70, y: 600, width: 180, height: 60 }); page.setRotation(degrees(90));
  return { bytes: Buffer.from(await pdf.save()), paragraphs: count };
}

(async () => {
  assert.ok(fs.existsSync(path.join(dist, 'app.html')), 'exporte o site antes: npm run export:web'); fs.mkdirSync(shots, { recursive: true });
  const read = name => fs.readFileSync(path.join(bundles, name), 'utf8'), names = fs.readdirSync(bundles).filter(name => name.endsWith('.js'));
  const project = read(names.find(name => name.startsWith('entry-'))).match(/https:\/\/([a-z0-9-]+)\.supabase\.co/)?.[1]; assert.ok(project);
  const workers = names.filter(name => name.startsWith('pdfjs-') && read(name).includes('WorkerMessageHandler')); assert.equal(workers.length, 1, 'o worker do pdf.js no export');
  const headers = fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).map(line => line.trim().match(/^([^:]+): (.*)$/)).filter(Boolean);
  let workerServed = 0;
  const server = http.createServer((req, res) => {
    const where = decodeURIComponent(new URL(req.url, 'http://fixture').pathname); let target = path.resolve(dist, '.' + where);
    if (!target.startsWith(dist + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(dist, where === '/' ? 'index.html' : 'app.html');
    for (const [, name, value] of headers) if (name.toLowerCase() !== 'strict-transport-security') res.setHeader(name, name.toLowerCase() === 'content-security-policy' ? value.replace(/;?\s*upgrade-insecure-requests/, '') : value);
    res.setHeader('Content-Type', TYPES[path.extname(target)] ?? 'application/octet-stream');
    if (path.basename(target) === workers[0]) { workerServed++; res.end((old ? REMOVE + '\n' : '') + fs.readFileSync(target, 'utf8')); } else res.end(fs.readFileSync(target));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const site = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-pdf-compat-')), outside = [], errors = []; let context;
  try {
    context = await pw[engine].launchPersistentContext(profile, { viewport: { width: 1280, height: 860 }, locale: 'pt-BR', ...(engine === 'chromium' ? { executablePath: require('./browser-path.cjs').browserPath(), args: ['--disable-features=IsolateSandboxedIframes'] } : {}) });
    context.setDefaultTimeout(30000);
    const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url'), exp = Math.floor(Date.now() / 1000) + 86400;
    const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'leitora@example.invalid', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString(), factors: [] };
    const session = { access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: UID, exp }), 'fixture'].join('.'), refresh_token: 'fixture-only', token_type: 'bearer', expires_in: 86400, expires_at: exp, user };
    if (old) await context.addInitScript(REMOVE);
    await context.addInitScript(({ key, value }) => { try { if (window.top === window) localStorage.setItem(key, value); } catch { /* iframe isolado do livro */ } }, { key: `sb-${project}-auth-token`, value: JSON.stringify(session) });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (['data:', 'blob:'].includes(url.protocol) || url.origin === site) return route.continue();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, accept-profile, content-profile, prefer, x-supabase-api-version' };
      if (url.hostname !== `${project}.supabase.co`) { outside.push(url.hostname); return route.fulfill({ status: 503, headers: cors, body: '{}' }); }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const body = url.pathname === '/auth/v1/user' ? user : url.pathname === '/rest/v1/profiles' ? { id: UID, username: 'leitora_ficticia', display_name: 'Leitora fictícia', role: 'user', account_status: 'active' } : url.pathname.startsWith('/rest/v1/user_') ? [] : null;
      return route.fulfill({ status: body ? 200 : 404, headers: cors, contentType: 'application/json', body: JSON.stringify(body ?? {}) });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (/Content[- ]Security[- ]Policy/i.test(message.text())) errors.push('CSP: ' + message.text()); });
    const clear = async () => { for (const cover of [page.locator('div:has(> :text-is("Aldus")) > [aria-label="Continuar"]'), page.getByRole('button', { name: 'Entendi', exact: true })]) if (await cover.first().isVisible().catch(() => false)) { await cover.first().click().catch(() => {}); return; } };
    const until = async (check, label, time = 60000) => { const start = Date.now(); while (Date.now() - start < time) { await clear(); try { if (await check()) return; } catch { /* a página ainda está mudando */ } await page.waitForTimeout(200); } await page.screenshot({ path: path.join(shots, `${engine}-erro.png`) }); throw Error(`não apareceu: ${label}\n${(await page.evaluate(() => document.body.innerText)).slice(0, 500)}`); };
    const books = () => page.evaluate(async () => { const found = []; for (const { name } of await indexedDB.databases()) { const db = await new Promise((resolve, reject) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); }); for (const store of db.objectStoreNames) if (/^books?$/i.test(store)) found.push(...await new Promise((resolve, reject) => { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => resolve(all.result); all.onerror = () => reject(all.error); })); db.close(); } return found.filter(book => book && typeof book.id === 'string').map(book => ({ id: book.id, done: book.importComplete !== false, cover: !!book.coverImagePath })); });
    const add = async (file, bytes) => {
      await page.goto(site + '/library'); await until(() => page.getByText('Cinco Minutos').first().isVisible(), 'Biblioteca'); await page.waitForTimeout(1200); const before = await books();
      await page.evaluate(({ file, data }) => { const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], file, { type: 'application/pdf' })); for (const target of [...document.querySelectorAll('div')].filter(element => element.getBoundingClientRect().width > 600).reverse()) { const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }); target.dispatchEvent(event); if (event.defaultPrevented) return; } throw Error('nenhum lugar aceitou o arquivo'); }, { file, data: bytes.toString('base64') });
      // O app só mostra o livro com a importação completa; sair da página antes a cancela.
      let added; await until(async () => { added = (await books()).find(book => !before.some(other => other.id === book.id)); return added?.done; }, 'importar ' + file + ' até o fim', 90000); await page.getByRole('button', { name: 'Abrir livro', exact: true }).waitFor(); await page.waitForTimeout(1500);
      return (await books()).find(book => book.id === added.id);
    };
    const choose = async (id, label) => { await page.goto(`${site}/reader/${id}`); await until(() => page.getByText('Como deseja ler?').isVisible(), 'escolha de leitura'); await page.waitForTimeout(500); await page.evaluate(text => [...document.querySelectorAll('[role="button"]')].find(element => element.textContent.startsWith(text)).click(), label); };

    const first = await add('primeiro.pdf', await sharedPdf()), second = await add('segundo.pdf', await sharedPdf({ pages: 25 }));
    assert.ok(first.cover && second.cover, 'a capa é feita com a primeira página do PDF');

    // PDF Original: papel claro e letras escuras. Uma tela preta não conta como PDF aberto.
    await choose(first.id, 'PDF Original');
    await until(() => page.evaluate(() => { if (document.body.innerText.includes('Não foi possível abrir este PDF')) return false; const canvas = [...document.querySelectorAll('canvas')].find(element => element.width > 300); if (!canvas) return false; const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, Math.min(canvas.height, 500)).data; let dark = 0, light = 0; for (let i = 0; i < data.length; i += 4) { if (data[i] < 120) dark++; else if (data[i] > 220) light++; } return dark > 20 && light > 2000; }), 'PDF Original desenhado');
    await page.screenshot({ path: path.join(shots, `${engine}-original.png`) });

    // Leitura Livre: os 96 parágrafos, iguais aos do PDF.
    await choose(second.id, 'Leitura Livre');
    const frame = () => page.frames().find(item => item !== page.mainFrame() && !item.isDetached());
    await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter p').length > 0), 'Leitura Livre', 90000);
    const text = (await frame().evaluate(() => [...document.querySelectorAll('.epub-chapter p')].map(item => item.textContent).join(' '))).replace(/\s+/g, ' ');
    for (let n = 1; n <= 96; n++) assert.ok(text.includes(paragraph(n, 85)), `parágrafo ${n} na Leitura Livre`);
    await page.screenshot({ path: path.join(shots, `${engine}-leitura-livre.png`) });

    // Imagens da Leitura Livre: as quatro esperadas, na ordem e com a cor certa (e fundo branco onde a ilustração é transparente).
    const draw = await context.newPage(); await draw.setViewportSize({ width: 300, height: 420 }); await draw.setContent(`<body style="margin:0;background:rgb(${IMAGES.capa})">`); const pictures = await imagesPdf(await draw.screenshot({ type: 'jpeg', quality: 95 })); await draw.close();
    const third = await add('imagens.pdf', pictures.bytes); await choose(third.id, 'Leitura Livre'); await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter p').length > 0), 'Leitura Livre com imagens', 30000);
    await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter img').length > 0), 'imagens na Leitura Livre', 20000); await page.waitForTimeout(500);
    const seen = await frame().evaluate(async () => { const out = []; for (const image of document.querySelectorAll('.epub-chapter img')) { await image.decode(); const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const at = part => [...context.getImageData(Math.floor(canvas.width * part), Math.floor(canvas.height / 2), 1, 1).data].slice(0, 3), box = image.getBoundingClientRect(); out.push({ left: at(0.25), right: at(0.75), shown: box.width > 20 && box.height > 20, after: [...document.querySelectorAll('.epub-chapter p')].filter(p => p.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).length }); } return out; });
    const near = (a, b) => a.every((value, n) => Math.abs(value - b[n]) <= 12);
    assert.equal(seen.length, 4, 'só as quatro imagens esperadas: ' + JSON.stringify(seen)); assert.ok(seen.every(image => image.shown), 'as imagens aparecem na tela');
    Object.entries(IMAGES).forEach(([name, color], n) => assert.ok(near(seen[n].right, color), `${name}: ${seen[n].right}`)); assert.ok(near(seen[1].left, [255, 255, 255]), 'fundo branco na parte transparente: ' + seen[1].left);
    assert.equal(seen[0].after, 0, 'a capa vem antes do texto'); assert.ok(seen[1].after > 0 && seen[2].after > seen[1].after, 'a ilustração e o bloco ficam no meio do texto: ' + seen.map(image => image.after));
    const words = (await frame().evaluate(() => [...document.querySelectorAll('.epub-chapter p')].map(item => item.textContent).join(' '))).replace(/\s+/g, ' ');
    for (let n = 1; n <= pictures.paragraphs; n++) assert.ok(words.includes(paragraph(n, 60)), `parágrafo ${n} do PDF com imagens`);
    await page.screenshot({ path: path.join(shots, `${engine}-imagens.png`) });

    assert.ok(workerServed > 0, 'o pdf.js rodou no worker');
    // O WebKit chama de erro um pedido cancelado ao trocar de página; com a página parada não há nenhum (conferido em 01/12/2026).
    const real = errors.filter(error => !(engine === 'webkit' && /due to access control checks/.test(error))); assert.deepEqual(real, [], 'nenhum erro de página nem bloqueio da CSP');
    console.log(`PASS PDF in ${engine}${old ? ' WITHOUT Map.getOrInsertComputed and stream iteration (page and worker)' : ''}: covers, PDF Original, Leitura Livre (96/96 paragraphs) and its images (cover, transparent picture, form block and rotated page shown; repeated logo and scan behind the text left out), worker used, no page error. Outside requests answered locally: ${[...new Set(outside)].join(', ') || 'none'}.`);
  } finally {
    await context?.close().catch(() => {}); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    if (path.basename(profile).startsWith('aldus-pdf-compat-')) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
