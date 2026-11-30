// A Content-Security-Policy que vai ao ar (30/11/2026), no Chromium, com o app exportado e os cabeçalhos de `dist/_headers`:
// nada do app pode ser bloqueado, inclusive no iframe do livro e nos workers, e scripts que não são do app não podem rodar.
// Conta, livros e respostas fictícios: as conexões externas são respondidas aqui, depois de passarem pela política.
// `node scripts/test-csp-web.cjs --live <site> <projeto Supabase>` repete a parte de leitura no site publicado, sem conta real.
const assert = require('node:assert/strict'), path = require('node:path');
const { withReader, makeCbz, makeEpub, makePdf, paragraph } = require('./reader-pc-harness.cjs');
const at = process.argv.indexOf('--live'), live = at > 0 ? process.argv[at + 1].replace(/\/$/, '') : null, project = at > 0 ? process.argv[at + 2] : null;

(async () => {
  await withReader({ shots: path.resolve('.expo/csp-web'), live, project }, async t => {
    const { evaluate, inBook, until, wait, go, click, blocked, client } = t;
    // Só no site publicado a Cloudflare acrescenta o script de estatísticas, que a política recusa de propósito.
    const expected = entry => live && entry.directive.startsWith('script-src') && /^https:\/\/static\.cloudflareinsights\.com\//.test(entry.url);
    const clean = label => assert.deepEqual(blocked.filter(entry => !expected(entry)), [], label);

    // --- Livros: EPUB (duas vezes, com e sem posição salva), outro formato convertido, PDF Original e Leitura Livre ---
    const open = async (id, ready) => { await go('/reader/' + id, () => evaluate('!!document.querySelector("iframe, canvas") || document.body.innerText.includes("Como deseja ler?")')); await until(ready, 'livro'); await wait(1200); };
    const chapter = () => inBook('document.querySelectorAll(".epub-chapter p").length > 0 && !!window.document.getElementById("reader-content").style.getPropertyValue("--reader-page-height")');
    const turns = async () => { const where = () => inBook('document.getElementById("reader-content").style.transform'), before = await where(); await t.key('ArrowRight'); await until(async () => (await where()) !== before, 'virar a página', 8000); await wait(500); };
    const epub = await t.importBook('ficticio.epub', 'application/epub+zip', await makeEpub());
    await open(epub, chapter); await turns(); clean('EPUB'); await open(epub, chapter); await turns(); clean('EPUB com a posição salva'); await t.shot('epub');
    const text = await t.importBook('ficticio.txt', 'text/plain', Buffer.from(Array.from({ length: 60 }, (_, i) => paragraph(i + 1)).join('\n\n')));
    await open(text, chapter); await turns(); clean('TXT convertido');
    // CBZ passa pela pdf-lib, que já derrubou todos os conversores no site.
    const comic = await t.importBook('ficticio.cbz', 'application/vnd.comicbook+zip', await makeCbz());
    assert.equal((await t.books()).find(book => book.id === comic).type, 'application/pdf'); clean('CBZ convertido');
    const pdf = await t.importBook('ficticio.pdf', 'application/pdf', await makePdf());
    await open(pdf, () => t.text().then(value => value.includes('Como deseja ler?')));
    await evaluate(`[...document.querySelectorAll('[role="button"]')].find(e => e.textContent.startsWith('PDF Original')).click()`);
    const drawn = () => evaluate(`(() => { const c = [...document.querySelectorAll('canvas')].find(e => e.width > 300); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, Math.min(c.height, 500)).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) return true; return false; })()`);
    await until(drawn, 'o PDF aparece desenhado, com texto'); clean('PDF Original'); await t.shot('pdf');
    const settings = async choice => { await evaluate('document.activeElement && document.activeElement.blur(); void 0'); await t.key('Escape'); await click('Abrir configurações de leitura'); await wait(400); await click(choice); await wait(700); if (await t.there('Fechar ajustes de leitura')) await click('Fechar ajustes de leitura'); await wait(900); };
    await settings('Rolar para baixo'); await until(drawn, 'PDF em rolagem'); clean('PDF em rolagem'); await settings('Virar páginas');
    await settings('Leitura Livre'); await until(chapter, 'Leitura Livre', 60000); clean('Leitura Livre'); await t.shot('reflow');

    // --- As páginas do app ---
    for (const route of ['/', '/library', '/catalog', '/community', '/study', '/account', '/settings', '/sources', '/diary', '/annotations', '/vestibular', '/plan', '/support', '/admin', '/legal/privacy', '/legal/data', '/legal/licenses', '/beta']) {
      await client.command('Page.navigate', { url: t.origin + route }); await until(() => evaluate('document.readyState === "complete" && document.body.innerText.trim().length > 20'), route); await wait(1100); clean(route);
    }
    if (live) {
      console.log('bloqueios esperados no site:', blocked.filter(expected).length, '(script de estatísticas da Cloudflare)');
      assert.deepEqual(t.errors, []); return;
    }

    // --- Conexões, capas e fotos que o app usa: passam pela política e são respondidas aqui ---
    const asked = []; client.on(async message => {
      if (message.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = message.params; asked.push(request.url);
      const image = /\.(?:png|jpg)|\/a\/|content\?/.test(request.url);
      await client.command('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'access-control-allow-origin', value: '*' }, { name: 'content-type', value: image ? 'image/png' : /\.js/.test(request.url) ? 'text/javascript' : 'application/json' }],
        body: image ? 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' : Buffer.from(/\.js/.test(request.url) ? 'window.__foreign = true' : '{}').toString('base64') }).catch(() => undefined);
    });
    await client.command('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
    await go('/library');
    // XMLHttpRequest: o `fetch` da página é o da conta fictícia.
    const connect = url => evaluate(`new Promise(resolve => { const x = new XMLHttpRequest(); x.onload = () => resolve(x.status); x.onerror = () => resolve(0); x.open('GET', ${JSON.stringify(url)}); x.send(); })`);
    for (const url of ['https://ci-fixture.supabase.co/rest/v1/x', 'https://www.googleapis.com/drive/v3/files', 'https://www.googleapis.com/books/v1/volumes', 'https://openlibrary.org/search.json', 'https://cdn.jsdelivr.net/npm/pdfjs-dist/cmaps/x', 'https://biblioteca-da-pessoa.example/livro']) assert.equal(await connect(url), 200, url);
    const picture = url => evaluate(`new Promise(resolve => { const i = new Image(); i.onload = () => resolve(true); i.onerror = () => resolve(false); i.src = ${JSON.stringify(url)}; })`);
    for (const url of ['https://covers.openlibrary.org/b/id/1-M.jpg', 'https://books.google.com/books/content?id=x', 'https://lh3.googleusercontent.com/a/foto']) assert.equal(await picture(url), true, url);
    assert.equal(await evaluate(`new Promise(resolve => { const url = URL.createObjectURL(new Blob(['ok'])); fetch(url).then(r => r.text()).then(resolve, () => resolve('')); })`), 'ok', 'files made by the app');
    clean('conexões e imagens do app');

    // --- O que não é do app não roda ---
    const add = (attributes, label) => evaluate(`new Promise(resolve => { window.__foreign = false; const s = document.createElement('script'); ${attributes}; s.onload = s.onerror = () => resolve(window.__foreign); document.body.append(s); setTimeout(() => resolve(window.__foreign), 600); })`).then(ran => assert.equal(ran, false, label));
    const refused = async (label, act, directive) => { const before = blocked.length; await act(); await until(() => blocked.length > before, 'bloqueio: ' + label, 5000); assert.ok(blocked.at(-1).directive.startsWith(directive), label + ': ' + JSON.stringify(blocked.at(-1))); };
    const requests = asked.length;
    await refused('script de outro site', () => add(`s.src = 'https://exemplo.invalid/x.js'`, 'another site'), 'script-src');
    await refused('estatísticas da Cloudflare', () => add(`s.src = 'https://static.cloudflareinsights.com/beacon.min.js'`, 'statistics'), 'script-src');
    await refused('script escrito na página', () => add(`s.textContent = 'window.__foreign = true'`, 'inline'), 'script-src');
    await refused('script em blob:', () => add(`s.src = URL.createObjectURL(new Blob(['window.__foreign = true'], { type: 'text/javascript' }))`, 'blob'), 'script-src');
    await refused('script em data:', () => add(`s.src = 'data:text/javascript,window.__foreign = true'`, 'data'), 'script-src');
    await refused('evento escrito no HTML', () => evaluate(`(async () => { window.__foreign = false; const d = document.createElement('div'); d.innerHTML = '<img src="/nada.png" onerror="window.__foreign = true">'; document.body.append(d); await new Promise(r => setTimeout(r, 500)); return window.__foreign; })()`).then(ran => assert.equal(ran, false, 'event handler')), 'script-src');
    await refused('página de outro site num quadro', () => evaluate(`(async () => { const f = document.createElement('iframe'); f.src = 'https://exemplo.invalid/'; document.body.append(f); await new Promise(r => setTimeout(r, 400)); f.remove(); })()`), 'frame-src');
    await refused('formulário para outro site', () => evaluate(`(async () => { const f = document.createElement('form'); f.action = 'https://exemplo.invalid/'; f.method = 'post'; document.body.append(f); f.submit(); await new Promise(r => setTimeout(r, 300)); f.remove(); })()`), 'form-action');
    await refused('conexão sem criptografia', () => connect('http://exemplo.invalid/'), 'connect-src');
    assert.deepEqual(asked.slice(requests), [], 'nothing refused reached the network');
    await client.command('Fetch.disable');

    // --- Dentro do livro, um script que não é o do leitor também não roda, nem com o nonce do documento ---
    await open(epub, chapter);
    await refused('script dentro do livro', () => inBook(`(async () => { const real = document.querySelector('script[nonce]'); const s = document.createElement('script'); s.nonce = real.nonce; s.textContent = 'document.documentElement.dataset.foreign = "1"'; document.body.append(s); await new Promise(r => setTimeout(r, 200)); if (document.documentElement.dataset.foreign) throw Error('rodou'); })()`), 'script-src');
    await turns();
    assert.deepEqual(t.errors, [], 'no page errors');
  });
  console.log(live ? `PASS CSP on ${live} (fictitious account, nothing sent): EPUB, converted TXT and CBZ, PDF Original and Leitura Livre open and turn; 18 pages; nothing of the app is blocked.`
    : 'PASS CSP (exported site with the published headers, Chromium): EPUB with and without a saved place, converted TXT and CBZ, PDF in pages and scrolling, Leitura Livre and 18 pages with nothing blocked; connections, covers and Google photos allowed; scripts from other sites (including Cloudflare statistics), inline, blob:, data:, event handlers, frames, forms and plain http refused, also inside the book. Fictitious account.');
})().catch(error => { console.error(error); process.exitCode = 1; });
