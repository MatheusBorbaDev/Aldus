// REFLOW 03 (01/12/2026): a Leitura Livre junta títulos com letras espaçadas ("C A P Í T U L O"), mas não as palavras de uma letra de uma
// frase ("a e e a", "livro o irmãos"). Regra direta e caminho completo: PDF de verdade → pdf.js → construtor do app. Não comprova celular, OCR nem todo PDF.
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url');
const { loader } = require('./library-test-utils.cjs'), { makePdf, paragraph } = require('./reader-pc-harness.cjs');
const builder = loader()('src/data/local/PdfReflowDocumentBuilder.ts');
const squeeze = value => value.replace(/\s+/g, ' ').trim();
const text = doc => squeeze(doc.chapters.flatMap(chapter => chapter.blocks).map(block => block.text ?? '').join(' '));

/** Uma linha pelo construtor, entre duas linhas normais. */
function line(value) {
  const textItems = ['Esta é a primeira linha de uma página comum do livro.', value, 'Esta é a última linha da mesma página comum do livro.']
    .map((item, index) => ({ text: item, x: 60, y: 700 - index * 60, width: 420, height: 12 }));
  const out = text(builder.buildPdfReflowDocument([{ pageNumber: 1, pageWidth: 595, pageHeight: 842, textItems, images: [] }], 1));
  return out.slice(out.indexOf('do livro.') + 10, out.lastIndexOf('Esta é a última')).trim();
}

async function extract(bytes) {
  const pdfjs = await import(pathToFileURL(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false }).promise, pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), view = page.getViewport({ scale: 1 }), content = await page.getTextContent();
    // Os mesmos campos de PdfReflowProcessor (site e Android).
    pages.push({ pageNumber: n, pageWidth: view.width, pageHeight: view.height, images: [], textItems: content.items.filter(item => typeof item.str === 'string')
      .map(item => ({ text: item.str, direction: item.dir, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height, fontName: item.fontName, hasEOL: item.hasEOL })) });
  }
  const raw = squeeze(pages.flatMap(page => page.textItems).map(item => item.text).join(' '));
  return { raw, out: text(builder.buildPdfReflowDocument(pages, pages.length)), doc: builder.buildPdfReflowDocument(pages, pages.length) };
}
async function pdfWith(lines) {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman), page = pdf.addPage([595, 842]);
  lines.forEach((value, index) => page.drawText(value, { x: 60, y: 760 - index * 20, size: 12, font })); return Buffer.from(await pdf.save());
}

(async () => {
  // Frases: nada muda, nem na sequência nem no resto da linha.
  for (const phrase of ['ouvir dormia a e e a lugar livro o irmãos', 'não sei se é a o e a resposta', 'entre a e o João havia', 'disse: e a o Pedro respondeu', 'foi e à é ó a certa hora', 'a casa e o rio', 'a e e a',
    'serviço diverso prestam o d e o t? Tem quasi o mesmo som. O mesmo digo']) assert.equal(line(phrase), phrase);
  // Menos de 4 letras seguidas (ou de 3 antes de um nome) não é palavra espaçada.
  for (const short of ['os grupos A B C jogaram hoje', 'J K Rowling escreveu a série', 'plano B C', 'x y z']) assert.equal(line(short), short);
  // Palavras espaçadas continuam juntas, e só elas.
  for (const [spaced, joined] of [['P R Ó L O G O', 'PRÓLOGO'], ['l i v r o', 'livro'], ['D O M Casmurro', 'DOMCasmurro'], ['D o m C a s m u r r o', 'Dom Casmurro'], ['PRE F Á C I O de hoje', 'PREFÁCIO de hoje'],
    ['P R E F Á C I O a edição', 'PREFÁCIO a edição'], ['P R Ó L O G O e a casa tinha a chave', 'PRÓLOGO e a casa tinha a chave'], ['o título P R Ó L O G O aparece no meio desta frase bem comprida e com a chave', 'o título PRÓLOGO aparece no meio desta frase bem comprida e com a chave']])
    assert.equal(line(spaced), joined);
  // Limites conhecidos, para uma mudança não passar despercebida: lista de letras e duas palavras espaçadas.
  assert.equal(line('as vitaminas A B C D e a dose'), 'as vitaminas ABCD e a dose'); assert.equal(line('M E M Ó R I A S P Ó S T U M A S'), 'MEMÓRIASPÓSTUMAS');

  // PDF de verdade: os espaços saem do pdf.js e chegam à Leitura Livre.
  const fictional = await extract(await makePdf());
  assert.ok(fictional.raw.includes('dormia a e e a lugar'), 'o pdf.js entrega os espaços');
  for (let n = 1; n <= 96; n++) assert.ok(fictional.out.includes(paragraph(n, 85)), `parágrafo ${n} igual ao do PDF`);
  const casmurro = 'Que serviço diverso prestam o d e o t? Tem quasi o mesmo som. O mesmo digo do b e do p.';
  assert.equal((await extract(await pdfWith([casmurro]))).out, casmurro);
  const heading = await extract(await pdfWith(['C A P Í T U L O I', 'A casa tinha uma porta larga e a chave ficava perto da janela do quarto.', 'CAP Í T U L O II', 'O rio passava perto da casa e a ponte era de madeira muito antiga.']));
  const titles = heading.doc.chapters.map(chapter => chapter.title); assert.ok(titles.includes('CAPÍTULO I') && titles.includes('CAPÍTULO II'), titles.join(' | '));
  assert.ok(heading.out.includes('A casa tinha uma porta larga e a chave'));

  // Os textos já preparados continuam valendo (decisão do dono): mesma versão. Textos enormes não travam.
  assert.match(fs.readFileSync('src/domain/types/pdfReader.ts', 'utf8'), /PDF_REFLOW_PROCESSOR_VERSION = 12;/);
  const start = Date.now(); line('a casa '.repeat(20000).trim()); line('a b '.repeat(20000).trim()); assert.ok(Date.now() - start < 5000, 'tempo linear');
  console.log('PASS reflow words: one-letter words stay apart in phrases (also elsewhere on the line), letter-spaced titles are still joined, whole path with real PDFs (96 paragraphs, Dom Casmurro, chapter titles); prepared texts kept.');
})().catch(error => { console.error(error); process.exitCode = 1; });
