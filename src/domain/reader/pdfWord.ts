/**
 * Palavra sob o dedo no PDF Original (30/11/2026). A página é uma imagem, sem seleção; o pdf.js informa o texto e a posição de cada
 * pedaço, e isso basta para achar a palavra sem mudar o desenho. Só leitura: não cria âncora nem grifo.
 */
export interface PdfWordRequest { id: number; x: number; y: number }
/** `context`: vizinhança usada só para adivinhar o idioma. `empty`: a página não tem texto (digitalizada). */
export interface PdfWordFound { word: string | null; context: string; empty: boolean }

export function pdfWordMessage(found: PdfWordFound | null): string {
  if (!found) return "Não foi possível ler o texto desta página. Tente de novo.";
  return found.empty ? "Esta página é uma imagem, sem texto para selecionar. Experimente a Leitura Livre." : "Pressione sobre uma palavra do texto.";
}

/**
 * `watchPdfPress(target, onPress)`: pressionar e segurar em "Virar páginas" nas faixas que as zonas de toque do app não cobrem (acima de
 * 20% e abaixo de 80% da altura); devolve a função que desliga. A rolagem contínua tem o seu próprio em `pdfScroll.ts`.
 *
 * Fonte JavaScript literal (o `toString()` do Hermes não é fonte): roda na WebView do Android e no site.
 * `pdfWordAt(page, rotation, fx, fy)`: fx e fy são frações (0 a 1) da largura e da altura da página inteira já girada.
 */
export const PDF_WORD_SOURCE = `
function watchPdfPress(target, onPress) {
  var start = null, timer = 0;
  function stop() { clearTimeout(timer); start = null; }
  function down(e) {
    stop(); if (e.button > 0) return;
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(function () { if (!start) return; var box = target.getBoundingClientRect(), x = start.x - box.left, y = start.y - box.top; start = null; onPress(x, y); }, 500);
  }
  function move(e) { if (start && Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) >= 10) stop(); }
  var events = { pointerdown: down, pointermove: move, pointerup: stop, pointercancel: stop, pointerleave: stop };
  for (var name in events) target.addEventListener(name, events[name]);
  return function () { stop(); for (var key in events) target.removeEventListener(key, events[key]); };
}
function pdfWordAt(page, rotation, fx, fy) {
  var viewport = page.getViewport({ scale: 1, rotation: (page.rotate + (rotation || 0)) % 360 });
  var point = viewport.convertToPdfPoint(fx * viewport.width, fy * viewport.height);
  return page.getTextContent().then(function (content) {
    var text = '', hit = -1, best = Infinity, pen = document.createElement('canvas').getContext('2d');
    function isWord(ch) { return !!ch && /[\\p{L}\\p{N}'’-]/u.test(ch); }
    // As letras têm larguras diferentes: mede com uma fonte parecida e usa a proporção, como a camada de texto do pdf.js.
    function charAt(str, ratio, style) {
      pen.font = '100px ' + ((style && style.fontFamily) || 'sans-serif');
      var total = pen.measureText(str).width || 1;
      for (var i = 0; i < str.length; i++) if (pen.measureText(str.slice(0, i + 1)).width / total >= ratio) return i;
      return str.length - 1;
    }
    content.items.forEach(function (item) {
      if (typeof item.str !== 'string') return;
      var t = item.transform, size = Math.sqrt(t[0] * t[0] + t[1] * t[1]);
      if (item.str.trim() && item.width > 0 && size > 0) {
        var ux = t[0] / size, uy = t[1] / size, dx = point[0] - t[4], dy = point[1] - t[5];
        var height = item.height || Math.sqrt(t[2] * t[2] + t[3] * t[3]) || size;
        var along = dx * ux + dy * uy, across = (dy * ux - dx * uy) * (t[0] * t[3] - t[1] * t[2] < 0 ? -1 : 1);
        var distance = Math.abs(across - height * 0.35);
        if (along >= 0 && along <= item.width && across >= -height * 0.35 && across <= height * 1.1 && distance < best) {
          best = distance; hit = text.length + charAt(item.str, along / item.width, content.styles && content.styles[item.fontName]);
        }
      }
      text += item.str + (item.hasEOL ? '\\n' : '');
    });
    var none = { word: null, context: '', empty: !text.trim() };
    if (hit < 0) return none;
    if (!isWord(text[hit]) && isWord(text[hit - 1])) hit--;
    if (!isWord(text[hit])) return none;
    var start = hit, end = hit + 1;
    while (isWord(text[start - 1])) start--;
    while (isWord(text[end])) end++;
    var word = text.slice(start, end), a, b;
    // Palavra partida com hífen no fim da linha.
    if (/[\\p{L}]-$/u.test(word) && text[end] === '\\n' && isWord(text[end + 1])) { a = b = end + 1; while (isWord(text[b])) b++; word = word.slice(0, -1) + text.slice(a, b); end = b; }
    else if (text[start - 1] === '\\n' && text[start - 2] === '-' && isWord(text[start - 3])) { a = b = start - 2; while (isWord(text[a - 1])) a--; word = text.slice(a, b) + word; start = a; }
    word = word.replace(/^['’-]+|['’-]+$/g, '');
    if (!word) return none;
    return { word: word, context: text.slice(Math.max(0, start - 64), end + 64), empty: false };
  });
}
`;
