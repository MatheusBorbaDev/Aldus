/**
 * Imagens da Leitura Livre de PDF, só no site (PDF WEB 03, 01/12/2026). O pdf.js 6 entrega quase toda imagem em `bitmap`, com `data` nulo.
 * Nenhuma imagem é descartada por espaço: um livro pesado demais tem só as maiores reduzidas. Onde estão as figuras: `pdfReflowFigures.ts`.
 * O Android tem o próprio código (pdf.js 3.11.174 no WebView) e não usa este arquivo.
 */
import type { PDFPageProxy, PageViewport } from "pdfjs-dist";
import type { PdfReflowImage, PdfReflowPageData, PdfReflowTextItem } from "@/src/domain/types/pdfReader";
import { findFormulas, Formula, formulaText, MathKind, mathFont } from "./pdfReflowFormulas";
import { Box, Figure, findFigures, findScanFigures, isScan, multiply, PageDrawings, readDrawings, sizeLimit, TextBox } from "./pdfReflowFigures";

interface ObjectStore { get(id: string, callback: (value: unknown) => void): unknown }
type ImageKinds = { GRAYSCALE_1BPP: number; RGB_24BPP: number; RGBA_32BPP: number };
interface RawTextItem { str: string; dir: string; transform: number[]; width: number; height: number; fontName: string; hasEOL: boolean }

/** Tamanho total das imagens de um livro, em bytes (uns 40 milhões de letras). Acima disso, as maiores diminuem; nenhuma sai. */
export const REFLOW_IMAGE_BUDGET = 30_000_000;
/** Maior lado de uma imagem, e o menor a que ela pode ser reduzida, em pixels. */
const LARGEST = 1400, SMALLEST = 640;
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

/** Imagens já convertidas. A chave é o conteúdo: a mesma imagem em várias páginas é guardada uma vez só. */
export interface PictureStore { pictures: Map<string, Blob>; shared: Map<string, string | null> }
export const createPictureStore = (): PictureStore => ({ pictures: new Map(), shared: new Map() });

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

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}
const release = (canvas: HTMLCanvasElement | null) => { if (canvas) { canvas.width = 0; canvas.height = 0; } };

/** `toBlob` espera o navegador ficar livre e quase para numa aba em segundo plano; `toDataURL` não. O resultado vira Blob, que ocupa menos memória. */
function toJpeg(canvas: HTMLCanvasElement, quality = 0.82): Blob | null {
  const start = "data:image/jpeg;base64,", uri = canvas.toDataURL("image/jpeg", quality);
  if (!uri.startsWith(start)) return null;
  const binary = atob(uri.slice(start.length)), bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
  return new Blob([bytes], { type: "image/jpeg" });
}

/** Os pontos da imagem num canvas próprio, para os tipos que chegam como dados. */
function fromData({ width, height, data, kind }: PdfImageObject, kinds: ImageKinds): HTMLCanvasElement | null {
  if (!data || typeof data === "string") return null;
  const canvas = createCanvas(width, height), context = canvas.getContext("2d");
  if (!context) return null;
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
    // Cada linha começa num byte novo; 1 é branco, como no visualizador do pdf.js.
    const line = (width + 7) >> 3;
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const column = pixel % width, value = data[Math.floor(pixel / width) * line + (column >> 3)] & (128 >> (column & 7)) ? 255 : 0;
      rgba.data.set([value, value, value, 255], pixel * 4);
    }
  } else {
    release(canvas);
    return null;
  }
  context.putImageData(rgba, 0, 0);
  return canvas;
}

/** Desenha a imagem com fundo branco. `false` quando ela não pode ser lida. O `bitmap` é do pdf.js: aqui ele nunca é fechado. */
export function drawPdfImage(context: CanvasRenderingContext2D, image: PdfImageObject, kinds: ImageKinds, box: Box): boolean {
  let own: HTMLCanvasElement | null = null;
  try {
    // Máscara: `data` é só o nome dela, e a cor fica em outro comando. Ela entra pelo recorte da página.
    if (!image.width || !image.height || typeof image.data === "string") return false;
    const picture = image.bitmap ?? image.src ?? (own = fromData(image, kinds));
    if (!picture) return false;
    context.fillStyle = "#FFFFFF";
    context.fillRect(box.x, box.y, box.width, box.height);
    context.drawImage(picture, box.x, box.y, box.width, box.height);
    return true;
  } catch {
    return false;
  } finally {
    release(own);
  }
}

