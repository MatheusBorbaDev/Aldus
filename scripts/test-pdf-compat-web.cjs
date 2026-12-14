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

/** Uma cor por figura, na ordem em que devem aparecer. O logotipo está em todas as páginas e aparece só na primeira; o fundo liso fica de fora. */
const IMAGES = { capa: [200, 30, 30], logotipo: [120, 120, 120], ilustracao: [30, 150, 30], bloco: [30, 30, 200], foto: [20, 140, 150], digitalizada: [130, 40, 150], grafico: [230, 110, 20], tabela: [20, 60, 90], girada: [200, 160, 30], virada: [150, 90, 40] };
async function imagesPdf(jpeg) {
  const { PDFDocument, StandardFonts, TextRenderingMode, degrees, rgb, setTextRenderingMode } = require('pdf-lib'), { PNG } = require('pngjs'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman), color = list => rgb(...list.map(value => value / 255)); let count = 0;
  const png = async (fill, paint, width = 120, height = 80) => { const image = new PNG({ width, height }); for (let i = 0; i < image.data.length; i += 4) image.data.set([...(paint?.((i / 4) % width, Math.floor(i / 4 / width)) ?? [...fill, 255])], i); return pdf.embedPng(PNG.sync.write(image)); };
  const broken = width => { const out = []; let line = ''; for (const word of paragraph(++count, 60).split(' ')) { if (font.widthOfTextAtSize(`${line} ${word}`, 12) < width) line = line ? `${line} ${word}` : word; else { out.push(line); line = word; } } return [...out, line]; };
  const text = (page, top, blocks) => { let y = top; for (let block = 0; block < blocks; block++) { for (const line of broken(455)) { page.drawText(line, { x: 70, y, size: 12, font }); y -= 17; } y -= 14; } };
  pdf.addPage([595, 842]).drawImage(await pdf.embedJpg(Uint8Array.from(jpeg)), { x: 0, y: 0, width: 595, height: 842 });
  const logo = await png(IMAGES.logotipo), add = () => { const page = pdf.addPage([595, 842]); page.drawImage(logo, { x: 450, y: 790, width: 60, height: 40 }); return page; };
  let page = add(); text(page, 760, 2); page.drawImage(await png(IMAGES.ilustracao, x => (x < 60 ? [0, 0, 0, 0] : undefined)), { x: 70, y: 380, width: 180, height: 120 }); text(page, 340, 1);
  const inner = await PDFDocument.create(), small = inner.addPage([20, 20]), square = new PNG({ width: 20, height: 20 }); for (let i = 0; i < square.data.length; i += 4) square.data.set([...IMAGES.bloco, 255], i); small.drawImage(await inner.embedPng(PNG.sync.write(square)), { x: 0, y: 0, width: 20, height: 20 });
  // A escala (8x) e a altura estão na matriz do próprio bloco: sem ela, a imagem teria 20 pontos e sumiria. O logotipo vem depois: precisa voltar ao lugar.
  const block = await pdf.embedPage((await PDFDocument.load(await inner.save())).getPage(0), undefined, [8, 0, 0, 8, 0, 340]); page = pdf.addPage([595, 842]); text(page, 760, 2);
  page.drawPage(block, { x: 70, y: 0, xScale: 1, yScale: 1 }); page.drawImage(logo, { x: 450, y: 790, width: 60, height: 40 });
  // Foto de página inteira com texto visível por cima: é conteúdo. Fundo liso com texto por cima: é só cor.
  page = pdf.addPage([595, 842]); page.drawImage(await png([], (x, y) => [...IMAGES.foto.map(value => value + (y < 20 ? 90 : 0)), 255]), { x: 0, y: 0, width: 595, height: 842 }); text(page, 700, 3);
  page = pdf.addPage([595, 842]); page.drawImage(await png([250, 240, 225]), { x: 0, y: 0, width: 595, height: 842 }); text(page, 760, 3);
  // Digitalizada: a foto traz uma figura (do ponto 100,500 ao 300,640), e o texto é invisível.
  page = pdf.addPage([595, 842]); page.drawImage(await png([], (x, y) => (x >= 100 && x < 300 && y >= 500 && y < 640 ? [...IMAGES.digitalizada, 255] : [244, 240, 230, 255]), 595, 842), { x: 0, y: 0, width: 595, height: 842 }); page.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible)); text(page, 780, 3);
  // Gráfico só com traços e barras, com dois rótulos; e uma tabela com linhas.
  page = add(); text(page, 760, 2); page.drawLine({ start: { x: 100, y: 360 }, end: { x: 100, y: 520 }, thickness: 1 }); page.drawLine({ start: { x: 100, y: 360 }, end: { x: 330, y: 360 }, thickness: 1 });
  [60, 90, 120, 150].forEach((height, n) => page.drawRectangle({ x: 112 + n * 54, y: 361, width: 50, height, color: color(IMAGES.grafico) })); page.drawText('Vendas', { x: 120, y: 500, size: 9, font }); page.drawText('1893', { x: 125, y: 370, size: 9, font }); text(page, 310, 1);
  page = add(); text(page, 760, 1); [0, 1, 2, 3].forEach(n => page.drawLine({ start: { x: 70, y: 600 - n * 24 }, end: { x: 370, y: 600 - n * 24 }, thickness: 2, color: color(IMAGES.tabela) })); [0, 1, 2].forEach(n => page.drawLine({ start: { x: 70 + n * 150, y: 600 }, end: { x: 70 + n * 150, y: 528 }, thickness: 2, color: color(IMAGES.tabela) }));
  [['Cidade', 'Ano'], ['Curitiba', '1893'], ['Recife', '1901']].forEach((row, n) => row.forEach((cell, k) => page.drawText(cell, { x: 80 + k * 150, y: 583 - n * 24, size: 12, font }))); text(page, 480, 1);
  // Girada: o texto está de pé no papel, e a página foi girada. Virada: o texto e a imagem foram escritos de lado, e a página girada os põe de pé.
  page = add(); text(page, 760, 1); page.drawImage(await png(IMAGES.girada), { x: 70, y: 600, width: 180, height: 60 }); page.setRotation(degrees(90));
  page = pdf.addPage([595, 842]); let x = 80; for (const line of [...broken(600), null, ...broken(600)]) { if (line) page.drawText(line, { x, y: 70, size: 12, font, rotate: degrees(90) }); x += 17; }
  page.drawImage(await png([], (column, row) => [...(row < 40 ? IMAGES.virada : [235, 235, 235]), 255]), { x: 560, y: 70, width: 180, height: 120, rotate: degrees(90) }); page.setRotation(degrees(90));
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

    // Figuras da Leitura Livre: todas, na ordem, com a cor certa e de pé; e o texto inteiro, sem os rótulos do gráfico no meio das frases.
    const draw = await context.newPage(); await draw.setViewportSize({ width: 300, height: 420 }); await draw.setContent(`<body style="margin:0;background:rgb(${IMAGES.capa})">`); const pictures = await imagesPdf(await draw.screenshot({ type: 'jpeg', quality: 95 })); await draw.close();
    const third = await add('imagens.pdf', pictures.bytes); await choose(third.id, 'Leitura Livre'); await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter p').length > 0), 'Leitura Livre com imagens', 30000);
    await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter img').length > 0), 'imagens na Leitura Livre', 20000); await page.waitForTimeout(500);
    const seen = await frame().evaluate(async colors => { const out = []; for (const image of document.querySelectorAll('.epub-chapter img')) { await image.decode(); const canvas = document.createElement('canvas'), w = canvas.width = image.naturalWidth, h = canvas.height = image.naturalHeight, context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const data = context.getImageData(0, 0, w, h).data, part = {}, halves = { top: 0, bottom: 0 };
      for (let i = 0; i < data.length; i += 4) for (const [name, color] of Object.entries(colors)) if (color.every((value, n) => Math.abs(value - data[i + n]) <= 14)) { part[name] = (part[name] ?? 0) + 4 / data.length; if (name === 'virada') halves[i < data.length / 2 ? 'top' : 'bottom']++; }
      const box = image.getBoundingClientRect(), [best] = Object.entries(part).sort((a, b) => b[1] - a[1]); out.push({ name: best?.[0], part: best?.[1] ?? 0, left: [...context.getImageData(w >> 2, h >> 1, 1, 1).data].slice(0, 3), up: halves.top > halves.bottom * 5, wide: w > h, alt: image.alt, shown: box.width > 20 && box.height > 20, size: [box.width, box.height, w, h].map(Math.round).join('x'), after: [...document.querySelectorAll('.epub-chapter p')].filter(p => p.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).map(p => p.textContent.match(/Parágrafo (\d+):/)?.[1]).filter(Boolean).pop() ?? '0' }); } return out; }, IMAGES);
    const named = name => seen.find(image => image.name === name), brief = JSON.stringify(seen.map(({ name, part, after, wide, size }) => [name, Number(part.toFixed(2)), after, wide, size]));
    assert.deepEqual(seen.map(image => image.name), Object.keys(IMAGES), 'todas as figuras, na ordem, e nenhuma a mais: ' + brief); assert.ok(seen.every(image => image.shown && image.part > 0.02), 'as figuras aparecem na tela: ' + brief);
    const widths = { logotipo: 80, ilustracao: 240, bloco: 213, girada: 240, virada: 240 }; for (const [name, width] of Object.entries(widths)) assert.ok(Math.abs(Number(named(name).size.split('x')[0]) - width) <= 2, `${name} no tamanho do PDF: ${named(name).size}`);
    assert.deepEqual(named('ilustracao').left.every(value => value > 243), true, 'fundo branco na parte transparente'); assert.equal(named('grafico').alt, 'Figura: Vendas 1893'); assert.ok(named('virada').up && named('virada').wide, 'a imagem da página virada fica de pé: ' + brief); assert.ok(named('digitalizada').part > 0.8, 'só a figura, sem a página digitalizada: ' + brief);
    assert.ok(seen.every((image, n) => n === 0 || Number(image.after) >= Number(seen[n - 1].after)), 'as figuras seguem o texto: ' + brief); assert.deepEqual([named('capa'), named('ilustracao'), named('bloco'), named('grafico'), named('tabela')].map(image => Number(image.after)), [0, 2, 5, 16, 18], brief);
    const words = (await frame().evaluate(() => [...document.querySelectorAll('.epub-chapter p')].map(item => item.textContent).join(' '))).replace(/\s+/g, ' ');
    for (let n = 1, from = 0; n <= pictures.paragraphs; n++) { const at = words.indexOf(paragraph(n, 60), from); assert.ok(at >= 0, `parágrafo ${n} do PDF com imagens, na ordem`); from = at; }
    assert.deepEqual(await frame().evaluate(() => [...document.querySelectorAll('.epub-chapter table.pdf-reflow-table')].map(table => [...table.rows].map(row => [...row.cells].map(cell => cell.textContent.trim())))), [[['Cidade', 'Ano'], ['Curitiba', '1893'], ['Recife', '1901']]], 'a tabela do PDF vira uma tabela, uma vez só'); assert.ok(!words.includes('Vendas'), 'o rótulo do gráfico não entra no texto');
    await page.screenshot({ path: path.join(shots, `${engine}-imagens.png`) });

    // Negrito e itálico com fontes de verdade, e itálico feito só inclinando a letra comum. O texto é igual ao do PDF.
    const { PDFDocument, StandardFonts, degrees } = require('pdf-lib'), letters = await PDFDocument.create(), sheet = letters.addPage([595, 842]), [plain, strong, slanted, both] = await Promise.all([StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic].map(name => letters.embedFont(name)));
    let left = 70; for (const [value, font, more] of [['O livro ', plain], ['Dom Casmurro', slanted], [' tem ', plain], ['capítulos curtos', strong], [', ', plain], ['muito curtos', both], [' e ', plain], ['inclinados', plain, { xSkew: degrees(15) }], ['.', plain]]) { sheet.drawText(value, { x: left, y: 760, size: 12, font, ...more }); left += font.widthOfTextAtSize(value, 12); }
    for (let n = 0; n < 8; n++) sheet.drawText('Uma linha comum, sem estilo nenhum, para completar o texto desta página.', { x: 70, y: 720 - n * 17, size: 12, font: plain });
    const fourth = await add('estilos.pdf', Buffer.from(await letters.save())); await choose(fourth.id, 'Leitura Livre'); await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter em').length > 0), 'itálico na Leitura Livre', 30000); await page.waitForTimeout(300);
    const styles = await frame().evaluate(() => { const p = document.querySelector('.epub-chapter p'), walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), out = []; while (walker.nextNode()) { const css = getComputedStyle(walker.currentNode.parentElement); out.push([walker.currentNode.textContent, Number(css.fontWeight) >= 600 ? 'b' : '', css.fontStyle === 'italic' ? 'i' : ''].join('|')); } return { text: p.textContent, out }; });
    assert.equal(styles.text, 'O livro Dom Casmurro tem capítulos curtos, muito curtos e inclinados.'); assert.deepEqual(styles.out, ['O livro ||', 'Dom Casmurro||i', ' tem ||', 'capítulos curtos|b|', ', ||', 'muito curtos|b|i', ' e ||', 'inclinados||i', '.||']);
    await page.screenshot({ path: path.join(shots, `${engine}-estilos.png`) });

    // Fórmulas em linha própria: recorte nítido no lugar exato da frase, sem encolher por causa do número na margem; as letras viram a descrição.
    const { formulasPdf, SENTENCES } = require('./pdf-formulas-fixture.cjs'), fifth = await add('formulas.pdf', await formulasPdf()); await choose(fifth.id, 'Leitura Livre'); await until(() => frame()?.evaluate(() => document.querySelectorAll('.epub-chapter img').length > 0), 'fórmulas na Leitura Livre', 30000); await page.waitForTimeout(300);
    const formulas = await frame().evaluate(async () => { const out = []; for (const node of document.querySelectorAll('.epub-chapter p, .epub-chapter figure')) { const image = node.querySelector('img'); if (!image) { out.push(node.textContent); continue; } await image.decode(); const canvas = document.createElement('canvas'), w = canvas.width = image.naturalWidth, h = canvas.height = image.naturalHeight, context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const dark = (x, y, width, height) => { const data = context.getImageData(x, y, width, height).data; let count = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 110) count++; return count; }; const box = image.getBoundingClientRect(); out.push({ alt: image.alt, className: node.className, width: Math.round(box.width), height: Math.round(box.height), sharp: w / box.width, ink: dark(0, 0, w, h), edge: dark(0, 0, w, 2) + dark(0, h - 2, w, 2) + dark(0, 0, 2, h) + dark(w - 2, 0, 2, h) }); } return out; });
    const order = formulas.map(entry => typeof entry === 'string' ? Object.keys(SENTENCES).find(key => SENTENCES[key] === entry) ?? entry : entry.className); assert.deepEqual(order, ['first', 'pdf-reflow-formula', 'second', 'pdf-reflow-formula', 'third', 'a + b = c', 'fourth', 'pdf-reflow-formula', 'fifth'], JSON.stringify(formulas));
    const cut = formulas.filter(entry => typeof entry !== 'string'); assert.ok(cut.every(entry => entry.sharp >= 1.9 && entry.ink > 200 && entry.edge === 0 && /^Fórmula: /.test(entry.alt)), 'nítida, com tinta e sem letra cortada na borda: ' + JSON.stringify(cut)); assert.ok(cut[0].width < 320 && /√/.test(cut[0].alt) && /\(3\.1\)/.test(cut[0].alt), JSON.stringify(cut[0]));
    await page.screenshot({ path: path.join(shots, `${engine}-formulas.png`) });

    assert.ok(workerServed > 0, 'o pdf.js rodou no worker');
    // O WebKit chama de erro um pedido cancelado ao trocar de página; com a página parada não há nenhum (conferido em 01/12/2026).
    const real = errors.filter(error => !(engine === 'webkit' && /due to access control checks/.test(error))); assert.deepEqual(real, [], 'nenhum erro de página nem bloqueio da CSP');
    console.log(`PASS PDF in ${engine}${old ? ' WITHOUT Map.getOrInsertComputed and stream iteration (page and worker)' : ''}: covers, PDF Original, Leitura Livre (96/96 paragraphs) and its 10 figures in order (cover, logo once, transparency, form block, photo under visible text, figure inside a scan, vector chart with labels as description, ruled table plus its text, rotated and sideways pages), bold, italic and slanted text, worker used, no page error. Outside requests answered locally: ${[...new Set(outside)].join(', ') || 'none'}.`);
  } finally {
    await context?.close().catch(() => {}); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    if (path.basename(profile).startsWith('aldus-pdf-compat-')) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
