/**
 * Imagens da Leitura Livre de PDF, só no site (PDF WEB 03, 01/12/2026). O pdf.js 6 entrega quase toda imagem em `bitmap`, com `data` nulo.
 * O Android tem o próprio código (pdf.js 3.11.174 no WebView) e não usa este arquivo.
 */
import type { PdfReflowImage, PdfReflowPageData } from "@/src/domain/types/pdfReader";

type Bounds = Omit<PdfReflowImage, "src">;
type TextPoint = Pick<PdfReflowPageData["textItems"][number], "text" | "x" | "y">;
interface ObjectStore { get(id: string, callback: (value: unknown) => void): unknown }

/** Total de imagens guardadas por livro (letras do data URI). Depois disso, o livro continua só com o texto. */
export const REFLOW_IMAGE_BUDGET = 40_000_000;
/** Só proteção: o pdf.js sempre responde, até quando a imagem falha. */
const IMAGE_TIMEOUT = 10_000;

export interface PdfImageObject {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8ClampedArray | Uint8Array | string | null;
  bitmap?: CanvasImageSource | null;
  src?: CanvasImageSource;
}

/** A imagem repetida em várias páginas fica na lista comum, com "g_" no nome (a mesma regra do pdf.js). Na lista da página, ela nunca chega. */
export function getPdfImageObject(page: { objs: ObjectStore; commonObjs: ObjectStore }, id: string): Promise<unknown> {
  return new Promise(resolve => {
    const timeout = setTimeout(() => resolve(undefined), IMAGE_TIMEOUT);
    const finish = (value: unknown) => { clearTimeout(timeout); resolve(value ?? undefined); };
    try {
      (id.startsWith("g_") ? page.commonObjs : page.objs).get(id, finish);
    } catch {
      finish(undefined);
    }
  });
}

/** JPEG com fundo branco. Uma imagem com problema é ignorada e nunca impede a leitura do texto. O `bitmap` é do pdf.js: aqui ele nunca é fechado. */
export function pdfImageToDataUri(image: PdfImageObject, kinds: { GRAYSCALE_1BPP: number; RGB_24BPP: number; RGBA_32BPP: number }): string | undefined {
  const { width, height, data, kind } = image;
  // Máscara: `data` é só o nome dela, e a cor fica em outro comando.
  if (!width || !height || typeof data === "string") return undefined;
  const targetScale = Math.min(1, 1400 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  const sourceCanvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * targetScale));
  canvas.height = Math.max(1, Math.round(height * targetScale));
  try {
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    let picture = image.bitmap ?? image.src;
    if (!picture && data) {
      const rgba = context.createImageData(width, height);
      if (kind === kinds.RGBA_32BPP || data.length >= width * height * 4) {
        rgba.data.set(data.subarray(0, width * height * 4));
      } else if (kind === kinds.RGB_24BPP || data.length >= width * height * 3) {
        for (let source = 0, target = 0; source < width * height * 3; source += 3, target += 4) {
          rgba.data[target] = data[source];
          rgba.data[target + 1] = data[source + 1];
          rgba.data[target + 2] = data[source + 2];
          rgba.data[target + 3] = 255;
        }
      } else if (kind === kinds.GRAYSCALE_1BPP) {
        for (let pixel = 0; pixel < width * height; pixel += 1) {
          const value = data[pixel >> 3] & (1 << (7 - (pixel & 7))) ? 0 : 255;
          const target = pixel * 4;
          rgba.data[target] = value;
          rgba.data[target + 1] = value;
          rgba.data[target + 2] = value;
          rgba.data[target + 3] = 255;
        }
      } else {
        return undefined;
      }
      sourceCanvas.width = width;
      sourceCanvas.height = height;
      sourceCanvas.getContext("2d")?.putImageData(rgba, 0, 0);
      picture = sourceCanvas;
    }
    if (!picture) return undefined;
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const uri = canvas.toDataURL("image/jpeg", 0.82);
    return uri.startsWith("data:image/jpeg;base64,") ? uri : undefined;
  } catch {
    return undefined;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    sourceCanvas.width = 0;
    sourceCanvas.height = 0;
  }
}

