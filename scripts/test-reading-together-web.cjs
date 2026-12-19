// Leitura em conjunto com duas contas (30/11/2026, tarefa 8): o site exportado (`npm run export:web`) em navegadores separados ao mesmo tempo
// (Playwright), uma pessoa em cada um, mais o Admin. Servidor LOCAL (`reading-together-local.cjs`): PostgreSQL em memória com as migrations
// reais; Auth e REST simulados. Nada sai do computador. Cada rodada cria as contas, faz o roteiro inteiro e apaga tudo; são duas seguidas.
// Com a chave `community-reading-together` desligada, o teste a liga só na cópia que serve, e antes confere o export como está num servidor
// sem a migration. Com ela ligada, usa o export exatamente como vai ao ar. Não comprova contas, Auth, RLS gerenciada, celular ou aviso em tempo real.
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const { chromium } = require('../.expo/playwright-test/node_modules/playwright-core');
const { browserPath } = require('./browser-path.cjs');
const { localServer } = require('./reading-together-local.cjs');

const dist = path.resolve('dist'), bundles = path.join(dist, '_expo/static/js/web'), shots = path.resolve('.expo/reading-together-web');
const BOOK = 'Cinco Minutos', CLUB = 'Clube fictício da tarefa 8', PARTS = ['Capítulo I', 'Capítulos II a V', 'Capítulos VI a X'];
const OFF = 'community-reading-together:off', ON = 'community-reading-together:on';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.epub': 'application/epub+zip', '.wasm': 'application/wasm' };

/** Serve o export com os cabeçalhos que vão ao ar. `together` troca só o valor da chave. */
async function serveSite(together) {
  const headers = fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).map(line => line.trim().match(/^([^:]+): (.*)$/)).filter(Boolean);
  const server = http.createServer((req, res) => {
    const where = decodeURIComponent(new URL(req.url, 'http://fixture').pathname); let target = path.resolve(dist, '.' + where);
    if (!target.startsWith(dist + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(dist, where === '/' ? 'index.html' : 'app.html');
    for (const [, name, value] of headers) res.setHeader(name, value);
    res.setHeader('Content-Type', TYPES[path.extname(target)] ?? 'application/octet-stream');
    res.end(together && path.extname(target) === '.js' ? fs.readFileSync(target, 'utf8').replace(OFF, ON) : fs.readFileSync(target));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); } };
}

