// Precisão da Leitura Livre (01/12/2026): PDFs criados aqui, lidos pelo pdf.js e convertidos pelo código do app, comparados bloco a bloco com o
// resultado exato. Em todos, nenhuma letra pode sumir, a não ser cabeçalho ou número de página que o caso declara. Sem navegador e sem livro real.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const resolve = Module._resolveFilename; Module._resolveFilename = function (name, ...rest) { return resolve.call(this, name.startsWith('@/') ? path.resolve(__dirname, '..', name.slice(2)) : name, ...rest); };
const { buildPdfReflowDocument, toStoredReflowChapters } = require('../src/data/local/PdfReflowDocumentBuilder.ts'), { PDFDocument, StandardFonts } = require('pdf-lib');

const WORDS = 'casa rio cartas antigas ninguém sabia quem tinha escrito naquela tarde de chuva enquanto cidade dormia menino abriu janela para ouvir vento entre árvores quintal velho caderno mapas ilhas distantes'.split(' ');
/** Frases sempre iguais, com começo e fim reconhecíveis. */
function prose(seed, words = 55) { let s = seed * 7919 + 13; const out = []; for (let i = 0; i < words; i++) { s = (s * 1103515245 + 12345) % 2147483648; out.push(WORDS[s % WORDS.length]); } return `Trecho ${seed} ${out.join(' ')}.`; }

async function sheet() {
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman); let page;
  const api = {
    pdf, font, add: (size = [595, 842]) => (page = pdf.addPage(size)),
    put: (text, x, y, size = 12) => page.drawText(text, { x, y, size, font }),
    /** Quebra como um editor de texto: a próxima palavra só vai para outra linha quando não cabe. Devolve as linhas. */
    lines(text, width, size = 12, indent = 0) { const out = []; let line = ''; for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (font.widthOfTextAtSize(next, size) > width - (out.length ? 0 : indent)) { out.push(line); line = word; } else line = next; } out.push(line); return out; },
    /** Escreve as linhas; justificadas, palavra por palavra, menos a última. */
    flow(lines, { x = 70, y, width = 455, size = 12, leading = 16, indent = 0, justify = false, last = true }) {
      lines.forEach((line, n) => { const left = x + (n === 0 ? indent : 0); if (justify && (n < lines.length - 1 || !last)) { const words = line.split(' '), free = width - (left - x) - words.reduce((sum, word) => sum + font.widthOfTextAtSize(word, size), 0), gap = free / Math.max(1, words.length - 1); let at = left; for (const word of words) { api.put(word, at, y, size); at += font.widthOfTextAtSize(word, size) + gap; } } else api.put(line, left, y, size); y -= leading; });
      return y;
    },
  };
  return api;
}
async function extract(pdf) { return extractBytes(await pdf.save()); }
async function extractBytes(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }), doc = await task.promise, pages = [];
  for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), text = await page.getTextContent(); pages.push({ pageNumber: n, pageWidth: view.width, pageHeight: view.height, images: [], textItems: text.items.filter(item => typeof item.str === 'string' && item.str.length && item.transform).map(item => ({ text: item.str, direction: item.dir, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height, fontName: item.fontName, hasEOL: item.hasEOL })) }); }
  await task.destroy(); return pages;
}
const SUPER = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const letters = text => { const count = new Map(); for (const raw of text.normalize('NFC')) { const char = SUPER[raw] ?? raw; if (/[\p{L}\p{N}]/u.test(char)) count.set(char, (count.get(char) ?? 0) + 1); } return count; };