/** Uma cor só em toda a imagem: atrás do texto, é apenas um fundo. */
export function isFlat(pixels: ArrayLike<number>): boolean {
  for (let channel = 0; channel < 3; channel += 1) {
    let low = 255, high = 0;
    for (let at = channel; at < pixels.length; at += 4) { low = Math.min(low, pixels[at]); high = Math.max(high, pixels[at]); }
    if (high - low > 10) return false;
  }
  return true;
}

async function keep(store: PictureStore, blob: Blob | null): Promise<string | null> {
  if (!blob) return null;
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const key = `picture:${[...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("")}`;
  if (!store.pictures.has(key)) store.pictures.set(key, blob);
  return key;
}

async function convertImage(page: PDFPageProxy, figure: Figure, behindText: boolean, kinds: ImageKinds, store: PictureStore): Promise<string | null> {
  const source = figure.image?.source, id = typeof source === "string" ? source : null, shared = id?.startsWith("g_") ? `${id}|${behindText}` : null;
  if (shared && store.shared.has(shared)) return store.shared.get(shared) ?? null;
  const image = (id ? await getPdfImageObject(page, id) : source) as PdfImageObject | undefined;
  if (!image || typeof image !== "object" || !image.width || !image.height) return null;
  const scale = Math.min(1, LARGEST / Math.max(image.width, image.height)), canvas = createCanvas(image.width * scale, image.height * scale);
  let key: string | null = null;
  try {
    const context = canvas.getContext("2d");
    if (context && drawPdfImage(context, image, kinds, { x: 0, y: 0, width: canvas.width, height: canvas.height })) {
      let flat = false;
      if (behindText) {
        const small = createCanvas(16, 16), view = small.getContext("2d");
        view?.drawImage(canvas, 0, 0, 16, 16);
        flat = view ? isFlat(view.getImageData(0, 0, 16, 16).data) : false;
        release(small);
      }
      // Um fundo liso não volta como recorte: é conhecido e fica de fora.
      key = flat ? "" : await keep(store, toJpeg(canvas));
    }
  } finally {
    release(canvas);
  }
  if (shared) store.shared.set(shared, key);
  return key;
}

/** Recortes da página desenhada pelo próprio pdf.js: saem iguais ao PDF Original, com máscaras, gráficos e imagens viradas. */
async function cropPage(page: PDFPageProxy, rotation: number, boxes: Array<Box & Pick<Formula, "gap">>, store: PictureStore): Promise<Array<string | null>> {
  const base = page.getViewport({ scale: 1, rotation }), largest = Math.max(...boxes.map(box => Math.max(box.width, box.height)));
  const scale = Math.min(3, Math.max(1.5, LARGEST / largest), Math.sqrt(16_000_000 / (base.width * base.height)));
  const viewport = page.getViewport({ scale, rotation }), canvas = createCanvas(viewport.width, viewport.height), result: Array<string | null> = [];
  try {
    await page.render({ canvas, viewport, background: "#FFFFFF" }).promise;
    for (const box of boxes) {
      // Uma margem pequena, para não cortar a espessura das linhas da borda.
      const x = Math.max(0, (box.x - 2) * scale), y = Math.max(0, (box.y - 2) * scale), width = Math.min(canvas.width - x, (box.width + 4) * scale), height = Math.min(canvas.height - y, (box.height + 4) * scale);
      // `gap`: a faixa vazia entre a fórmula e o número dela fica de fora.
      const cut = box.gap ? box.gap.width * scale : 0, first = box.gap ? box.gap.x * scale - x : width, piece = createCanvas(width - cut, height), context = piece.getContext("2d");
      context?.drawImage(canvas, x, y, first, height, 0, 0, first, piece.height);
      if (cut) context?.drawImage(canvas, x + first + cut, y, width - first - cut, height, first, 0, width - first - cut, piece.height);
      result.push(await keep(store, toJpeg(piece, 0.88)));
      release(piece);
    }
  } finally {
    release(canvas);
  }
  return result;
}