/** Uma pessoa: navegador com armazenamento próprio, em que o Supabase do app é só o servidor local e o resto da internet não existe. */
async function person(browser, name, { origin, local, project, log, viewport }) {
  const context = await browser.newContext({ viewport, locale: 'pt-BR' });
  context.on('serviceworker', worker => log.outside.push(`${name}: service worker ${worker.url()}`));
  context.setDefaultTimeout(30000);
  await context.route('**/*', async route => {
    const request = route.request(), url = request.url();
    if (url.startsWith(origin + '/') || /^(?:data|blob):/.test(url)) return route.continue();
    if (!url.startsWith(`https://${project}.supabase.co/`)) { log.outside.push(`${name}: ${new URL(url).host}`); return route.abort(); }
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*, authorization, apikey, content-type, x-client-info, accept-profile, content-profile, prefer, x-supabase-api-version', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const answer = await local.handle({ method: request.method(), url, headers: request.headers(), body: request.postData() });
    const rpc = new URL(url).pathname.split('/rpc/')[1]; if (rpc) log.calls.push({ name, rpc, status: answer.status, body: answer.body });
    return route.fulfill({ status: answer.status, headers: cors, contentType: 'application/json', body: answer.status === 204 ? '' : JSON.stringify(answer.body) });
  });
  await context.routeWebSocket(/.*/, socket => { log.outside.push(`${name}: websocket`); void socket.close(); });
  const page = await context.newPage();
  page.on('pageerror', error => log.errors.push(`${name}: ${error.message}`));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) log.errors.push(`${name}: ${message.text()}`); });

  const button = label => page.getByRole('button', { name: label, exact: true }).and(page.locator(':visible')).last();
  const me = {
    name, context, page, button,
    see: text => page.getByText(text, { exact: false }).and(page.locator(':visible')).first().waitFor(),
    /** Texto visível agora, sem esperar. */
    text: () => page.evaluate(() => document.body.innerText),
    hidden: async (text, why) => assert.ok(!(await me.text()).includes(text), `${name} não pode ver "${text}": ${why}`),
    click: async label => { await button(label).click(); },
    tab: label => page.getByRole('tab', { name: label, exact: true }).and(page.locator(':visible')).last().click(),
    radio: label => page.getByRole('radio', { name: label, exact: true }).and(page.locator(':visible')).last().click(),
    fill: (label, value) => page.getByRole('textbox', { name: label, exact: true }).and(page.locator(':visible')).last().fill(value),
    sharing: () => page.getByRole('switch', { name: 'Mostrar meu trecho aos membros', exact: true }).and(page.locator(':visible')),
    /** A frase de abertura e o aviso da beta cobrem a página. O "Continuar" da abertura é o que fica ao lado do nome "Aldus". */
    dismiss: async () => {
      for (const cover of [page.locator('div:has(> :text-is("Aldus")) > [aria-label="Continuar"]'), page.getByRole('button', { name: 'Entendi', exact: true })]) {
        if (await cover.first().isVisible()) { await cover.first().click(); return true; }
      }
      return false;
    },
    /** Abre um endereço e espera o texto aparecer sem nada por cima. */
    open: async (route, ready) => {
      await page.goto(origin + route);
      const target = page.getByText(ready, { exact: false }).and(page.locator(':visible')).first();
      for (let i = 0; i < 150; i++) {
        if (!await me.dismiss() && await target.isVisible()) return;
        await page.waitForTimeout(200);
      }
      throw Error(`${name}: ${route} não abriu ("${ready}")\n${(await me.text()).slice(0, 600)}`);
    },
    login: async account => {
      await me.open('/auth/login', 'Entre para continuar sua leitura.');
      await page.getByLabel('E-mail ou nome de usuário', { exact: true }).fill(account.email); await page.getByLabel('Senha', { exact: true }).fill(account.password);
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page.waitForURL(url => !url.pathname.startsWith('/auth/login'));
    },
    shot: label => page.screenshot({ path: path.join(shots, `${label}-${name}.png`) }),
  };
  return me;
}

/** Lê no leitor de verdade, virando páginas pelo teclado, até aparecer o título do capítulo seguinte. */
async function readFirstPart(me, account) {
  await me.open('/library', BOOK);
  const id = await me.page.evaluate(async ({ title, uid }) => {
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((resolve, reject) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
      for (const store of db.objectStoreNames) if (/^books?$/i.test(store)) {
        const found = (await new Promise((resolve, reject) => { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => resolve(all.result); all.onerror = () => reject(all.error); })).find(book => book.title === title && book.id.endsWith(uid));
        if (found) { db.close(); return found.id; }
      }
      db.close();
    }
    return null;
  }, { title: BOOK, uid: account.id });
  assert.ok(id, `${me.name} tem a própria cópia de domínio público`);
  await me.page.goto(new URL(`/reader/${encodeURIComponent(id)}`, me.page.url()).href);
  const frame = me.page.frameLocator('iframe').first();
  for (let i = 0; i < 150 && !await frame.locator('.epub-chapter').first().isVisible().catch(() => false); i++) {
    await me.dismiss(); await me.page.waitForTimeout(200);
  }
  await me.dismiss(); await frame.locator('.epub-chapter').first().waitFor();
  await me.page.waitForTimeout(1500);
  const handle = await (await me.page.locator('iframe').first().elementHandle()).contentFrame();
  const where = () => handle.evaluate(() => {
    const shown = element => [...element.getClientRects()].some(r => r.width > 0 && r.right > 5 && r.left < innerWidth - 5 && r.bottom > 5 && r.top < innerHeight - 5);
    const text = [...document.querySelectorAll('.epub-chapter p')].find(shown)?.textContent.trim().slice(0, 60) ?? '';
    return { text, second: [...document.querySelectorAll('h1,h2,h3,h4')].some(heading => heading.textContent.trim() === 'II' && shown(heading)) };
  });
  const start = await where(); let now = start, turns = 0;
  while (!now.second && turns < 90) { await me.page.keyboard.press('ArrowRight'); turns++; await me.page.waitForTimeout(350); now = await where(); }
  assert.ok(now.second, `${me.name} chegou ao fim do Capítulo I`); assert.ok(turns >= 2, 'foi preciso virar páginas'); assert.notEqual(now.text, start.text);
  await me.page.waitForTimeout(1500);
  return turns;
}