/**
 * Área da imagem na página, cortada pela caixa dela (`page.view`). Nas páginas giradas, a largura e a altura da tela vêm trocadas: cortar por
 * elas sumia com a imagem. O `y` é contado do topo, como o montador faz com as linhas de texto.
 */
export function pdfImageBounds(transform: number[], view: number[], pageHeight: number): Bounds {
  const [a, b, c, d, e, f] = transform;
  const [left, bottom, right, top] = view;
  const points = [[e, f], [a + e, b + f], [c + e, d + f], [a + c + e, b + d + f]];
  const xs = points.map(([x]) => Math.max(left, Math.min(right, x)));
  const ys = points.map(([, y]) => Math.max(bottom, Math.min(top, y)));
  const x = Math.min(...xs), highest = Math.max(...ys);
  return { x, y: pageHeight - highest, width: Math.max(...xs) - x, height: highest - Math.min(...ys) };
}

/**
 * Imagens que ficam atrás do texto da página, como a foto de uma página digitalizada que já tem texto: mostrá-las repetiria o conteúdo.
 * Uma ilustração, com a legenda fora dela, continua. Devolve as que devem aparecer.
 */
export function withoutTextBackgrounds<T extends { bounds: Bounds }>(images: T[], text: TextPoint[], pageWidth: number, pageHeight: number): T[] {
  const area = pageWidth * pageHeight;
  if (area <= 0 || images.length === 0) return images;
  const covered = images.reduce((sum, { bounds }) => sum + bounds.width * bounds.height, 0) / area;
  if (covered < 0.5) return images;
  let total = 0, inside = 0;
  const behind = new Set<T>();
  for (const item of text) {
    const length = item.text.trim().length, top = pageHeight - item.y;
    if (length === 0) continue;
    const under = images.filter(({ bounds: b }) => item.x >= b.x - 1 && item.x <= b.x + b.width && top >= b.y && top <= b.y + b.height + 1);
    total += length;
    if (under.length > 0) inside += length;
    under.forEach(image => behind.add(image));
  }
  const enough = inside >= (covered >= 0.85 ? 24 : 200);
  return enough && inside / total >= 0.6 ? images.filter(image => !behind.has(image)) : images;
}

/**
 * Logotipo ou fundo repetido no mesmo lugar em três páginas ou mais: como os cabeçalhos de texto, não entra no meio dos parágrafos.
 * O lugar é contado do topo ou da base, porque a página girada tem outra altura.
 */
export function removeRepeatedImages(pages: PdfReflowPageData[]): void {
  const places = new Map<string, Array<{ x: number; y: number; base: number; pages: Set<number> }>>();
  const find = (image: PdfReflowImage, page: PdfReflowPageData) => places.get(image.src)?.find(place => Math.abs(place.x - image.x) <= 3
    && (Math.abs(place.y - image.y) <= 3 || Math.abs(place.base - (page.pageHeight - image.y)) <= 3));
  for (const page of pages) for (const image of page.images) {
    const place = find(image, page);
    if (place) place.pages.add(page.pageNumber);
    else places.set(image.src, [...(places.get(image.src) ?? []), { x: image.x, y: image.y, base: page.pageHeight - image.y, pages: new Set([page.pageNumber]) }]);
  }
  for (const page of pages) page.images = page.images.filter(image => (find(image, page)?.pages.size ?? 0) < 3);
}

/** O site não faz OCR: uma capa ou foto de página inteira não pode impedir a leitura do texto. Sem texto suficiente, o aviso de OCR continua. */
export function pagesForWebOcrPlan(pages: PdfReflowPageData[]): PdfReflowPageData[] {
  return pages.map(page => ({ ...page, images: [] }));
}
