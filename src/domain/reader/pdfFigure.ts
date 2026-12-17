/**
 * Figura de uma página do PDF Original (15/12/2026, Estudo 2.0 ideia L3). O leitor pede, com um número, a imagem de uma página
 * (ou de um recorte dela) e o visualizador responde com o mesmo número, como no pedido de palavra (`pdfWord.ts`). A página é
 * desenhada num canvas à parte: o que está na tela, a posição e o zoom não mudam. Nada sai do aparelho.
 */

/** Recorte em frações da página mostrada (0 a 1), com `y` contado do topo. */
export interface PdfFigureRegion { x: number; y: number; width: number; height: number }

export interface PdfFigureRequest {
  id: number;
  /** Página como o leitor conta (no modo de duas páginas por folha, a metade mostrada). */
  page: number;
  /** `null` = a página inteira. */
  region: PdfFigureRegion | null;
  /** Maior lado da imagem, em pixels. */
  maxSide: number;
  /** Tamanho máximo do data URL; acima disso a qualidade do JPEG baixa até caber, ou a resposta é `null`. */
  maxChars: number;
}

export interface PdfFigureImage { dataUrl: string; width: number; height: number }

/** Página inteira, para escolher o recorte: não é guardada. */
export const PDF_FIGURE_PREVIEW = Object.freeze({ maxSide: 1400, maxChars: 3_000_000 });
/** Recorte que vai no cartão: menor, porque fica no estudo deste aparelho. Igual ao limite de `FLASHCARD_LIMITS.figureImage`. */
export const PDF_FIGURE_CARD = Object.freeze({ maxSide: 1280, maxChars: 900_000 });

/** Resposta do visualizador conferida; qualquer outra coisa vira `null` (não deu para desenhar). */
export function readPdfFigureImage(value: unknown, maxChars: number = PDF_FIGURE_PREVIEW.maxChars): PdfFigureImage | null {
  if (!value || typeof value !== "object") return null;
  const { dataUrl, width, height } = value as Record<string, unknown>;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/jpeg;base64,") || dataUrl.length > maxChars) return null;
  const size = (side: unknown): side is number => Number.isInteger(side) && (side as number) >= 1 && (side as number) <= 8192;
  return size(width) && size(height) ? { dataUrl, width, height } : null;
}

/**
 * Fonte literal, usada pelo site (`new Function`) e pela WebView do Android (o `Function.toString` do Hermes não serve).
 * `half`: "left"/"right" no modo de duas páginas por folha; `null` nos outros.
 */
export const PDF_FIGURE_SOURCE = `
function renderPdfFigure(page, rotation, half, region, maxSide, maxChars) {
  var turn = ((page.rotate || 0) + (rotation || 0)) % 360;
  var base = page.getViewport({ scale: 1, rotation: turn });
  var pageWidth = base.width / (half ? 2 : 1), pageHeight = base.height;
  var r = region || { x: 0, y: 0, width: 1, height: 1 };
  var wanted = Math.max(r.width * pageWidth, r.height * pageHeight);
  if (!(wanted > 0) || !(maxSide > 0)) return Promise.resolve(null);
  var scale = Math.min(maxSide / wanted, 6);
  var width = Math.max(1, Math.round(r.width * pageWidth * scale)), height = Math.max(1, Math.round(r.height * pageHeight * scale));
  var canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  var context = canvas.getContext("2d", { alpha: false });
  if (!context) return Promise.resolve(null);
  var left = ((half === "right" ? pageWidth : 0) + r.x * pageWidth) * scale, top = r.y * pageHeight * scale;
  var task = page.render({ canvas: canvas, canvasContext: context, viewport: page.getViewport({ scale: scale, rotation: turn }), transform: [1, 0, 0, 1, -left, -top] });
  return task.promise.then(function () {
    var quality = 0.85, url = canvas.toDataURL("image/jpeg", quality);
    while (url.length > maxChars && quality > 0.5) { quality = Math.round((quality - 0.1) * 100) / 100; url = canvas.toDataURL("image/jpeg", quality); }
    canvas.width = 0; canvas.height = 0;
    return url.indexOf("data:image/jpeg;base64,") === 0 && url.length <= maxChars ? { dataUrl: url, width: width, height: height } : null;
  });
}
`;