/** Figuras de uma página digitalizada que já tem texto, tiradas da foto da página. */
async function scanFigures(page: PDFPageProxy, content: PageDrawings, text: TextBox[], size: { width: number; height: number }, rotation: number, kinds: ImageKinds, store: PictureStore): Promise<PdfReflowImage[]> {
  const photos = content.drawings.filter(drawing => drawing.kind === "image"), direct = photos.length > 0 && photos.every(photo => photo.upright) && !content.drawings.some(drawing => drawing.kind === "painted");
  const canvas = createCanvas(size.width, size.height), context = canvas.getContext("2d", { willReadFrequently: true });
  try {
    if (!context) return [];
    let drawn = direct;
    // Desenhar só as fotos é bem mais rápido do que desenhar a página; se alguma não puder ser lida, a página inteira é desenhada.
    if (direct) for (const photo of photos) {
      const image = typeof photo.source === "string" ? await getPdfImageObject(page, photo.source) : photo.source;
      drawn = drawn && !!image && typeof image === "object" && drawPdfImage(context, image as PdfImageObject, kinds, photo.bounds);
    }
    if (!drawn) await page.render({ canvas, viewport: page.getViewport({ scale: 1, rotation }), background: "#FFFFFF" }).promise;
    const figures = findScanFigures(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, text, size);
    if (figures.length === 0) return [];
    const keys = await cropPage(page, rotation, figures.map(figure => figure.bounds), store);
    return figures.flatMap((figure, at) => (keys[at] ? [{ src: keys[at]!, ...figure.bounds }] : []));
  } finally {
    release(canvas);
  }
}

/** Sentido em que a maior parte do texto é lida. Sem texto, vale a rotação da página. */
export function readingRotation(items: Array<Pick<RawTextItem, "str" | "transform">>, pageRotation: number): number {
  const weight = new Map<number, number>();
  for (const { str, transform } of items) {
    if (!str.trim()) continue;
    const angle = ((Math.round(Math.atan2(transform[1], transform[0]) / (Math.PI / 2)) * 90) % 360 + 360) % 360;
    weight.set(angle, (weight.get(angle) ?? 0) + str.length);
  }
  const best = [...weight].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : ((pageRotation % 360) + 360) % 360;
}

export interface FontStyle { bold: boolean; italic: boolean; math?: MathKind }

/** Estilo pelo nome e pelas marcas da fonte. Inclui as abreviações de editoras ("MinionPro-BoldIt") e as fontes do LaTeX (CMBX10, CMTI10). */
export function fontStyle(font: { name?: string; bold?: boolean; black?: boolean; italic?: boolean } | null | undefined): FontStyle {
  const name = (font?.name ?? "").replace(/^[A-Z]{6}\+/, "");
  const math = mathFont(name);
  return {
    ...(math ? { math } : {}),
    bold: !!font?.bold || !!font?.black || /bold|heavy|[-, ]black|^(?:CM|SF)(?:BX|SSBX)|-(?:Bd|Blk)(?:It)?$/i.test(name),
    italic: !!font?.italic || /italic|oblique|^(?:CM|SF)(?:TI|SL|MI|BXTI|SSI)|-(?:\p{L}*)It$/iu.test(name),
  };
}

/** Estilos das fontes desta página. A fonte chega pela lista comum do pdf.js, às vezes só depois dos comandos da página. */
export async function readFontStyles(page: { objs: ObjectStore; commonObjs: ObjectStore }, items: Array<Pick<RawTextItem, "fontName">>, known: Map<string, FontStyle>): Promise<void> {
  const missing = [...new Set(items.map(item => item.fontName))].filter(name => name && !known.has(name));
  await Promise.all(missing.map(async name => { known.set(name, fontStyle(await getPdfImageObject(page, name) as Parameters<typeof fontStyle>[0])); }));
}

/** Itálico feito só inclinando a letra comum: os dois eixos dela deixam de formar um ângulo reto. */
function isSlanted([a, b, c, d]: number[]): boolean {
  const size = Math.hypot(a, b) * Math.hypot(c, d);
  return size > 0 && (a * c + b * d) / size > 0.15;
}

