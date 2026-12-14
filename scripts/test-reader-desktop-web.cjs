// O leitor do site no PC (30/11/2026, tarefa 7): o app exportado (`npm run export:web`) no Chromium, com teclado e mouse de verdade (CDP),
// conta fictícia e livros criados aqui. Não usa rede nem serviços. Não comprova contas reais, trackpad físico ou leitor de tela.
const assert = require('node:assert/strict'), path = require('node:path');
const { withReader, makeEpub, makePdf, makeWidePdf } = require('./reader-pc-harness.cjs');

const VISIBLE = `(() => { const p = [...document.querySelectorAll('.epub-chapter p')].find(e => [...e.getClientRects()].some(r => r.right > 5 && r.left < innerWidth && r.bottom > 5 && r.top < innerHeight)); return p ? Number(p.textContent.match(/\\d+/)[0]) : 0; })()`;
/** Meio de uma palavra do parágrafo visível; \`edge\` escolhe a coluna da esquerda ou da direita. */
const WORD = (side, line = 1) => `(() => {
  const half = innerWidth / 2;
  for (const p of document.querySelectorAll('.epub-chapter p')) {
    const node = p.firstChild, range = document.createRange(); let seen = new Set();
    for (let i = 14; i < node.length - 6; i++) {
      if (node.data[i - 1] !== ' ' || !/^[a-zà-ú]{5}/.test(node.data.slice(i, i + 5))) continue;
      range.setStart(node, i); range.setEnd(node, i + 5); const r = range.getBoundingClientRect();
      if (r.left < 0 || r.right > innerWidth || r.top < 60 || r.bottom > innerHeight - 60) continue;
      if (${side === 'left'} !== (r.left < half)) continue;
      seen.add(Math.round(r.top)); if (seen.size < ${line}) continue;
      return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, left: r.left, word: node.data.slice(i).match(/^[a-zà-ú]+/)[0] };
    }
  }
  return null;
})()`;