const moveTo = async (me, label, name = label) => {
  await me.click('Mudar meu trecho'); await me.radio(label); await me.click('Continuar'); await me.click('Confirmar mudança'); await me.see(`Seu trecho agora é: ${name}.`);
};

/** O export como vai ao ar, num servidor sem a migration nova: nada novo é mostrado nem chamado. */
async function asPublished(browser, project, off) {
  if (!off) return;
  const local = await localServer({ readingTogether: false }), site = await serveSite(false), log = { outside: [], errors: [], calls: [] };
  const accounts = await local.createAccounts();
  let a;
  try {
    a = await person(browser, 'A', { origin: site.origin, local, project, log, viewport: { width: 1280, height: 860 } });
    await a.login(accounts.a); await a.open('/community/new-club', '1 de 3');
    await a.fill('Título do livro', BOOK); await a.fill('Nome do clube', CLUB); await a.click('Continuar'); await a.click('Continuar'); await a.click('Criar clube'); await a.see('Você ainda não começou');
    await a.tab('Membros'); await a.see('Criou o clube'); assert.equal(await a.sharing().count(), 0);
    await a.tab('Sobre'); await a.button('Excluir o clube').waitFor(); assert.equal(await a.button('Sair do clube').count(), 0);
    assert.ok(!log.calls.some(call => call.rpc === 'community_set_milestone_sharing')); assert.deepEqual([...log.errors, ...log.outside], []);
  } finally { await a?.context.close(); await site.close(); await local.removeAccounts(accounts); await local.close(); }
}