/** Texto com o estilo e a posição no sentido de leitura; `y` é contado da base, como o montador espera. */
export function placeText(items: RawTextItem[], viewport: Pick<PageViewport, "transform" | "height">, fonts: Map<string, FontStyle> = new Map()): PdfReflowTextItem[] {
  return items.map(item => {
    const place = multiply(viewport.transform, item.transform), style = fonts.get(item.fontName);
    return { ...(style?.bold ? { bold: true } : {}), ...(style?.italic || isSlanted(item.transform) ? { italic: true } : {}), text: item.str, direction: item.dir, x: place[4], y: viewport.height - place[5], width: item.width, height: item.height, fontName: item.fontName, hasEOL: item.hasEOL };
  });
}

/** Imagens da página. `src` é uma chave até `finishPictures`. Os rótulos de um gráfico recortado saem do texto e viram a descrição dele. */
export async function extractPagePictures(page: PDFPageProxy, operators: ArrayLike<number>, argumentsList: ArrayLike<unknown>, textItems: PdfReflowTextItem[], viewport: PageViewport, pdfjs: { OPS: Record<string, number>; ImageKind: ImageKinds }, store: PictureStore, fonts: Map<string, FontStyle> = new Map()): Promise<{ images: PdfReflowImage[]; textItems: PdfReflowTextItem[] }> {
  const size = { width: viewport.width, height: viewport.height }, { rotation } = viewport;
  const content = readDrawings(operators, argumentsList, pdfjs.OPS, viewport.transform, size);
  const kindOf = (name: string) => fonts.get(name)?.math ?? null;
  const text = textItems.map(item => ({ item, text: item.text, bounds: { x: item.x, y: size.height - item.y - item.height * 0.8, width: item.width, height: item.height } }));
  const letters = text.reduce((sum, item) => sum + item.text.trim().length, 0);
  try {
    if (isScan(content, size, letters)) return { images: await scanFigures(page, content, text, size, rotation, pdfjs.ImageKind, store), textItems };
    const figures = findFigures(content, text, size), keys = new Map<Figure, string | null>();
    await Promise.all(figures.filter(figure => figure.kind === "image").map(async figure => {
      const { x, y, width, height } = figure.bounds;
      const over = text.reduce((sum, { text: value, bounds: b }) => sum + (b.x >= x - 1 && b.x <= x + width && b.y >= y - 1 && b.y <= y + height ? value.trim().length : 0), 0);
      keys.set(figure, await convertImage(page, figure, over >= 24, pdfjs.ImageKind, store));
    }));
    // Além dos desenhos, é recortada a imagem que não pôde ser convertida direto.
    // O que já aparece numa figura recortada não é recortado de novo.
    const free = text.filter(({ bounds: b }) => !figures.some(({ bounds: f }) => b.x + b.width / 2 >= f.x && b.x + b.width / 2 <= f.x + f.width && b.y + b.height / 2 >= f.y && b.y + b.height / 2 <= f.y + f.height)).map(entry => entry.item);
    const formulas = findFormulas(free, content.drawings.filter(drawing => drawing.kind === "rule").map(drawing => drawing.bounds), kindOf, size);
    if (figures.length === 0 && formulas.length === 0) return { images: [], textItems };
    const crops = figures.filter(figure => !keys.has(figure) || keys.get(figure) === null), cropped = crops.length + formulas.length ? await cropPage(page, rotation, [...crops.map(figure => figure.bounds), ...formulas.map(({ bounds, gap }) => ({ ...bounds, gap }))], store) : [];
    crops.forEach((figure, at) => keys.set(figure, cropped[at]));
    const shown = formulas.map((formula, at) => ({ ...formula, src: cropped[crops.length + at] })).filter(formula => formula.src);
    const labels = new Set(figures.filter(figure => keys.get(figure)).flatMap(figure => figure.label as typeof text).map(entry => entry.item));
    for (const formula of shown) for (const item of formula.items) labels.add(item);
    return {
      images: [...figures.flatMap(figure => {
        const src = keys.get(figure), label = figure.label.map(item => item.text.trim()).join(" ");
        return src ? [{ src, ...figure.bounds, ...(label ? { alt: `Figura: ${label}` } : {}) }] : [];
      }), ...shown.map(({ src, bounds, gap, items }) => ({ src: src!, ...bounds, width: bounds.width - (gap?.width ?? 0), formula: true, alt: `Fórmula: ${formulaText(items)}` }))],
      textItems: labels.size ? textItems.filter(item => !labels.has(item)) : textItems,
    };
  } catch {
    // Uma figura com problema nunca impede a leitura do texto.
    return { images: [], textItems };
  }
}