/** Cada caso monta o PDF e devolve os blocos exatos; `furniture` é o que deve sair (cabeçalho, número de página). */
const CASES = {
  async 'parágrafos com espaço entre eles'(s) { s.add(); let y = 760; const all = [1, 2, 3, 4].map(n => prose(n)); for (const text of all) y = s.flow(s.lines(text, 455), { y }) - 8; return { blocks: all }; },
  async 'parágrafos com recuo, justificados'(s) { s.add(); let y = 760; const all = [1, 2, 3, 4].map(n => prose(n)); for (const text of all) y = s.flow(s.lines(text, 455, 12, 20), { y, indent: 20, justify: true }); return { blocks: all }; },
  async 'parágrafos sem recuo nem espaço'(s) { s.add(); let y = 760; const all = [1, 2, 3, 4].map(n => prose(n, 50 + n)); for (const text of all) y = s.flow(s.lines(text, 455), { y, justify: true }); return { blocks: all }; },
  async 'diálogo com travessão'(s) { s.add(); let y = 760; const all = [prose(1), '— Você vem? — perguntou ela.', '— Vou — disse ele. — Às três.', '— Então até lá!', prose(2)]; for (const text of all) y = s.flow(s.lines(text, 455, 12, 18), { y, indent: 18 }); return { blocks: all }; },
  async 'parágrafo que continua na outra página'(s) { const one = prose(1, 120), lines = s.lines(one, 455, 12, 20), half = 5, two = prose(2); s.add(); s.flow(lines.slice(0, half), { y: 200, indent: 20, justify: true, last: false }); s.add(); const y = s.flow(lines.slice(half), { y: 760, justify: true }); s.flow(s.lines(two, 455, 12, 20), { y, indent: 20, justify: true }); return { blocks: [one, two] }; },
  async 'parágrafo novo no começo da outra página'(s) { const all = [prose(1), prose(2)]; s.add(); s.flow(s.lines(all[0], 455), { y: 200, justify: true }); s.add(); s.flow(s.lines(all[1], 455), { y: 760, justify: true }); return { blocks: all }; },
  async 'duas colunas'(s) { s.add(); const all = [1, 2, 3, 4, 5, 6].map(n => prose(n, 60)); for (const [column, x] of [[0, 50], [1, 310]]) { let y = 760; for (const text of all.slice(column * 3, column * 3 + 3)) y = s.flow(s.lines(text, 235), { x, y, width: 235, justify: true }) - 8; } return { blocks: all }; },
  async 'duas colunas com linhas em alturas diferentes'(s) { s.add(); const all = [1, 2, 3, 4].map(n => prose(n, 70)); for (const [column, x] of [[0, 50], [1, 310]]) { let y = 760 - column * 5; for (const text of all.slice(column * 2, column * 2 + 2)) y = s.flow(s.lines(text, 235, 12, 14), { x, y, width: 235, indent: 14, justify: true }); } return { blocks: all }; },
  async 'título largo, duas colunas e resumo largo'(s) { s.add(); s.put('Um título que ocupa a página inteira', 90, 780, 20); const intro = prose(9, 50), all = [1, 2, 3, 4].map(n => prose(n, 60)), end = prose(8, 50); let top = s.flow(s.lines(intro, 495), { x: 50, y: 740, width: 495, justify: true }) - 14, low = top; for (const [column, x] of [[0, 50], [1, 310]]) { let y = top; for (const text of all.slice(column * 2, column * 2 + 2)) y = s.flow(s.lines(text, 235), { x, y, width: 235, justify: true }) - 8; low = Math.min(low, y); } s.flow(s.lines(end, 495), { x: 50, y: low - 12, width: 495, justify: true }); return { blocks: ['Um título que ocupa a página inteira', intro, ...all, end] }; },
  async 'três colunas'(s) { s.add([842, 595]); const all = [1, 2, 3].map(n => prose(n, 72)); all.forEach((text, n) => s.flow(s.lines(text, 220, 11), { x: 50 + n * 255, y: 540, width: 220, size: 11, leading: 15, justify: true })); return { blocks: all }; },
  async 'última página com uma linha na segunda coluna'(s) { const all = [1, 2, 3, 4].map(n => prose(n, 56)), rest = prose(5, 30); s.add(); for (const [column, x] of [[0, 50], [1, 310]]) { let y = 760; for (const text of all.slice(column * 2, column * 2 + 2)) y = s.flow(s.lines(text, 235), { x, y, width: 235, justify: true }) - 8; } const lines = s.lines(rest, 235); s.add(); s.flow(lines.slice(0, -1), { x: 50, y: 760, width: 235, justify: true, last: false }); s.flow(lines.slice(-1), { x: 310, y: 760 }); return { blocks: [...all, rest] }; },
  async 'terceira coluna com duas linhas'(s) { s.add([842, 595]); const one = prose(1, 70), two = prose(2, 71), three = 'Trecho 3, com poucas palavras, que termina aqui na segunda linha.'; [one, two, three].forEach((text, n) => s.flow(s.lines(text, 220, 11), { x: 50 + n * 255, y: 540, width: 220, size: 11, leading: 15, justify: true })); return { blocks: [one, two, three] }; },
  async 'frase que passa de uma coluna para a outra'(s) { s.add(); const one = prose(1, 110), lines = s.lines(one, 235), half = Math.floor(lines.length / 2); s.flow(lines.slice(0, half), { x: 50, y: 400, width: 235, justify: true, last: false }); s.flow(lines.slice(half), { x: 310, y: 400, width: 235, justify: true }); return { blocks: [one] }; },
  // Tabelas (14/12/2026): `rows` é o que deve sair em cada tabela, na ordem; as letras de `blocks` continuam iguais.
  async 'tabela entre parágrafos'(s) { s.add(); let y = s.flow(s.lines(prose(1), 455), { y: 760 }) - 14; const rows = [['Cidade', 'Ano', 'Livros'], ['Curitiba', '1893', '120'], ['Recife', '1901', '87'], ['Belém', '1910', '64']]; for (const row of rows) { row.forEach((cell, n) => s.put(cell, 70 + n * 150, y)); y -= 18; } const after = prose(2); s.flow(s.lines(after, 455), { y: y - 12 }); return { blocks: [prose(1), rows.flat().join(' '), after], rows: [rows] }; },
  async 'tabela com números à direita, célula vazia e célula de duas linhas'(s) {
    s.add(); let y = s.flow(s.lines(prose(1), 455), { y: 760 }) - 20; const rows = [['Obra', 'Descrição', 'Páginas'], ['Cartas', 'Uma coleção de cartas', '1.204'], ['Mapas', '', '87'], ['Ventos', 'Poemas do mar', '9']], x = [70, 200, 430];
    rows.forEach((row, at) => { row.forEach((cell, n) => cell && s.put(cell, n === 2 ? x[n] - s.font.widthOfTextAtSize(cell, 12) : x[n], y)); if (at === 1) { y -= 14; s.put('antigas da família', x[1], y); } y -= 22; });
    rows[1][1] += ' antigas da família'; s.flow(s.lines(prose(2), 455), { y: y - 14 }); return { blocks: [prose(1), rows.flat().filter(Boolean).join(' '), prose(2)], rows: [rows] };
  },
  async 'sumário sem pontinhos não é tabela'(s) { s.add(); s.add(); s.add(); const all = [['Nota', 'VII'], ['A carta antiga', '1'], ['O rio da cidade', '2'], ['A janela', '48']]; all.forEach(([text, page], n) => { s.put(text, 70, 760 - n * 18); s.put(page, 420, 760 - n * 18); }); return { blocks: all.map(row => row.join(' ')), rows: [] }; },
  async 'título Sumário seguido de tabela'(s) { s.add(); s.put('Sumário', 70, 760, 18); const rows = [['Grau', 'Escola'], ['Infância', 'Colo da mãe'], ['Meninice', 'Língua materna']]; rows.forEach((row, n) => row.forEach((cell, c) => s.put(cell, 70 + c * 200, 720 - n * 18))); return { blocks: ['Sumário', rows.flat().join(' ')], rows: [rows] }; },
  async 'capítulos com o título afastado não são tabela'(s) { s.add(); const all = ['A carta', 'O rio', 'A janela']; all.forEach((text, n) => { s.put(`CAPÍTULO ${n + 1}`, 70, 760 - n * 40); s.put(text, 300, 760 - n * 40); }); return { blocks: all.map((text, n) => `CAPÍTULO ${n + 1} ${text}`), rows: [] }; },
  async 'linhas soltas com espaços largos não são tabela'(s) { s.add(); s.put('Data', 70, 760); s.put('Lugar', 300, 760); s.put('Curitiba', 70, 740); s.put('1893', 300, 740); s.flow(s.lines(prose(1), 455), { y: 700 }); return { blocks: ['Data Lugar', 'Curitiba 1893', prose(1)], rows: [] }; },
  async 'lista com número afastado não é tabela'(s) { s.add(); const all = ['Comprar pão', 'Escrever a carta', 'Fechar a janela', 'Guardar o mapa']; all.forEach((text, n) => { s.put(`${n + 1}.`, 70, 760 - n * 18); s.put(text, 110, 760 - n * 18); }); return { blocks: all.map((text, n) => `${n + 1}. ${text}`), rows: [] }; },
  async 'sumário com pontinhos não é tabela'(s) { s.add(); const all = ['A carta', 'O rio', 'A janela']; all.forEach((text, n) => { s.put(text, 70, 760 - n * 18); s.put('..............', 200, 760 - n * 18); s.put(String(n * 9 + 303), 420, 760 - n * 18); }); return { blocks: all.map((text, n) => `${text} .............. ${n * 9 + 303}`), rows: [] }; },
  // Letra capitular do texto: a maiúscula grande fica na base da linha de baixo; volta para o começo da primeira.
  async 'letra capitular em duas e três linhas'(s) {
    const drop = (text, y, lines, size) => { const letter = text[0], left = 70 + s.font.widthOfTextAtSize(letter, size) + 3, out = []; let rest = text.slice(1).trimStart(); for (let n = 0; rest; n++) { const x = n < lines ? left : 70, part = s.lines(rest, 525 - x)[0]; s.put(part, x, y - n * 16); rest = rest.slice(part.length).trimStart(); out.push(part); } s.put(letter, 70, y - (lines - 1) * 16, size); return y - out.length * 16; };
    const one = `Era uma vez. ${prose(1)} A casa velha guardava era uma vez outra era.`, two = `A casa ficava longe do rio. ${prose(2)}`, three = `O homem chegou. ${prose(3)}`;
    s.add(); let y = drop(one, 760, 2, 36) - 10; y = drop(two, y, 3, 58) - 10; drop(three, y, 2, 36); return { blocks: [one, two, three] };
  },
  async 'maiúscula grande sem linhas ao lado não muda'(s) { s.add(); s.put('A', 70, 740, 40); s.flow(s.lines(prose(1), 455), { y: 700 }); return { blocks: ['A', prose(1)] }; },
  async 'número de nota e nota no rodapé'(s) {
    const one = prose(1, 100), lines = s.lines(one, 455), half = 4, note = '1 Nota do editor sobre a carta antiga encontrada no quintal.'; s.add(); s.flow(lines.slice(0, half), { y: 180, justify: true, last: false });
    s.put(note, 70, 60, 9); s.add(); const y = s.flow(lines.slice(half), { y: 760, justify: true }); const two = 'Uma frase curta com nota'; s.put(two, 70, y - 10); const right = 70 + s.font.widthOfTextAtSize(two, 12); s.put('2', right + 0.5, y - 5, 7); s.put(', e depois ela continua até o fim.', right + 5, y - 10); s.put('2 Outra nota, agora da segunda página.', 70, 60, 9);
    return { blocks: [one, note, `${two}², e depois ela continua até o fim.`, '2 Outra nota, agora da segunda página.'] };
  },
  async 'cabeçalhos e números de página'(s) { const all = []; for (let n = 1; n <= 8; n++) { s.add(); s.put(n % 2 ? `O livro fictício ${n + 10}` : `${n + 10} Autora Fictícia`, 70, 805, 9); s.put(String(n + 10), 290, 30, 10); const text = prose(n); all.push(text); s.flow(s.lines(text, 455), { y: 750 }); } return { blocks: all, furniture: Array.from({ length: 8 }, (_, i) => `${(i + 1) % 2 ? 'O livro fictício' : 'Autora Fictícia'} ${i + 11} ${i + 11}`).join(' ') }; },
  async 'cabeçalho que muda a cada capítulo'(s) { const all = []; let furniture = ''; for (let n = 1; n <= 60; n++) { s.add(); const head = `Parte ${'abcdefghij'[Math.floor((n - 1) / 6)]} da viagem`; s.put(head, 70, 805, 9); furniture += head; all.push(prose(n, 30)); s.flow(s.lines(prose(n, 30), 455), { y: 750 }); } return { blocks: all, furniture }; },
  async 'número que faz parte do texto, no topo e no rodapé'(s) { s.add(); s.put('1893', 70, 800); let y = s.flow(s.lines(prose(1), 455), { y: 770 }); s.put('250', 70, 50); s.add(); s.flow(s.lines(prose(2), 455), { y: 770 }); void y; return { blocks: ['1893', prose(1), '250', prose(2)] }; },
  async 'título igual ao cabeçalho não se perde'(s) { const all = ['Memórias da chuva']; s.add(); s.put('Memórias da chuva', 70, 803, 22); for (let n = 1; n <= 6; n++) { if (n > 1) { s.add(); s.put('Memórias da chuva', 70, 805, 9); } all.push(prose(n)); s.flow(s.lines(prose(n), 455), { y: 730 }); } return { blocks: all, furniture: 'Memórias da chuva'.repeat(5) }; },
  async 'capítulo com título na mesma linha'(s) { s.add(); s.put('Capítulo 1 A chegada', 70, 770, 18); let y = s.flow(s.lines(prose(1), 455), { y: 735 }) - 30; s.put('Capítulo 2: O vento', 70, y, 18); s.flow(s.lines(prose(2), 455), { y: y - 30 }); return { blocks: ['Capítulo 1 A chegada', prose(1), 'Capítulo 2: O vento', prose(2)], chapters: ['Capítulo 1 A chegada', 'Capítulo 2: O vento'] }; },
  async 'títulos de capítulo com número no fim e em duas linhas'(s) { s.add(); s.put('CAPÍTULO XII / UM EPISÓDIO DE 1814', 70, 770); let y = s.flow(s.lines(prose(1), 455), { y: 745 }) - 20; const title = 'CAPÍTULO XIII / NINGUÉM SABIA QUEM TINHA ESCRITO AS CARTAS, O CADERNO VELHO, O MAPA DAS ILHAS', lines = s.lines(title, 455); y = s.flow(lines, { y }) - 10; y = s.flow(s.lines(prose(2), 455), { y }) - 20; s.put('CAPÍTULO XIV / 31', 70, y); s.flow(s.lines(prose(3), 455), { y: y - 25 }); const titles = ['CAPÍTULO XII / UM EPISÓDIO DE 1814', title, 'CAPÍTULO XIV / 31']; return { blocks: titles.flatMap((text, n) => [text, prose(n + 1)]), chapters: titles }; },
  async 'frase que fala de um capítulo'(s) { s.add(); s.put('CAPÍTULO 1', 70, 770, 12); const one = [...s.lines(prose(1, 40), 455).slice(0, 2), 'capítulo 1 desta história, como ninguém sabia, e também no', 'Capítulo 2 da outra história que o menino escreveu antes.']; s.flow(one, { y: 735 }); return { blocks: ['CAPÍTULO 1', one.join(' ')], chapters: ['CAPÍTULO 1'] }; },
  async 'parágrafo sozinho que fala de um capítulo'(s) { s.add(); s.put('CAPÍTULO 1', 70, 770, 12); let y = s.flow(s.lines(prose(1), 455), { y: 735 }) - 30; const alone = 'Capítulo 2 da outra história ninguém leu'; s.put(alone, 70, y); s.flow(s.lines(prose(2), 455), { y: y - 40 }); return { blocks: ['CAPÍTULO 1', prose(1), alone, prose(2)], chapters: ['CAPÍTULO 1'] }; },
  async 'sumário sem capítulos numerados'(s) { s.add(); s.put('SUMÁRIO', 70, 770); s.put('A chegada ........ 9', 70, 735); s.put('O vento ........ 31', 70, 715); s.put('A despedida ........ 58', 70, 695); s.flow(s.lines(prose(1), 455), { y: 640 }); return { blocks: ['SUMÁRIO', 'A chegada ........ 9', 'O vento ........ 31', 'A despedida ........ 58', prose(1)] }; },
  async 'hífen no fim da linha'(s) { s.add(); const text = ['O menino levou o guarda-chuva verde para a rua e voltou com outro guarda-', 'chuva, mas o vento levou os dois para longe daquela cidade de cartas anti-', 'gas que ninguém abria.']; s.flow(text, { y: 760 }); return { blocks: ['O menino levou o guarda-chuva verde para a rua e voltou com outro guarda-chuva, mas o vento levou os dois para longe daquela cidade de cartas antigas que ninguém abria.'], hyphens: true }; },
  async 'listas'(s) { s.add(); const all = ['O menino guardou três coisas:', '1. um caderno velho com as cartas de toda a família e mais alguns papéis que ninguém queria ler naquela casa;', '2. um mapa das ilhas;', '3. uma janela antiga.', prose(1)]; let y = 760; all.forEach((text, n) => { const item = n > 0 && n < 4, lines = s.lines(text, item ? 425 : 455); lines.forEach((line, k) => { s.put(line, item ? (k ? 100 : 86) : 70, y); y -= 16; }); }); return { blocks: all }; },
  async 'poema'(s) { s.add(); const all = ['O vento veio', 'Pela janela aberta', 'E levou as cartas', 'Da casa antiga']; all.forEach((line, n) => s.put(line, 70, 760 - n * 16)); s.flow(s.lines(prose(1), 455), { y: 660 }); return { blocks: [...all, prose(1)] }; },
  async 'PDF curto'(s) { s.add(); const text = 'Este bilhete tem só uma frase, e ela precisa aparecer inteira na Leitura Livre.'; s.flow(s.lines(text, 455), { y: 760 }); return { blocks: [text], readable: true }; },
};

