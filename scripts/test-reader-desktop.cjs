// Leitor no PC (30/11/2026, tarefa 7): regras do teclado, da roda, da linha e da luz, e a prova de que o documento usado no Android
// é, byte a byte, o de antes da mudança. O comportamento na tela fica em `npm run test:reader:desktop:web` (Chromium).
const assert = require('node:assert/strict'), crypto = require('node:crypto'), vm = require('node:vm');
const load = require('./community-test-loader.cjs')({ '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {} } } });

// --- O documento do Android não mudou ---
const { createEpubReaderDocument } = load('src/presentation/components/EpubReaderDocument.ts');
const chapters = [{ id: 'a', bookId: 'b', title: 'Um', html: '<h1>Um</h1><p>Texto fictício.</p>', orderIndex: 0, characterCount: 15 }];
const base = { fontSize: 16, fontFamily: 'Georgia', marginSize: 20, textColor: '#2b2b2b', backgroundColor: '#f5ebd9', scriptNonce: 'abcdef0123456789abcdef' };
const html = options => createEpubReaderDocument(chapters, options).replace(/\r\n/g, '\n'), hash = text => crypto.createHash('sha256').update(text).digest('hex');
// Calculados em 0952367, antes da tarefa 7. Uma mudança intencional no leitor do Android exige recalcular os dois, com teste no aparelho.
// 03/12/2026: recalculados para as fontes extras (só acréscimos: `updateFontFace`, a última tipografia e os nomes das quatro famílias;
// conferido linha a linha contra 6ff986d8…). Teste no aparelho: NÃO TESTADO até um APK novo.
// 03/12/2026: de novo para o GRIFO 03 (só `shrinkEnd`/`shrinkStart` respeitando a troca de bloco; `test-highlight-blocks-web`).
// 08/12/2026: de novo para o M8 da auditoria (só `scrollCurrentPage`: o fim da rolagem é a última página; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
// 08/12/2026: M9 (só o link de capítulo na Rolagem, que leva o capítulo ao topo da tela; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
// 09/12/2026: M11 (só `resetPagedScroll` e `fragmentTarget`: busca e links #id sem rolagem interna no modo Páginas; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
// 09/12/2026: M37 (só a classe `reader-searching`: o texto aceita seleção durante a busca; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
// 14/12/2026: tabelas da Leitura Livre (só acréscimos: o CSS de `pdf-reflow-table` e `fitReflowTables`, que não faz nada sem tabela; `test:reader:reflow:table:web`). Teste no aparelho: NÃO TESTADO.
// 14/12/2026: Vocabulário (só acréscimos: `studySentence` e o campo `sentence` na resposta da seleção; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
// 14/12/2026: lista de resultados da busca (`studySearch`, `studySearchGo` e `studyMarkFound` no lugar de `window.searchText` e da classe `reader-searching`; `test:reader:browser`). Teste no aparelho: NÃO TESTADO.
assert.equal(hash(html(base)), 'e96d923c46a70f0590d22c66d0a2ca20f5ecb0bfc7522cef7cdb138f9ec27acd', 'the Android document is the same, byte by byte');
assert.equal(hash(html({ ...base, initialRestorePending: true, lineHeight: 1.8, paragraphSpacing: 1.2, maxWidth: 600, alignment: 'justify', allowTextSelection: true })), '19219c345663c434d656c4689e36128d465aa127d80b6f3a531d63302b8f1de9', 'with every option too');
assert.ok(!/desktop(?:Input|On|Wheel|Scroll)|reader-desktop|createWheelTurner/.test(html(base)), 'nothing of the PC reaches Android');
assert.ok(!/desktopInput|\bspread\b/.test(require('node:fs').readFileSync('src/presentation/components/EpubPageViewer.native.tsx', 'utf8')), 'the Android viewer never asks for it');
const web = html({ ...base, desktopInput: true }); assert.match(web, /updateDesktop/); assert.match(web, /html\.reader-desktop/);
{ // O script inteiro da Web continua válido e parado até ser ligado.
  const script = web.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>\s*<\/body>/)[1]; new vm.Script(script); assert.match(script, /var desktopOn = false/);
}

// --- Atalhos ---
const { readerShortcut, READER_SHORTCUT_HELP } = load('src/domain/reader/readerShortcuts.ts');
const context = { text: true, vertical: false, selection: null, letters: true };
const run = (key, modifiers = {}, change = {}) => readerShortcut({ key, shift: false, ctrl: false, alt: false, meta: false, ...modifiers }, { ...context, ...change });
for (const key of ['ArrowRight', 'ArrowDown', ' ', 'PageDown']) assert.equal(run(key), 'next', key);
for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp']) assert.equal(run(key), 'previous', key);
assert.equal(run(' ', { shift: true }), 'previous'); assert.equal(run('ArrowRight', { shift: true }), null, 'Shift + arrow is for selecting');
assert.deepEqual(['ArrowDown', 'ArrowUp', 'ArrowRight'].map(key => run(key, {}, { vertical: true })), ['down', 'up', 'next']);
assert.deepEqual([run('Escape'), run('F1'), run('?', { shift: true }), run('?'), run('/'), run('s'), run('S'), run('m'), run('g')], ['escape', 'help', 'help', 'help', 'search', 'contents', 'contents', 'markings', 'highlight']);
assert.deepEqual([run('f', { ctrl: true }), run('F', { meta: true }), run('f', { ctrl: true, shift: true }), run('f', { ctrl: true, alt: true }), run('f')], ['search', 'search', null, null, null]);
// O que é do navegador ou do sistema continua deles.
for (const [key, modifiers] of [['c', { ctrl: true }], ['ArrowLeft', { alt: true }], ['ArrowRight', { ctrl: true }], ['s', { ctrl: true }], ['s', { meta: true }], ['s', { shift: true }], ['Tab', {}], ['Enter', {}], ['Home', {}], ['F5', {}], ['Dead', {}], ['1', {}]]) assert.equal(run(key, modifiers), null, key + JSON.stringify(modifiers));
// Segurar a tecla vira páginas, mas não abre e fecha janelas.
assert.equal(run('ArrowRight', { repeat: true }), 'next'); for (const key of ['s', 'm', 'g', '?', '/', 'Escape', 'F1']) assert.equal(run(key, { repeat: true }), null, 'repeat ' + key);
// PDF Original: sem busca nem grifo, e o Ctrl+F é do navegador.
for (const [key, modifiers] of [['f', { ctrl: true }], ['/', {}], ['g', {}]]) assert.equal(run(key, modifiers, { text: false }), null, key);
assert.equal(run('m', {}, { text: false }), 'markings');
// Atalhos de uma letra, número ou sinal desligados (WCAG 2.1.4): os demais continuam.
for (const key of ['s', 'm', 'g', '?', '/']) assert.equal(run(key, {}, { letters: false }), null, key);
assert.deepEqual([run('ArrowRight', {}, { letters: false }), run('F1', {}, { letters: false }), run('f', { ctrl: true }, { letters: false }), run('Escape', {}, { letters: false })], ['next', 'help', 'search', 'escape']);
for (const key of ['2', 'g']) assert.equal(run(key, {}, { letters: false, selection: 'text' }), null);
// Com um trecho escolhido, nenhuma tecla vira a página.
const selecting = (key, modifiers) => run(key, modifiers, { selection: 'text' });
assert.deepEqual([selecting('ArrowRight'), selecting('ArrowLeft'), selecting('ArrowRight', { shift: true }), selecting('ArrowLeft', { shift: true }), selecting('1'), selecting('5'), selecting('g'), selecting('Escape')], ['wordNext', 'wordPrevious', 'grow', 'shrink', 'color1', 'color5', 'color1', 'escape']);
for (const key of [' ', 'PageDown', 'PageUp', 'ArrowDown', 's', 'm', '6', '0', '?']) assert.equal(selecting(key), null, key);
assert.deepEqual([run('Escape', {}, { selection: 'word' }), run('ArrowRight', {}, { selection: 'word' }), run('1', {}, { selection: 'word' })], ['escape', null, null]);
// A ajuda não promete tecla que não existe e marca todas as que podem ser desligadas.
const names = { '→': 'ArrowRight', '←': 'ArrowLeft', '↓': 'ArrowDown', '↑': 'ArrowUp', 'Espaço': ' ', 'Page Down': 'PageDown', 'Page Up': 'PageUp', 'Esc': 'Escape', '1 a 5': '1' };
for (const group of READER_SHORTCUT_HELP) for (const item of group.items) for (const label of item.keys) {
  const parts = label.split(' + '), key = parts.at(-1), modifiers = { shift: parts.includes('Shift'), ctrl: parts.includes('Ctrl') };
  const real = names[key] ?? (key.length === 1 ? key.toLowerCase() : key), selection = /trecho/.test(item.text) && key !== 'Esc' || key === '1 a 5' ? 'text' : null;
  assert.ok(run(real, modifiers, { selection }), `the help lists ${label}`);
  assert.equal(run(real, modifiers, { selection, letters: false }) === null, !!item.letter, `${label} is marked as a letter shortcut`);
  if (item.onlyText && !selection) assert.equal(run(real, modifiers, { text: false }), null, `${label} is only for text`);
}

// --- Onde uma tecla vale ---
const { acceptsReaderKey } = require('./community-test-loader.cjs')({ react: { useCallback: x => x, useEffect() {}, useRef: current => ({ current }) }, 'react-native': { Platform: { OS: 'web' } } })('src/presentation/hooks/useReaderShortcuts.ts');
const element = kind => ({ closest: selector => selector.split(',').some(part => part.trim() === kind) ? {} : null });
assert.equal(acceptsReaderKey(null, 's'), true); assert.equal(acceptsReaderKey({}, 's'), true, 'the window itself');
for (const kind of ['input', 'textarea', 'select', "[contenteditable='true']", "[role='dialog']", "[aria-modal='true']"]) for (const key of ['s', ' ', 'Escape', 'ArrowRight']) assert.equal(acceptsReaderKey(element(kind), key), false, kind + key);
assert.deepEqual([acceptsReaderKey(element("[role='slider']"), 'ArrowRight'), acceptsReaderKey(element("[role='slider']"), 'Escape')], [false, true]);
for (const kind of ['button', 'a', "[role='button']", "[role='tab']", "[role='switch']"]) assert.deepEqual([acceptsReaderKey(element(kind), ' '), acceptsReaderKey(element(kind), 'ArrowRight')], [false, true], kind);

// --- Roda e trackpad ---
const { WHEEL_TURN_SOURCE } = load('src/domain/reader/wheelTurn.ts');
const createWheelTurner = new Function(`${WHEEL_TURN_SOURCE}; return createWheelTurner;`)();
const wheel = events => { const turns = [], feed = createWheelTurner(direction => turns.push(direction)); for (const [now, deltaY, extra] of events) feed({ deltaX: 0, deltaY, deltaMode: 0, ...extra }, now); return turns; };
assert.deepEqual(wheel([[0, 120]]), [1]); assert.deepEqual(wheel([[0, -120]]), [-1]); assert.deepEqual(wheel([[0, 3, { deltaMode: 1 }]]), [1], 'lines'); assert.deepEqual(wheel([[0, 0]]), []);
assert.deepEqual(wheel([[0, 0, { deltaX: 90 }]]), [1], 'sideways'); assert.deepEqual(wheel([[0, 10], [20, 10]]), [], 'a small touch does nothing');
assert.deepEqual(wheel(Array.from({ length: 90 }, (_, i) => [i * 16, 60 * 0.95 ** i + 1])), [1], 'a gesture and its inertia (1.4 s) turn one page');
assert.deepEqual(wheel([[0, 120], [60, 120], [120, 120]]), [1], 'three quick notches are one gesture'); assert.deepEqual(wheel([[0, 120], [300, 120], [600, 120]]), [1, 1, 1], 'separate notches');
assert.deepEqual(wheel(Array.from({ length: 21 }, (_, i) => [i * 100, 120])), [1, 1, 1, 1, 1], 'spinning without stopping: at most two a second');
assert.deepEqual(wheel([[0, 120], [260, -120]]), [1, -1], 'changing direction'); assert.deepEqual(wheel([[0, 120], [100, -120]]), [1], 'too soon');

// --- Linha, folha e luz ---
const { comfortableTextWidth, webPageLight, desktopReaderFrame, dimColor, DESKTOP_PAGE_WIDTH } = load('src/presentation/layout/desktopReaderFrame.ts');
assert.deepEqual([comfortableTextWidth(16, 900), comfortableTextWidth(22, 900), comfortableTextWidth(30, 900), comfortableTextWidth(16, 500), comfortableTextWidth(16, 1200)], [560, 770, 900, 500, 1200], 'grows with the letter, never wider than chosen; "Larga" is respected');
const frame = (width, layout, text) => desktopReaderFrame({ width, height: 900, layout, text });
for (const [width, layout, columns] of [[1280, 'spread', 2], [1440, 'spread', 2], [1920, 'spread', 2], [1440, 'single', 1], [1440, 'scroll', 1]]) {
  const got = frame(width, layout, { width: 560, margin: 30 }); assert.ok(got.width <= columns * 660 && got.width <= width - 48 && got.width <= DESKTOP_PAGE_WIDTH[layout], JSON.stringify([width, layout, got]));
  assert.equal(got.left + got.width + got.right, width); assert.ok(Math.abs(got.left - got.right) <= 1, 'centred');
}
assert.equal(frame(1920, 'spread', { width: 1200, margin: 12 }).width, 1440); assert.equal(frame(1920, 'spread').width, 1440, 'without the text it is as before');
assert.deepEqual([webPageLight(65, true, 65), webPageLight(65, false, 65), webPageLight(40, true, 65), webPageLight(100, false, 65), webPageLight(20, false, 65)], [1, 0.65, 0.4, 1, 0.35], 'never touched: full light; an earlier choice still counts');
assert.deepEqual([dimColor('#F3E5C8', 1), dimColor('#F3E5C8', 0.5), dimColor('#ffffff', 0.65), dimColor('red', 0.5)], ['#F3E5C8', '#7a7364', '#a6a6a6', 'red']);
// Contraste do texto em todos os temas, da luz inicial (100%) até 70%. Abaixo disso é escolha de quem lê: no Sépia, 65% já dá 4,44:1.
const { readerThemes, contrastRatio } = load('src/theme/tokens.ts');
for (const [name, theme] of Object.entries(readerThemes)) for (const light of [1, 0.85, 0.7]) {
  const ratio = contrastRatio(dimColor(theme.text, light), dimColor(theme.background, light)); assert.ok(ratio >= 4.5, `${name} at ${light}: ${ratio.toFixed(2)}`);
}
// O contorno do foco aparece sobre o livro e sobre os painéis do leitor (mínimo de 3:1).
for (const [name, theme] of Object.entries(readerThemes)) for (const surface of [theme.background, theme.panel]) assert.ok(contrastRatio(theme.accent, surface) >= 3, `focus on ${name}`);

const { sideTabs } = load('src/presentation/layout/desktopSheet.ts');
assert.deepEqual([sideTabs(true, true), sideTabs(false, true), sideTabs(false, false)], [['contents', 'highlights', 'bookmarks'], ['highlights', 'bookmarks'], ['bookmarks']]);

console.log('PASS reader on the PC: Android document unchanged byte by byte; shortcuts (browser keys left alone, letters can be off, help matches), where keys count, one page per wheel gesture, comfortable line and sheet, dimming with at least 4.5:1 in every theme at 70-100%, focus of 3:1, side panel tabs.');