/**
 * Logotipo no topo ou na base, ou fundo de página inteira, no mesmo lugar em três páginas ou mais: aparece só na primeira vez, como um cabeçalho.
 * Imagens no meio da página nunca saem, mesmo repetidas. O lugar é contado do topo ou da base, porque a página virada tem outra altura.
 */
export function keepFirstRepeated(pages: PdfReflowPageData[]): void {
  const places = new Map<string, Array<{ x: number; y: number; base: number; pages: Set<number> }>>();
  const outer = (image: PdfReflowImage, page: PdfReflowPageData) => !image.formula && (image.y + image.height <= page.pageHeight * 0.15 || image.y >= page.pageHeight * 0.85
    || image.width * image.height >= page.pageWidth * page.pageHeight * 0.85);
  const find = (image: PdfReflowImage, page: PdfReflowPageData) => places.get(image.src)?.find(place => Math.abs(place.x - image.x) <= 3
    && (Math.abs(place.y - image.y) <= 3 || Math.abs(place.base - (page.pageHeight - image.y)) <= 3));
  for (const page of pages) for (const image of page.images) {
    if (!outer(image, page)) continue;
    const place = find(image, page);
    if (place) place.pages.add(page.pageNumber);
    else places.set(image.src, [...(places.get(image.src) ?? []), { x: image.x, y: image.y, base: page.pageHeight - image.y, pages: new Set([page.pageNumber]) }]);
  }
  for (const page of pages) page.images = page.images.filter(image => {
    const place = outer(image, page) ? find(image, page) : undefined;
    return !place || place.pages.size < 3 || Math.min(...place.pages) === page.pageNumber;
  });
}

async function shrink(blob: Blob, limit: number): Promise<Blob> {
  const bitmap = await createImageBitmap(blob), side = Math.max(bitmap.width, bitmap.height);
  try {
    let best = blob;
    for (let scale = Math.sqrt(limit / blob.size), turn = 0; turn < 3 && best.size > limit * 1.1; turn += 1, scale *= 0.85) {
      const size = Math.max(scale, Math.min(1, SMALLEST / side)), canvas = createCanvas(bitmap.width * size, bitmap.height * size);
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const smaller = toJpeg(canvas);
      release(canvas);
      if (smaller && smaller.size < best.size) best = smaller;
      if (size > scale) break;
    }
    return best;
  } finally {
    bitmap.close();
  }
}

function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Troca as chaves pelas imagens. Se o total passar do limite do livro, só as maiores diminuem. */
export async function finishPictures(pages: PdfReflowPageData[], store: PictureStore, isActive: () => boolean, budget = REFLOW_IMAGE_BUDGET): Promise<void> {
  const used = pages.flatMap(page => page.images.map(image => image.src)), limit = sizeLimit(used.map(key => store.pictures.get(key)?.size ?? 0), budget), ready = new Map<string, string>();
  for (const key of new Set(used)) {
    if (!isActive()) return;
    const blob = store.pictures.get(key);
    // Se a redução falhar, vale a imagem como está.
    if (blob) ready.set(key, await toDataUri(blob.size > limit ? await shrink(blob, limit).catch(() => blob) : blob));
    store.pictures.delete(key);
  }
  for (const page of pages) page.images = page.images.flatMap(image => { const src = ready.get(image.src); return src ? [{ ...image, src }] : []; });
}

/** O site não faz OCR: uma capa ou foto de página inteira não pode impedir a leitura do texto. Sem texto suficiente, o aviso de OCR continua. */
export function pagesForWebOcrPlan(pages: PdfReflowPageData[]): PdfReflowPageData[] {
  return pages.map(page => ({ ...page, images: [] }));
}
