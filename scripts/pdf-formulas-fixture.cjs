// Um PDF fictício com fórmulas em linha própria, no meio de frases, e contas simples. Usado no teste das regras e no do site exportado.
const { PDFDocument, StandardFonts } = require('pdf-lib');

const SENTENCES = {
  first: 'As raízes da equação aparecem em quase todo livro de matemática, e a fórmula mais conhecida para encontrar as duas é a seguinte, que vale sempre que o primeiro coeficiente é diferente de zero, como',
  second: 'em que as letras são os coeficientes, e o que está dentro da raiz se chama discriminante. A soma dos primeiros números naturais é esta:',
  third: 'Uma conta simples, numa linha só, continua como texto, porque nada se perde quando ela é lida:',
  fourth: 'Com índices, o recorte volta a ser necessário, já que a posição de cada letra faz parte da conta:',
  fifth: 'No fim, o texto segue normalmente até a última linha da página, com as mesmas palavras e na mesma ordem de sempre.',
};

async function formulasPdf() {
  const pdf = await PDFDocument.create(), page = pdf.addPage([595, 842]), roman = await pdf.embedFont(StandardFonts.TimesRoman), italic = await pdf.embedFont(StandardFonts.TimesRomanItalic), symbol = await pdf.embedFont(StandardFonts.Symbol);
  const put = (text, x, y, size = 12, font = italic) => { page.drawText(text, { x, y, size, font }); return x + font.widthOfTextAtSize(text, size); };
  const bar = (x, y, width) => page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.6 });
  const flow = (text, y) => { let line = ''; for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (roman.widthOfTextAtSize(next, 12) > 455) { put(line, 70, y, 12, roman); y -= 16; line = word; } else line = next; } put(line, 70, y, 12, roman); return y - 16; };
  let y = flow(SENTENCES.first, 760) - 22;
  // x = (−b ± √(b² − 4ac)) / 2a, com o número da fórmula na margem.
  let x = put('x ', 240, y); x = put('=', x, y, 12, symbol) + 5; const start = x; bar(start, y + 3, 92);
  x = put('−', start + 3, y + 8, 12, symbol); x = put('b ', x, y + 8); x = put('±', x, y + 8, 12, symbol) + 3; x = put('√', x, y + 8, 12, symbol); const root = x; x = put('b', x, y + 8); x = put('2', x, y + 13, 8, roman) + 2; x = put('−', x, y + 8, 12, symbol) + 2; x = put('4ac', x, y + 8); bar(root, y + 18, x - root);
  put('2a', start + 38, y - 9); put('(3.1)', 497, y, 12, roman);
  y = flow(SENTENCES.second, y - 38) - 22;
  // ∑ de i = 1 até n.
  put('n', 262, y + 14, 8); put('∑', 258, y, 14, symbol); put('i = 1', 258, y - 12, 8); x = put('i ', 274, y); x = put('=', x, y, 12, symbol) + 5; bar(x, y + 3, 44); put('n(n + 1)', x + 1, y + 8); put('2', x + 18, y - 9, 12, roman);
  y = flow(SENTENCES.third, y - 38) - 10;
  put('a + b = c', 270, y); y = flow(SENTENCES.fourth, y - 26) - 10;
  x = put('y', 262, y); x = put('n', x, y - 3, 8) + 3; x = put('=', x, y, 12, symbol) + 3; x = put('x', x, y); put('k', x, y - 3, 8);
  flow(SENTENCES.fifth, y - 26);
  return Buffer.from(await pdf.save());
}
module.exports = { formulasPdf, SENTENCES };