/** PDFs sorteados (sementes fixas): colunas, letra, entrelinha, recuo ou espaço, justificado ou não, com ou sem cabeçalho. */
async function drawn(seed) {
  let value = (seed + 1000) * 48271 % 2147483647; const r = () => (value = value * 48271 % 2147483647) / 2147483647, pick = list => list[Math.floor(r() * list.length)];
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(pick([StandardFonts.TimesRoman, StandardFonts.Helvetica, StandardFonts.TimesRomanItalic])); let page;
  const put = (text, x, y, size) => page.drawText(text, { x, y, size, font }), cols = pick([1, 1, 1, 2, 2, 3]);
  const [w, h] = pick(cols === 3 ? [[842, 595]] : [[595, 842], [612, 792], [420, 595]].slice(0, cols === 2 ? 2 : 3)), size = cols > 1 ? pick([9, 10, 11]) : pick([10, 11, 12, 13]);
  const leading = size * pick([1.15, 1.25, 1.4, 1.6]), justify = r() < 0.6, style = pick(['recuo', 'espaço', 'ambos']), indent = style === 'espaço' ? 0 : pick([12, 18, 24]), space = style === 'recuo' ? 0 : leading * pick([0.5, 0.8, 1]);
  const margin = pick([40, 56, 72]), gutter = pick([16, 22, 30]), width = (w - 2 * margin - gutter * (cols - 1)) / cols, head = r() < 0.5, blocks = []; let col = cols, y = 0, pages = 0;
  for (let n = 0, count = 10 + Math.floor(r() * 14); n < count; n++) {
    const text = prose(seed * 50 + n, 8 + Math.floor(r() * 110)), out = []; blocks.push(text); let line = '';
    for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (font.widthOfTextAtSize(next, size) > width - (out.length ? 0 : indent)) { out.push(line); line = word; } else line = next; } out.push(line);
    out.forEach((text, k) => {
      if (y < 70) { col += 1; y = h - 80; }
      if (col >= cols) { page = pdf.addPage([w, h]); pages += 1; col = 0; y = h - 80; if (head) { put(`Livro sorteado ${pages + 4}`, margin, h - 30, 8); put(String(pages + 4), w / 2, 24, 8); } }
      const x = margin + col * (width + gutter) + (k ? 0 : indent);
      if (justify && k < out.length - 1) { const words = text.split(' '), free = width - (k ? 0 : indent) - words.reduce((sum, word) => sum + font.widthOfTextAtSize(word, size), 0), gap = free / Math.max(1, words.length - 1); let at = x; for (const word of words) { put(word, at, y, size); at += font.widthOfTextAtSize(word, size) + gap; } } else put(text, x, y, size);
      y -= leading;
    });
    y -= space;
  }
  return { pdf, blocks, label: `semente ${seed}: ${cols} col, ${style}, letra ${size}`, header: head ? Array.from({ length: pages }, (_, i) => `Livro sorteado ${i + 5}`) : [] };
}
/** Ordem, texto completo e cortes. Numa página só, o cabeçalho fica: não há como saber que é cabeçalho, e na dúvida nada é apagado. */
async function checkDrawn(seeds) {
  const clean = text => text.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, ''), failed = []; let cuts = 0, right = 0;
  for (const seed of seeds) {
    const { pdf, blocks, label, header } = await drawn(seed), pages = await extract(pdf), want = blocks.map(clean);
    const got = buildPdfReflowDocument(pages, pages.length).chapters.flatMap(chapter => chapter.blocks).map(block => clean(block.text ?? '')), text = got.join('');
    if (pages.length === 1 && header.length) { if (got.filter(block => block !== clean(header[0]) && block !== '5').join('') !== want.join('')) failed.push(label + ': texto ou ordem, com o cabeçalho e o número em blocos próprios'); continue; }
    if (text !== want.join('')) { failed.push(label + ': texto ou ordem'); continue; }
    const ends = list => { let at = 0; return new Set(list.map(block => (at += block.length))); }, expected = ends(want), mine = ends(got);
    if ([...mine].some(end => !expected.has(end))) failed.push(label + ': parágrafo cortado no meio');
    cuts += expected.size; right += [...expected].filter(end => mine.has(end)).length;
  }
  return { failed, cuts, right };
}