(async () => {
  const shots = path.resolve('.expo/reader-desktop-web');
  await withReader({ shots, width: 1440, height: 900 }, async t => {
    const { key, mouse, inBook, evaluate, click, there, until, wait, shot, size } = t;
    const epub = await t.importBook('ficticio.epub', 'application/epub+zip', await makeEpub());
    const pdf = await t.importBook('ficticio.pdf', 'application/pdf', await makePdf());
    const wide = await t.importBook('deitado.pdf', 'application/pdf', await makeWidePdf());
    const page = () => inBook(VISIBLE);
    const frame = () => evaluate('(() => { const r = document.querySelector("iframe").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()');
    const at = async point => { const box = await frame(); return [box.x + point.x, box.y + point.y]; };
    const press = async (x, y, count = 1) => { await mouse('mousePressed', x, y, { clickCount: count }); await mouse('mouseReleased', x, y, { clickCount: count }); };
    const menus = () => evaluate(`(() => { const e = document.querySelector('[data-testid="reader-menus"]'); return getComputedStyle(e).opacity > 0.5; })()`);
    const changed = async (label, act, direction) => { const before = await page(); await act(); await until(async () => direction > 0 ? await page() > before : await page() < before, label, 5000); await wait(450); };
    const still = async (label, act, time = 900) => { const before = await page(); await act(); await wait(time); assert.equal(await page(), before, label); };
    const selected = () => inBook('String(getSelection())');
    const blur = () => evaluate('document.activeElement && document.activeElement.blur(); void 0');
    const open = async (id, ready = () => inBook('document.querySelectorAll(".epub-chapter").length > 0')) => { await t.go('/reader/' + id, async () => evaluate('!!document.querySelector("iframe, canvas") || document.body.innerText.includes("Como deseja ler?")')); await until(ready, 'livro pronto'); await wait(1500); };
    const popup = () => there('Grifar em amarelo');

    // --- Linha confortável, contraste e folha nas três larguras ---
    await open(epub);
    for (const [w, h] of [[1280, 800], [1440, 900], [1920, 1080]]) {
      await size(w, h);
      const line = await inBook(`(() => { const p = document.querySelector('.epub-chapter p'); return { width: p.getBoundingClientRect().width, font: parseFloat(getComputedStyle(p).fontSize), cls: document.documentElement.className }; })()`);
      assert.ok(line.width <= line.font * 35 + 1, `comfortable line at ${w}: ${line.width}`); assert.match(line.cls, /reader-spread/);
      const surface = await evaluate(`(() => { let e = document.querySelector('[data-testid="reader-document"]'), out = []; for (; e && e.dataset.testid !== 'root'; e = e.parentElement) { const s = getComputedStyle(e); out.push([s.opacity, s.filter]); } return out; })()`);
      assert.ok(surface.every(([opacity, filter]) => Number(opacity) === 1 && filter === 'none'), 'the page starts at full contrast: ' + JSON.stringify(surface));
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true); await shot('epub-' + w);
    }
    await size(1440, 900);

    // --- Teclado: avança, volta, e continua depois de clicar no livro (que recebe o foco) ---
    await blur();
    for (const [name, options] of [['ArrowRight'], [' '], ['PageDown'], ['ArrowDown']]) await changed(name, () => key(name, options), 1);
    for (const [name, options] of [['ArrowLeft'], [' ', { shift: true }], ['PageUp'], ['ArrowUp']]) await changed('back ' + name, () => key(name, options), -1);
    await still('Alt and Ctrl do not turn', async () => { await key('ArrowRight', { ctrl: true }); });
    const box = await frame();
    await changed('click at the top right turns', () => press(box.x + box.w - 8, box.y + 10), 1);
    assert.equal(await evaluate('document.activeElement.tagName'), 'IFRAME', 'the book has the focus after the click');
    await changed('arrow after the click', () => key('ArrowRight'), 1); await changed('Space after the click', () => key(' ', { shift: true }), -1);
    await changed('click at the bottom left goes back', () => press(box.x + 8, box.y + box.h - 10), -1);

    // --- Clique no meio: menus. Esc esconde e mostra; com foco nos menus escondidos, eles aparecem ---
    assert.equal(await menus(), false);
    await press(box.x + box.w / 2, box.y + box.h - 6); await until(menus, 'menus'); await wait(300); await shot('menus');
    await key('Escape'); await until(async () => !(await menus()), 'Esc hides the menus'); await key('Escape'); await until(menus, 'Esc leaves the focus mode'); await key('Escape'); await until(async () => !(await menus()), 'hidden again');
    await blur(); for (let i = 0; i < 12 && !(await menus()); i++) { await key('Tab'); await wait(150); }
    assert.equal(await menus(), true, 'a hidden menu never holds the focus unseen');
    const ring = await evaluate('(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), visible: document.activeElement.matches(":focus-visible") }; })()');
    assert.deepEqual([ring.style, ring.visible], ['solid', true]); assert.ok(ring.width >= 2); await wait(300); await shot('focus');
    await key('Escape'); await until(async () => !(await menus()), 'hidden'); assert.equal(await evaluate(`!!document.activeElement.closest('[data-testid="reader-menus"]')`), false, 'the focus leaves the hidden menus');

    // --- Roda: um gesto, uma página; a inércia não vira outra; Ctrl + roda fica com o navegador ---
    const wheel = (deltaY, extra = {}) => mouse('mouseWheel', 720, 450, { deltaX: 0, deltaY, ...extra });
    await changed('wheel down', () => wheel(120), 1); await changed('wheel up', () => wheel(-120), -1);
    const start = await page(); await changed('trackpad gesture', async () => { for (let i = 0; i < 14; i++) await wheel(18); }, 1); const once = await page();
    await changed('back once', () => wheel(-120), -1); assert.equal(await page(), start, 'a long gesture turned one page, not several'); assert.ok(once > start);

    // --- Seleção com o mouse: não vira a página, completa as palavras e abre o grifo ---
    const from = await inBook(WORD('left', 2)); let [x, y] = await at(from);
    await still('dragging never turns', async () => { await mouse('mousePressed', x, y); for (let i = 1; i <= 12; i++) await mouse('mouseMoved', x + i * 18, y, { buttons: 1 }); await mouse('mouseReleased', x + 216, y); });
    await until(popup, 'popup after dragging'); const text = await selected(); assert.ok(text.startsWith(from.word), `whole first word: "${text}" / ${from.word}`); assert.equal(text, text.trim()); await shot('selection');
    const sheet = await evaluate(`document.querySelector('[aria-label="Grifar trecho"]').getBoundingClientRect().width`); assert.ok(sheet <= 520, 'compact popup: ' + sheet);
    await still('no page turn while the popup is open', async () => { await key(' '); await wheel(120); });
    await key('2'); await until('Grifo salvo em verde.'); assert.equal(await popup(), false);
    // Arrastar até a margem da direita, onde um clique viraria na hora.
    { const word = await inBook(WORD('right', 2)), [wx, wy] = await at(word), end = box.x + box.w - 12; await still('dragging into the margin never turns', async () => { await mouse('mousePressed', wx, wy); for (let i = 1; i <= 12; i++) await mouse('mouseMoved', wx + (end - wx) * i / 12, wy, { buttons: 1 }); await mouse('mouseReleased', end, wy); }); await until(popup, 'popup after dragging into the margin'); await key('Escape'); await until(async () => !(await popup()), 'closed'); await wait(400); }
    // Dois cliques numa palavra da lateral, onde um clique viraria a página.
    const side = await inBook(WORD('right', 3)); [x, y] = await at({ x: Math.max(side.x, (await frame()).w * 0.72), y: side.y });
    await still('a double click in the turning area selects', async () => { await press(x, y, 1); await press(x, y, 2); }, 700);
    await until(popup, 'popup after a double click'); assert.match((await selected()).trim(), /^[\p{L}\p{N}'’-]+$/u);
    await still('clicking away closes the selection and does not turn', async () => { await press(box.x + 10, box.y + 200); }, 700); assert.equal(await popup(), false); assert.equal(await selected(), '');
    await changed('the next click turns again', () => press(box.x + box.w - 8, box.y + 200), 1);
    // Um clique só, sobre uma palavra, vira depois de um instante.
    const single = await inBook(WORD('left', 4)); if (single.x < (await frame()).w * 0.3) { [x, y] = await at(single); await changed('one click on a word still turns', () => press(x, y), -1); }
    // Trecho na parte de baixo: o pop-up vai para cima.
    const low = await inBook(`(() => { const found = []; for (const p of document.querySelectorAll('.epub-chapter p')) { const range = document.createRange(), node = p.firstChild; for (let i = 14; i < node.length - 6; i += 7) { range.setStart(node, i); range.setEnd(node, i + 1); const r = range.getBoundingClientRect(); if (r.left > 60 && r.right < innerWidth / 2 && r.bottom > innerHeight - 160 && r.bottom < innerHeight - 20 && node.data[i].trim()) found.push({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }); } } return found[0] ?? null; })()`);
    assert.ok(low, 'text near the end of the page'); [x, y] = await at(low); await press(x, y, 1); await press(x, y, 2); await until(popup, 'popup low'); await wait(300);
    const covers = await evaluate(`(() => { const r = document.querySelector('[aria-label="Grifar trecho"]').getBoundingClientRect(); return r.bottom > ${y - 12} && r.top < ${y + 12}; })()`); assert.equal(covers, false, 'the popup does not cover the selection'); await shot('selection-low');
    await key('Escape'); await until(async () => !(await popup()), 'Esc closes the selection'); assert.equal(await menus(), false, 'and nothing else');

    // --- Grifar só com o teclado ---
    await key('g'); await until(popup, 'G starts a selection'); const first = await selected(); assert.ok(first);
    await key('ArrowRight'); await until(async () => (await selected()) !== first, 'next word'); const second = await selected();
    await key('ArrowRight', { shift: true }); await until(async () => (await selected()).length > second.length, 'grow'); assert.ok((await selected()).startsWith(second)); await shot('keyboard-selection');
    await key('ArrowLeft', { shift: true }); await until(async () => (await selected()) === second, 'shrink'); await key('ArrowLeft'); await until(async () => (await selected()) === first, 'previous word');
    await key('3'); await until('Grifo salvo em azul.');

    // --- Busca, ajuda e atalhos de uma letra desligados ---
    await key('f', { ctrl: true }); await until(() => there('Fechar ajustes de leitura'), 'search opens'); assert.equal(await evaluate(`document.activeElement.getAttribute('aria-label')`), 'Buscar no livro', 'ready to type');
    const typed = await page(); for (const letter of 'ilhas g?') await key(letter); assert.equal(await evaluate('document.activeElement.value'), 'ilhas g?', 'typing is never a shortcut'); assert.equal(await page(), typed);
    await key('Escape'); await until(async () => !(await there('Fechar ajustes de leitura')), 'Esc closes the search'); await wait(500);
    await key('/'); await until(() => there('Fechar ajustes de leitura'), '/ opens the search'); await evaluate(`(() => { const e = document.activeElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, 'Parágrafo 120'); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await wait(200); await key('Enter'); await until(() => evaluate(`Boolean(document.querySelector('[aria-label^="Trecho 1 de 1, Capítulo 5:"]'))`), 'the passage is listed with its chapter'); // 14/12/2026: the search lists, the reader chooses
    await evaluate(`document.querySelector('[aria-label^="Trecho 1 de 1"]').click()`); await until(async () => (await inBook(`[...document.querySelectorAll('.epub-chapter p')].some(p => p.textContent.startsWith('Parágrafo 120:') && [...p.getClientRects()].some(r => r.left >= 0 && r.right <= innerWidth + 1))`)), 'the search goes there'); await wait(900);
    assert.equal(await inBook('document.getElementById("reader-viewport").scrollLeft + document.scrollingElement.scrollLeft'), 0, 'the book never scrolls inside its page');
    await blur(); await key('?'); await until('Atalhos de uma letra'); await wait(300); await shot('shortcuts'); for (const words of ['Page Down', 'Shift + Espaço', 'Ctrl + F', 'Grifar em amarelo, verde, azul, rosa ou roxo', 'dois cliques']) assert.ok((await t.text()).includes(words), words);
    await evaluate(`document.querySelector('input[aria-label="Atalhos de uma letra"], [role="switch"][aria-label="Atalhos de uma letra"]').click()`); await wait(300); assert.ok(!(await t.text()).includes('Abrir as marcações'), 'the list follows the setting');
    await key('Escape'); await until(async () => !(await t.text()).includes('Atalhos de uma letra'), 'help closed'); await wait(300);
    await blur(); await still('letters off', async () => { await key('s'); await key('g'); await key('/'); await key('?'); }); assert.equal(await popup(), false); assert.ok(!(await t.text()).includes('Atalhos de uma letra')); assert.equal(await there('Fechar o painel'), false);
    await changed('arrows keep working', () => key('ArrowLeft'), -1); await key('F1'); await until('Atalhos de uma letra'); await evaluate(`document.querySelector('input[aria-label="Atalhos de uma letra"], [role="switch"][aria-label="Atalhos de uma letra"]').click()`); await wait(200); await key('Escape'); await wait(500);

    // --- Painel lateral: continua aberto, leva ao item e guarda a escolha ---
    await blur(); const anchor = await page(); await key('s'); await until(() => there('Fechar o painel'), 'S opens the panel'); await wait(1200); await shot('panel-contents');
    const panel = await evaluate(`(() => { const p = document.querySelector('[data-testid="reader-side-panel"]').getBoundingClientRect(), b = document.querySelector('iframe').getBoundingClientRect(); return { role: document.querySelector('[data-testid="reader-side-panel"]').getAttribute('role'), right: p.right, book: b.left }; })()`);
    assert.ok(panel.role === 'complementary' && panel.book >= panel.right, 'the panel never covers the book'); assert.equal(await inBook(`[...document.querySelectorAll('.epub-chapter p')].some(p => p.textContent.startsWith('Parágrafo ${anchor}:') && [...p.getClientRects()].some(r => r.left >= 0 && r.right <= innerWidth + 1))`), true, 'opening the panel keeps the place');
    await click('Ir para: Capítulo 2'); await until(async () => (await inBook(`[...document.querySelectorAll('h1')].some(h => h.textContent === 'Capítulo 2' && h.getBoundingClientRect().left >= 0 && h.getBoundingClientRect().right <= innerWidth + 1)`)), 'chapter 2'); assert.equal(await there('Fechar o painel'), true, 'it stays open'); await wait(500);
    await changed('reading goes on with the panel open', async () => { await blur(); await key('ArrowRight'); }, 1);
    await click('Grifos'); await until('Criar e editar em Marcações'); await shot('panel-highlights');
    const marks = await evaluate(`[...document.querySelectorAll('[aria-label^="Ir ao grifo em "]')].map(e => e.getAttribute('aria-label'))`); assert.equal(marks.length, 2); assert.ok(marks.some(m => m.startsWith('Ir ao grifo em verde')) && marks.some(m => m.startsWith('Ir ao grifo em azul')));
    const green = marks.find(m => m.includes('verde')), away = await page(); await click(green); await until(async () => (await page()) !== away, 'the highlight goes to its place'); assert.equal(await there('Fechar o painel'), true);
    await click('Marcadores'); await until('Seus marcadores aparecem aqui.'); await click('Criar e editar em Marcações'); await until('Voltar à leitura'); await click('Marcadores'); await click('Usar página atual'); await click('Salvar marcador'); await until('Marcador salvo.'); await wait(400); await shot('panel-and-markings'); await click('Voltar à leitura'); await until(() => evaluate(`!!document.querySelector('[aria-label^="Ir ao marcador: "]')`), 'the new bookmark appears');
    await size(1280, 800); assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true); await shot('panel-1280'); await size(1440, 900);
    await open(epub); await until(() => there('Fechar o painel'), 'the choice is kept'); await blur(); await key('s'); await until(async () => !(await there('Fechar o painel')), 'S closes it'); await wait(900);

    // --- Luminosidade: escurece a página toda, sem apagar o texto ---
    const settings = async act => { if (!(await menus())) { await blur(); await key('Escape'); await until(menus, 'menus'); } await click('Abrir configurações de leitura'); await wait(400); await act(); await click('Fechar ajustes de leitura'); await wait(500); await blur(); if (await menus()) await key('Escape'); await wait(400); };
    await settings(async () => { assert.equal(await evaluate(`document.querySelector('[aria-label="Não escurecer a página"]').getAttribute('aria-checked')`), 'true'); await click('Não escurecer a página'); });
    const dim = await evaluate(`(() => { for (let e = document.querySelector('[data-testid="reader-document"]'); e; e = e.parentElement) { const s = getComputedStyle(e); if (s.filter !== 'none') return { filter: s.filter, opacity: s.opacity }; } return null; })()`); assert.deepEqual(dim, { filter: 'brightness(0.65)', opacity: '1' }); await shot('dimmed');
    await settings(() => click('Não escurecer a página'));

    // --- Rolagem: as teclas e a roda movem o texto; o clique não vira página ---
    await settings(() => click('Rolar para baixo')); await wait(900);
    const top = () => inBook('document.getElementById("reader-viewport").scrollTop'), moved = async (label, act, direction) => { const before = await top(); await act(); await until(async () => direction > 0 ? await top() > before : await top() < before, label, 5000); await wait(300); };
    const wideLine = await inBook(`document.querySelector('.epub-chapter p').getBoundingClientRect().width`); assert.ok(wideLine <= 16 * 35 + 1, 'comfortable line when scrolling');
    await blur(); await moved('down', () => key('ArrowDown'), 1); await moved('space', () => key(' '), 1); await moved('up', () => key('ArrowUp'), -1); await moved('wheel scrolls', () => wheel(200), 1);
    { const b = await frame(); await moved('the scrollbar is the browser\x27s', () => press(b.x + b.w - 6, b.y + b.h - 60), 1); await wait(500); assert.equal(await menus(), false, 'and never opens the menus'); }
    { const before = await top(), b = await frame(); await press(b.x + b.w * 0.8, b.y + 300); await wait(700); assert.equal(await top(), before, 'no turning click when scrolling'); assert.equal(await menus(), true); await moved('keys after the click', () => key('PageDown'), 1); await key('Escape'); } await shot('scroll');
    await settings(() => click('Virar páginas')); await wait(900);

    // --- PDF Original: sem barras, inteiro, duas páginas opcionais e página ampliada ---
    await open(pdf, () => t.text().then(value => value.includes('Como deseja ler?')));
    await evaluate(`[...document.querySelectorAll('[role="button"]')].find(e => e.textContent.startsWith('PDF Original')).click()`); await until(() => evaluate('document.querySelector("canvas")?.width > 300'), 'PDF page'); await wait(1200);
    const stage = () => evaluate(`(() => { const c = [...document.querySelectorAll('canvas')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect()), s = document.querySelector('[data-pdf-pages]').parentElement; return { pages: c.length, top: Math.min(...c.map(r => r.top)), bottom: Math.max(...c.map(r => r.bottom)), right: Math.max(...c.map(r => r.right)), bars: s.scrollHeight > s.clientHeight || s.scrollWidth > s.clientWidth, scroll: s.scrollTop, max: s.scrollHeight - s.clientHeight }; })()`);
    const number = () => t.text().then(value => Number(value.match(/Página (\d+) de/)[1]));
    for (const [w, h] of [[1280, 800], [1440, 900], [1920, 1080]]) { await size(w, h); await wait(700); const s = await stage(); assert.ok(s.pages === 1 && s.top >= 0 && s.bottom <= h && !s.bars, `whole page and no bars at ${w}: ${JSON.stringify(s)}`); }
    await size(1440, 900); await blur(); await key('ArrowRight'); await until(async () => await number() === 2, 'next'); await wheel(120); await until(async () => await number() === 3, 'wheel'); await wait(600); await wheel(-120); await until(async () => await number() === 2, 'wheel back'); await wait(600);
    await settings(() => click('Duas páginas')); await until(async () => (await stage()).pages === 2, 'two pages'); await wait(700); { const s = await stage(); assert.ok(s.top >= 0 && s.bottom <= 900 && s.right <= 1440 && !s.bars, JSON.stringify(s)); } await shot('pdf-two');
    await blur(); await key('ArrowRight'); await until(async () => await number() === 3, 'from the pair 1-2 to 3-4'); await key('ArrowRight'); await until(async () => await number() === 5, 'and to 5-6'); await key('ArrowLeft'); await until(async () => await number() === 3, 'and back'); await key('ArrowLeft'); await until(async () => await number() === 1, 'to the start');
    await settings(() => click('Uma página')); await until(async () => (await stage()).pages === 1, 'one page again');
    await settings(async () => { for (let i = 0; i < 4; i++) await click('Aumentar zoom'); }); await until(async () => (await stage()).bars, 'zoomed'); await wait(900);
    { const s = await stage(); assert.ok(s.top >= 0 && s.scroll === 0, 'the top of a zoomed page can be reached: ' + JSON.stringify(s)); } await shot('pdf-zoom');
    const n = await number(); await blur(); await key('ArrowDown'); await until(async () => (await stage()).scroll > 0, 'down moves the zoomed page'); assert.equal(await number(), n);
    for (let i = 0; i < 12; i++) await wheel(200); await wait(250); { const s = await stage(); assert.ok(Math.abs(s.scroll - s.max) < 2, 'the wheel reaches the end'); assert.equal(await number(), n, 'and the same gesture does not turn'); }
    await wait(700); await wheel(200); await until(async () => await number() === n + 1, 'a new gesture at the end turns'); await until(async () => (await stage()).scroll === 0, 'the new page starts at the top');
    await settings(async () => { for (let i = 0; i < 4; i++) await click('Diminuir zoom'); await click('Duas páginas'); });
    // Páginas deitadas ficariam pequenas demais em dupla: continua uma, e o passo também.
    await open(wide, () => t.text().then(value => value.includes('Como deseja ler?'))); await evaluate(`[...document.querySelectorAll('[role="button"]')].find(e => e.textContent.startsWith('PDF Original')).click()`); await until(() => evaluate('document.querySelector("canvas")?.width > 300'), 'wide PDF'); await wait(1200);
    assert.equal((await stage()).pages, 1, 'landscape pages stay alone'); await blur(); await key('ArrowRight'); await until(async () => await number() === 2, 'one at a time'); await shot('pdf-wide');
    await key('m'); await until('Voltar à leitura'); await wait(600); await key('Escape'); await until(async () => !(await t.text()).includes('Voltar à leitura'), 'Esc closes the markings'); await blur(); await still2(t, number);

    // --- Celular: as zonas de toque continuam, e nada do PC liga ---
    await size(390, 844, true); await t.client.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await t.client.command('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }] });
    await open(epub);
    assert.equal(await inBook('document.documentElement.classList.contains("reader-desktop")'), false); assert.equal(await inBook('getComputedStyle(document.querySelector(".epub-chapter p")).userSelect'), 'none');
    for (const label of ['Página anterior', 'Alternar menus e controles de leitura', 'Próxima página']) assert.equal(await there(label), true, label);
    assert.equal(await there('Atalhos do teclado'), false); assert.equal(await evaluate(`!!document.querySelector('[data-testid="reader-side-panel"]')`), false);
    await changed('the touch area turns the page', () => click('Próxima página'), 1); await shot('phone-390');
    // Contraste (14/12/2026): a página começa sem escurecer; a barra escurece a página toda, sem apagar o texto; e o botão volta ao começo.
    const layers = () => evaluate(`(() => { const out = []; for (let e = document.querySelector('iframe'); e && e.id !== 'root'; e = e.parentElement) { const s = getComputedStyle(e); if (s.opacity !== '1' || s.filter !== 'none') out.push([s.opacity, s.filter]); } return out; })()`);
    assert.deepEqual(await layers(), [], 'full contrast on the phone too');
    const phoneSettings = async act => { if (!(await menus())) { await click('Alternar menus e controles de leitura'); await until(menus, 'phone menus'); } await click('Abrir configurações de leitura'); await wait(500); await act(); await click('Fechar ajustes de leitura'); await wait(500); };
    const checked = () => evaluate(`document.querySelector('[aria-label="Não escurecer a página"]').getAttribute('aria-checked')`);
    await phoneSettings(async () => {
      assert.equal(await checked(), 'true');
      for (const width of [320, 390]) { await size(width, 844, true); const box = await evaluate(`(() => { const r = document.querySelector('[aria-label="Não escurecer a página"]').getBoundingClientRect(); return [r.left, r.right, r.height, document.documentElement.scrollWidth]; })()`); assert.ok(box[0] >= 0 && box[1] <= width && box[2] >= 44 && box[3] <= width, `the button fits at ${width}: ${box}`); await shot('phone-light-' + width); }
      await click('Não escurecer a página'); });
    assert.deepEqual(await layers(), [['1', 'brightness(0.65)']], 'the whole page dims, the text does not fade');
    await phoneSettings(async () => { assert.equal(await checked(), 'false'); await click('Não escurecer a página'); }); assert.deepEqual(await layers(), []);

    assert.deepEqual(t.errors, [], 'no page errors'); assert.deepEqual(t.blocked, [], 'the published Content-Security-Policy blocks nothing of the reader');
  });
  console.log('PASS reader on the PC (exported site, Chromium, real keyboard and mouse events): line of up to 35 em and full contrast at 1280/1440/1920; keys before and after clicking the book; Esc, hidden menus and visible focus; one page per wheel gesture; drag and double click select whole words and never turn; highlights by mouse and by keyboard only; search, help, letter shortcuts off; side panel with contents, highlights and bookmarks; dimming; scrolling; PDF Original whole, in pairs, landscape and zoomed; the phone keeps its touch areas. Fictitious account and books.');
})().catch(error => { console.error(error); process.exitCode = 1; });

async function still2(t, number) { const before = await number(); await t.key('/'); await t.key('g'); await t.key('f', { ctrl: true }); await t.wait(500); assert.equal(await number(), before); assert.equal(await t.there('Fechar ajustes de leitura'), false, 'PDF Original has no search and no highlight'); }