async function round(browser, project, number) {
  const local = await localServer(), site = await serveSite(true), log = { outside: [], errors: [], calls: [] }, people = [];
  const join = async (name, viewport) => { const someone = await person(browser, name, { origin: site.origin, local, project, log, viewport }); people.push(someone); return someone; };
  const accounts = await local.createAccounts(); let summary = null;
  try {
    const [a, b] = await Promise.all([join('A', { width: 1280, height: 860 }), join('B', { width: 1280, height: 860 })]);
    // Senha errada não entra; a certa, sim. As duas ficam abertas ao mesmo tempo até o fim.
    await a.open('/auth/login', 'Entre para continuar sua leitura.'); await a.page.getByLabel('E-mail ou nome de usuário', { exact: true }).fill(accounts.a.email); await a.page.getByLabel('Senha', { exact: true }).fill('senha-errada');
    await a.page.getByRole('button', { name: 'Entrar', exact: true }).click(); await a.page.getByRole('alert').first().waitFor();
    await Promise.all([a.login(accounts.a), b.login(accounts.b)]);

    // 1. A cria o clube com o livro e os trechos; B vê o convite antes de aceitar.
    await a.open('/community', 'Leia junto, no seu ritmo'); await a.click('Criar um clube');
    await a.fill('Título do livro', BOOK); await a.fill('Nome do clube', CLUB); await a.click('Continuar'); await a.click('Menos um trecho');
    for (const [i, part] of PARTS.entries()) await a.fill(`Nome do trecho ${i + 1}`, part);
    await a.click('Continuar'); await a.click('Criar clube'); await a.see('Você ainda não começou');
    const clubPath = new URL(a.page.url()).pathname; assert.match(clubPath, /^\/community\/club\/[0-9a-f-]{36}$/);
    await a.tab('Sobre'); const code = (await a.page.getByLabel(/^Código do convite:/).and(a.page.locator(':visible')).innerText()).trim(); assert.match(code, /^[A-Z0-9]{10}$/);
    await b.open(clubPath, 'Clube indisponível');
    await b.open('/community', 'Leia junto, no seu ritmo'); await b.hidden(CLUB, 'ainda não entrou');
    await b.click('Tenho um convite'); await b.fill('Código do convite', code); await b.click('Ver convite'); await b.see(CLUB);
    assert.equal((await local.raw('select count(*)::int as n from public.community_club_members'))[0].n, 1, 'ver o convite não é aceitar');
    await b.click('Entrar no clube'); await b.see('Você ainda não começou'); assert.equal(new URL(b.page.url()).pathname, clubPath);

    // 2. As duas leem o primeiro trecho, ao mesmo tempo, cada uma na própria cópia; depois marcam o trecho.
    const turns = await Promise.all([readFirstPart(a, accounts.a), readFirstPart(b, accounts.b)]); await a.shot(`${number}-leitor`);
    await Promise.all([a.open(clubPath, 'Mudar meu trecho'), b.open(clubPath, 'Mudar meu trecho')]);
    await Promise.all([moveTo(a, 'Trecho 1 de 3', PARTS[0]), moveTo(b, 'Trecho 1 de 3', PARTS[0])]);

    // 3. Progresso: nada sem permissão (nem na resposta do servidor); B permite e só o de B aparece; desligar vale na hora.
    const progressOf = (viewer, who) => log.calls.filter(call => call.name === viewer && call.rpc === 'community_club_detail').at(-1).body.members.find(member => member.user_id === who.id).reached_milestone;
    const members = async me => { await me.open(clubPath, 'Mudar meu trecho'); await me.tab('Membros'); await me.sharing().waitFor(); };
    await Promise.all([members(a), members(b)]);
    for (const me of [a, b]) { assert.equal(await me.sharing().isChecked(), false, 'a permissão começa desligada'); await me.hidden('Está em:', 'ninguém permitiu'); }
    assert.deepEqual([progressOf('A', accounts.b), progressOf('B', accounts.a), progressOf('B', accounts.b)], [0, 0, 1], 'o servidor não envia o trecho sem permissão');
    await b.sharing().click(); await b.see('Os membros agora veem em que trecho você está.');
    await members(a); await a.see(`Está em: ${PARTS[0]}`); assert.equal(progressOf('A', accounts.b), 1); await a.shot(`${number}-progresso`);
    // No celular: nada passa da largura e a opção tem tamanho para o toque.
    for (const width of [390, 320]) {
      await a.page.setViewportSize({ width, height: 800 }); await a.sharing().waitFor(); await a.page.waitForTimeout(400);
      assert.ok(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sem rolagem lateral em ${width}px`);
      const box = await a.sharing().boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width, `a opção cabe em ${width}px`); await a.shot(`${number}-progresso-${width}`);
    }
    await a.page.setViewportSize({ width: 1280, height: 860 });
    await members(b); await b.hidden('Está em:', 'A não permitiu'); assert.equal(progressOf('B', accounts.a), 0);
    await a.sharing().click(); await a.see('Os membros agora veem em que trecho você está.'); await members(b); await b.see(`Está em: ${PARTS[0]}`);
    await a.sharing().click(); await a.see('Os membros não veem mais em que trecho você está.'); await members(b); await b.hidden('Está em:', 'A desligou'); assert.equal(progressOf('B', accounts.a), 0);

    // 4a. Conversa do clube: B avança e comenta; A não recebe o texto nem o nome do trecho até escolher avançar.
    await b.tab('Conversa'); await moveTo(b, 'Trecho 2 de 3', PARTS[1]);
    await b.click('Comentar'); await b.fill('Seu comentário', 'SPOILER DO CLUBE: a revelação do segundo trecho'); await b.click('Publicar comentário'); await b.see('Comentário publicado para o clube.');
    await members(a); await a.see('Está em: Trecho 2 de 3'); await a.hidden(PARTS[1], 'o nome do trecho pode contar a história');
    await a.tab('Conversa'); await a.hidden('SPOILER DO CLUBE', 'A ainda não chegou ao trecho');
    const commentsFor = viewer => JSON.stringify(log.calls.filter(call => call.name === viewer && call.rpc === 'community_list_club_comments').at(-1).body);
    assert.ok(!commentsFor('A').includes('SPOILER DO CLUBE'), 'nem o servidor envia o comentário');
    await a.click('Mudar meu trecho'); await a.radio('Trecho 2 de 3'); await a.click('Continuar'); await a.see('Elas podem contar o que acontece nele.'); await a.hidden('SPOILER DO CLUBE', 'o aviso vem antes');
    await a.click('Cancelar'); await a.hidden('SPOILER DO CLUBE', 'cancelar não revela'); await moveTo(a, 'Trecho 2 de 3', PARTS[1]); await a.see('SPOILER DO CLUBE');

    // 4b. Discussão no fórum com spoiler: título e texto ocultos até A escolher ver. Depois A responde e B recebe ao reabrir.
    await b.open('/community/forums', 'Ainda não há tópicos'); await b.click('Novo tópico'); await b.fill('Título', 'TÍTULO COM SPOILER'); await b.fill('Texto', 'TEXTO COM SPOILER');
    assert.equal(await b.page.getByRole('switch', { name: 'Contém spoiler', exact: true }).isChecked(), true); await b.click('Publicar tópico'); await b.button('Responder').waitFor();
    const threadPath = new URL(b.page.url()).pathname; assert.match(threadPath, /^\/community\/thread\//);
    await a.open('/community/forums', 'Tópico com spoiler'); await a.hidden('TÍTULO COM SPOILER', 'título oculto na lista');
    await a.open(threadPath, 'Contém spoiler · mostrar'); for (const secret of ['TÍTULO COM SPOILER', 'TEXTO COM SPOILER']) await a.hidden(secret, 'oculto até escolher'); await a.shot(`${number}-spoiler`);
    await a.click('Contém spoiler · mostrar'); await a.see('TEXTO COM SPOILER'); await a.see('TÍTULO COM SPOILER');
    await a.click('Responder'); await a.fill('Sua resposta', 'RESPOSTA DE A'); await a.page.getByRole('switch', { name: 'Contém spoiler', exact: true }).click(); await a.click('Publicar resposta'); await a.see('RESPOSTA DE A');
    await b.open(threadPath, 'RESPOSTA DE A');

    // 5. A comenta no clube, B denuncia e o Admin vê o comentário e o motivo, sem saber quem denunciou.
    await a.open(clubPath, 'Mudar meu trecho'); await a.click('Comentar'); await a.fill('Seu comentário', 'COMENTÁRIO DE A QUE SERÁ DENUNCIADO'); await a.click('Publicar comentário'); await a.see('Comentário publicado para o clube.');
    await b.open(clubPath, 'COMENTÁRIO DE A QUE SERÁ DENUNCIADO'); await b.click('Opções do comentário de @leitor_a');
    await b.page.getByText('Denunciar comentário', { exact: true }).and(b.page.locator(':visible')).last().click(); await b.radio('Assédio ou ofensa'); await b.fill('Detalhes da denúncia (opcional)', 'DETALHE FICTÍCIO'); await b.click('Enviar denúncia'); await b.see('Denúncia enviada.');
    await b.page.goto(site.origin + '/admin');
    for (let i = 0; i < 100 && !log.calls.some(call => call.name === 'B' && call.rpc === 'aldus_admin_session'); i++) { await b.dismiss(); await b.page.waitForTimeout(200); }
    assert.ok(log.calls.some(call => call.name === 'B' && call.rpc === 'aldus_admin_session'), 'o Admin perguntou ao servidor quem é B'); await b.dismiss(); await b.page.waitForTimeout(1500);
    assert.equal(await b.button('Denúncias').count(), 0, 'B não tem a fila'); await b.hidden('DETALHE FICTÍCIO', 'só o Admin lê a fila');
    assert.ok(!log.calls.some(call => call.name === 'B' && call.rpc === 'aldus_community_reports_read' && call.status === 200), 'nem o servidor entrega a fila a B');
    const admin = await join('Admin', { width: 1440, height: 1000 }); await admin.login(local.admin); await admin.open('/admin', 'Denúncias'); await admin.click('Denúncias');
    await admin.see('COMENTÁRIO DE A QUE SERÁ DENUNCIADO'); await admin.see('DETALHE FICTÍCIO'); await admin.see('@leitor_a'); await admin.see('Assédio ou ofensa'); await admin.hidden('leitor_b', 'a fila nunca mostra quem denunciou'); await admin.shot(`${number}-denuncia`);
    const queue = JSON.stringify(log.calls.filter(call => call.name === 'Admin' && call.rpc === 'aldus_community_reports_read').at(-1).body); assert.ok(![accounts.b.id, accounts.b.username, accounts.b.email, 'SPOILER'].some(value => queue.includes(value)), 'nem na resposta do servidor');

    // 6. A sai. B continua com o clube, o próprio trecho e toda a conversa, e passa a cuidar dele.
    await a.open(clubPath, 'Mudar meu trecho'); await a.tab('Sobre'); await a.click('Sair do clube'); await a.see('o membro ativo mais antigo passa a cuidar dele');
    assert.equal((await local.raw('select count(*)::int as n from public.community_club_members'))[0].n, 2, 'sair pede confirmação'); await a.click('Sair do clube'); await a.see('Leia junto, no seu ritmo'); await a.hidden(CLUB, 'A saiu');
    await a.open(clubPath, 'Clube indisponível'); await a.hidden('SPOILER DO CLUBE', 'A saiu');
    await b.open(clubPath, 'COMENTÁRIO DE A QUE SERÁ DENUNCIADO'); await b.see('SPOILER DO CLUBE'); await b.see(`Você está em: ${PARTS[1]}`);
    await b.tab('Membros'); await b.see('Cuida do clube'); assert.equal(await b.button('Opções de @leitor_a').count(), 0); await b.tab('Sobre'); await b.see(code); await b.button('Excluir o clube').waitFor(); await b.shot(`${number}-historico`);
    await b.open(threadPath, 'RESPOSTA DE A');

    assert.deepEqual(log.errors, [], 'nenhum erro nem bloqueio da CSP'); assert.deepEqual(log.outside, [], 'nada tentou sair do computador');
    assert.deepEqual([...new Set(log.calls.filter(call => /^community_|^aldus_community/.test(call.rpc) && call.status >= 400).map(call => `${call.rpc}:${call.body.message}`))].filter(failure => !/community_(?:club_detail|list_club_comments):community:target/.test(failure)), [], 'só falham as consultas a um clube do qual a pessoa não participa');
    summary = { turns };
  } catch (error) {
    for (const someone of people) { await someone.shot('erro').catch(() => {}); console.error(`--- ${someone.name} em ${someone.page.url()}\n${(await someone.text().catch(() => '')).slice(0, 700)}`); }
    throw error;
  } finally {
    // As contas saem mesmo quando o roteiro falha.
    for (const someone of people) await someone.context.close().catch(() => {});
    await site.close();
    const removed = await local.removeAccounts(accounts); console.log(`Rodada ${number}: ${removed.accounts} contas e ${removed.content} itens apagados; nada sobrou no banco.`);
    await local.close();
  }
  return summary;
}

(async () => {
  assert.ok(fs.existsSync(path.join(dist, 'app.html')), 'exporte o site antes: npm run export:web'); fs.mkdirSync(shots, { recursive: true });
  const code = fs.readdirSync(bundles).filter(name => name.endsWith('.js')).map(name => fs.readFileSync(path.join(bundles, name), 'utf8')).join('\n');
  const off = code.split(OFF).length - 1, on = code.split(ON).length - 1; assert.equal(off + on, 1, 'a chave da leitura em conjunto aparece uma vez no site');
  const project = code.match(/https:\/\/([a-z0-9-]+)\.supabase\.co/)?.[1]; assert.ok(project, 'endereço do servidor no export');
  const browser = await chromium.launch({ executablePath: browserPath(), args: ['--disable-features=IsolateSandboxedIframes'] });
  try {
    await asPublished(browser, project, off === 1);
    const rounds = []; for (const number of [1, 2]) rounds.push(await round(browser, project, number));
    console.log(`PASS reading together on the web, twice in a row (switch ${off ? 'OFF as published; turned on only in the test copy' : 'ON'}): two artificial accounts and the Admin in separate browsers at the same time: invite, real reader until the end of the first part (${rounds.map(r => r.turns.join('+')).join('; ')} page turns), progress only with permission, spoilers hidden until chosen, reply, report seen by the Admin, A leaves and B keeps the history; everything deleted. No request left the computer. Local database; simulated Auth and REST.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