module.exports = { CASES, sheet, extract, prose, drawn, checkDrawn };
if (require.main === module) (async () => {
  const failed = [], only = process.argv[2];
  for (const [name, make] of Object.entries(CASES)) {
    if (only && !name.includes(only)) continue;
    const s = await sheet(), expected = await make(s), pages = await extract(s.pdf), result = buildPdfReflowDocument(pages, pages.length);
    const blocks = result.chapters.flatMap(chapter => chapter.blocks).filter(block => block.type !== 'image').map(block => block.text), problems = [];
    const source = letters(pages.flatMap(page => page.textItems.map(item => item.text)).join(' ')), out = letters(blocks.join(' ') + ' ' + result.toc.map(entry => `${entry.title} ${entry.pageNumber}`).join(' ')), skip = letters(expected.furniture ?? '');
    for (const [char, total] of source) { const lost = total - (skip.get(char) ?? 0) - (out.get(char) ?? 0); if (lost !== 0) { problems.push(`letras: "${char}" ${lost > 0 ? `sumiu ${lost}x` : `sobrou ${-lost}x`}`); break; } }
    const at = expected.blocks.findIndex((text, n) => text !== blocks[n]);
    if (at >= 0 || blocks.length !== expected.blocks.length) problems.push(`blocos ${blocks.length}/${expected.blocks.length}; no ${at + 1}º, veio ${JSON.stringify((blocks[at] ?? '(nada)').slice(0, 90))}, esperado ${JSON.stringify((expected.blocks[at] ?? '(nada)').slice(0, 90))}`);
    if (expected.chapters) { const titles = result.chapters.map(chapter => chapter.title); if (JSON.stringify(titles) !== JSON.stringify(expected.chapters)) problems.push('capítulos: ' + JSON.stringify(titles)); }
    if (expected.rows) { const tables = result.chapters.flatMap(chapter => chapter.blocks).filter(block => block.type === 'table').map(block => block.rows.map(row => row.map(cell => cell.text))); if (JSON.stringify(tables) !== JSON.stringify(expected.rows)) problems.push('tabelas: ' + JSON.stringify(tables)); }
    if (expected.readable && result.classification === 'image-based') problems.push('tratado como PDF sem texto');
    if (problems.length) failed.push(`${name}: ${problems.join(' | ')}`);
    if (process.argv.includes('--list')) console.log(problems.length ? 'FALHA' : 'ok   ', name, problems.length ? '| ' + problems.join(' | ') : '');
  }
  assert.deepEqual(failed, []);
  // Estas sementes não serviram para criar as regras. A separação pode faltar só onde o PDF não a mostra (linha cheia no fim da coluna ou da página).
  const random = await checkDrawn([...Array.from({ length: 60 }, (_, i) => 700001 + i), 300048, 300076, 300234]); assert.deepEqual(random.failed, []); assert.ok(random.right >= random.cuts * 0.99, `${random.right}/${random.cuts} parágrafos separados`);
  // Negrito e itálico: o estilo acompanha a letra certa depois de juntar linhas, tirar o hífen e arrumar espaços, e o texto não muda.
  const at = (text, x, y, more = {}) => ({ text, direction: 'ltr', x, y, width: text.length * 5, height: 12, fontName: 'f', hasEOL: false, ...more }), B = { bold: true }, T = { italic: true };
  const styled = items => buildPdfReflowDocument([{ pageNumber: 1, pageWidth: 595, pageHeight: 842, images: [], textItems: items }], 1), marks = block => (block.styles ?? []).map(({ start, end, bold, italic }) => [block.text.slice(start, end), bold ? 'b' : '', italic ? 'i' : ''].join('|'));
  // Tabela na página do leitor: títulos em negrito viram cabeçalho, o estilo fica na célula certa e as letras são as do bloco.
  {
    const grid = (rows, first = {}) => rows.flatMap((row, n) => row.map((text, c) => at(text, 70 + c * 150, 700 - n * 18, { width: text.length * 5, ...(n === 0 ? first : {}), ...(n === 2 && c === 1 ? { italic: true } : {}) })));
    const rows = [['Nome', 'Ano'], ['Ana <b>', '1901'], ['Rui & Cia', '1902'], ['Lia', '1903']], built = styled(grid(rows, B)), table = built.chapters[0].blocks[0];
    assert.equal(table.type, 'table'); assert.equal(table.header, true); assert.equal(styled(grid(rows)).chapters[0].blocks[0].header, undefined); assert.equal(styled(grid(rows).map(item => ({ ...item, ...B }))).chapters[0].blocks[0].header, undefined, 'tudo em negrito não é cabeçalho');
    const html = toStoredReflowChapters('livro', built)[0].html;
    assert.equal(html, '<body><article><table class="pdf-reflow-table"><tbody><tr><th scope="col"><span>Nome</span></th> <th scope="col"><span>Ano</span></th></tr> <tr><td><span>Ana &lt;b&gt;</span></td> <td><span>1901</span></td></tr> <tr><td><span>Rui &amp; Cia</span></td> <td><span><em>1902</em></span></td></tr> <tr><td><span>Lia</span></td> <td><span>1903</span></td></tr></tbody></table></article></body>');
    assert.equal(html.replace(/<[^>]+>/g, '').replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&'), table.text, 'a âncora conta as mesmas letras');
    assert.equal(built.characterCount, table.text.length);
  }
  // Capitular: uma palavra ou duas, pelo que o livro escreve em outro lugar e, sem isso, pelo que pode começar uma palavra.
  {
    const open = (letter, rest, other = '') => styled([at(letter, 70, 684, { height: 36, width: 20 }), at(`${rest} linha um que segue`, 93, 700), at('linha dois que segue ainda', 93, 684), at('linha três na margem.', 70, 668), ...(other ? [at(other, 70, 620)] : [])]).chapters[0].blocks[0].text.split(' linha')[0];
    for (const [letter, rest, whole, other] of [['E', 'ra', 'Era', 'Assim era tudo.'], ['O', 'boticário', 'O boticário'], ['E', 'ncontrei', 'Encontrei'], ['A', 'gora', 'Agora', 'Vou agora mesmo.'], ['A', 'gata', 'A gata', 'Vi gata e rato.'], ['A', 'psicologia', 'A psicologia', 'Uma psicologia nova.'], ['N', 'ada', 'Nada', 'Cada ada vale.'], ['O', 's', 'Os'], ['É', 'verdade', 'É verdade'], ['“A', 'casa', '“A casa'], ['E', 'o', 'E o'], ['A', 'pagaram-se', 'Apagaram-se', 'Elas pagaram a conta.'], ['E', 'sentou-se', 'E sentou-se']])
      assert.equal(open(letter, rest, other), whole);
    // Uma linha só ao lado não é capitular: a letra continua onde estava.
    assert.doesNotMatch(styled([at('A', 70, 684, { height: 36, width: 20 }), at('começo da lista', 93, 700), at('outra linha bem abaixo.', 70, 620)]).chapters[0].blocks.map(block => block.text).join('\n'), /^A ?começo/);
    // O recuo da primeira linha mostra o espaço, mesmo contra o dicionário.
    assert.match(styled([at('A', 70, 684, { height: 36, width: 20 }), at('gora foi.', 97, 700), at('linha dois que segue', 93, 684), at('e agora na margem.', 70, 668)]).chapters[0].blocks[0].text, /^A gora foi\. linha dois que segue e agora na margem\.$/);
  }
  const filler = [0, 1, 2].map(n => at('outra linha comum de um livro que enche a largura toda da página em que está', 70, 500 - n * 16));
  let doc = styled([at('O menino leu ', 70, 600), at('Dom', 135, 600, T), at(' ', 150, 600), at('Casmurro', 155, 600, T), at(' e achou a palavra muito impor', 195, 600), at('-', 345, 600), at('tante', 70, 584, B), at(' naquela tarde, ', 95, 584), at('com', 175, 584, { ...B, ...T }), at(' todos.', 190, 584), ...filler]);
  let [first] = doc.chapters[0].blocks; assert.equal(first.text, 'O menino leu Dom Casmurro e achou a palavra muito importante naquela tarde, com todos.'); assert.deepEqual(marks(first), ['Dom Casmurro||i', 'tante|b|', 'com|b|i']);
  doc = styled([at('A carta era <velha> & ', 70, 600), at('antiga, anti\u00ad', 180, 600, T), at('quíssima', 70, 584, T), at(' mesmo.', 110, 584), ...filler]); [first] = doc.chapters[0].blocks;
  assert.deepEqual(marks(first), [first.text.slice(22, first.text.indexOf(' mesmo')) + '||i'], 'o estilo continua na linha de baixo');
  const html = toStoredReflowChapters('livro', doc)[0].html; assert.ok(html.includes('A carta era &lt;velha&gt; &amp; <em>antiga, anti'), html.slice(0, 200)); assert.equal(html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim(), doc.chapters[0].blocks.map(block => block.text).join('\n'), 'as mesmas letras, na mesma ordem');
  doc = styled([at('outra palavra de um livro que enche quase toda a largura da página ', 70, 600), at('muito­', 405, 600, { ...T, width: 45 }), at('Dom', 70, 584, B), at(' Pedro leu.', 88, 584), ...filler]); assert.deepEqual(marks(doc.chapters[0].blocks[0]), ['muito||i', 'Dom|b|'], 'hífen invisível antes de maiúscula');
  doc = styled([at('A C A S A', 70, 700, { ...B, height: 20 }), at('Um título com ', 70, 650, { ...B, height: 20, width: 100 }), at('itálico', 172, 650, { ...B, ...T, height: 20, width: 50 }), ...filler]); const headings = doc.chapters[0].blocks.filter(block => block.type === 'heading');
  assert.deepEqual(headings.map(marks), [[], ['itálico||i']], 'no título, só o itálico');
  doc = styled([at('CAPÍTULO I / NINGUÉM SABIA QUEM TINHA ESCRITO AQUELAS CARTAS DE ', 70, 700, { width: 440 }), at('DOM', 70, 684, T), at(' PEDRO', 85, 684), ...filler]); assert.deepEqual(doc.chapters[0].blocks[0].styles.map(({ start, end }) => doc.chapters[0].blocks[0].text.slice(start, end)), ['DOM'], 'título em duas linhas: ' + doc.chapters[0].title);
  doc = styled([at('Texto com nota', 70, 600), at('1', 140.5, 605, { ...B, height: 7, width: 3 }), at(' e continuação.', 144, 600), ...filler]); assert.deepEqual(marks(doc.chapters[0].blocks[0]), ['¹|b|'], 'número de nota');
  assert.equal(styled(filler).chapters[0].blocks.some(block => 'styles' in block), false, 'sem estilo, o registro não muda');
  for (const styles of [[{ start: -1, end: 4, bold: true }], [{ start: 3, end: 900, bold: true }], [{ start: 4, end: 2, italic: true }], [{ start: 0.5, end: 2, bold: true }]]) assert.equal(toStoredReflowChapters('x', { chapters: [{ title: 't', blocks: [{ type: 'paragraph', text: 'Texto inteiro', styles, pageNumber: 1 }] }], toc: [] })[0].html, '<body><article><p>Texto inteiro</p></article></body>', 'estilo danificado nunca apaga texto');
  assert.ok(toStoredReflowChapters('x', { chapters: [{ title: 't', blocks: [{ type: 'paragraph', text: 'abcdef', styles: [{ start: 0, end: 4, bold: true }, { start: 2, end: 6, italic: true }, { start: 4, end: 6, bold: true, italic: true }], pageNumber: 1 }] }], toc: [] })[0].html.includes('<p><strong>abcd</strong><strong><em>ef</em></strong></p>'), 'trechos que se cruzam não repetem letra');

  // Livro de verdade, em domínio público, que vem com o app: nenhuma letra some, e todo capítulo continua com o título completo.
  const book = await extractBytes(fs.readFileSync('assets/Livros/memórias postumas.pdf')), result = buildPdfReflowDocument(book, book.length), titles = result.chapters.map(chapter => chapter.title);
  const source = letters(book.flatMap(page => page.textItems.map(item => item.text)).join(' ')), kept = letters(result.chapters.flatMap(chapter => chapter.blocks.map(block => block.text ?? '')).join(' '));
  assert.deepEqual([...source].filter(([char, total]) => kept.get(char) !== total), [], 'nenhuma letra do livro some nem se repete'); assert.equal([...source.values()].reduce((a, b) => a + b, 0), 275673);
  assert.equal(titles.length, 160); for (const title of ["CAPÍTULO VI / CHIMÈNE, QUI L'EÛT DIT? RODRIGUE, QUI L'EÛT CRU?", 'CAPÍTULO XII / UM EPISÓDIO DE 1814', 'CAPÍTULO CX / 31']) assert.ok(titles.includes(title), title);
  assert.ok(titles.every(title => !/^\p{Ll}/u.test(title)), 'frase do texto não vira capítulo');
  console.log(`PASS Leitura Livre precision: ${Object.keys(CASES).length} PDFs built here, read by pdf.js and converted block by block to the exact expected text, with no letter lost (columns, paragraphs, notes, headers, chapters, hyphens, lists, tables, verses and short files); 63 random PDFs complete and in order, no paragraph cut in the middle, ${random.right}/${random.cuts} paragraph ends found; one real public-domain book with all 275,673 letters and 160 chapters.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
