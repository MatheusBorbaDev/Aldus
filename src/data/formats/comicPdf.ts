import type JSZip from "jszip";
import { concatTransformationMatrix, drawObject, PDFDocument, PDFHexString, PDFName, PDFRawStream, popGraphicsState, pushGraphicsState } from "pdf-lib";
import { throwIfAborted, withAbort } from "@/src/core/utils/cancellation";
import { BookFormatError } from "@/src/domain/import/bookFormats";
import { concatBytes, createPause, imageType } from "./bytes";
import { titleFromFile } from "./epubBuilder";

/** Converte para JPEG uma imagem que não entra direto no PDF (WebP, GIF, BMP, AVIF, PNG transparente). `null` = este aparelho não sabe abrir. */
export type ToJpeg = (image: Uint8Array, type: string) => Promise<Uint8Array | null>;

const IMAGE_NAME = /\.(?:jpe?g|png|gif|webp|bmp|avif)$/i;
const MAX_PAGES = 3000;
/** Lado maior da página em pontos; só define a proporção, a imagem guarda a resolução original. */
const PAGE_SIDE = 1000;

/** Páginas do CBZ, na ordem natural dos nomes ("2" antes de "10"), sem os arquivos ocultos do macOS. */
export function comicPages(names: readonly string[]): string[] {
  return names.filter(name => IMAGE_NAME.test(name) && !/(?:^|\/)(?:__MACOSX\/|\.)/.test(name)).sort(naturalOrder);
}

function naturalOrder(a: string, b: string): number {
  const left = a.toLowerCase().match(/\d+|\D+/g) ?? [], right = b.toLowerCase().match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (/^\d/.test(left[i]) && /^\d/.test(right[i])) {
      const difference = Number(left[i]) - Number(right[i]);
      if (difference) return difference;
    } else if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return left.length - right.length || (a < b ? -1 : a > b ? 1 : 0);
}

/** CBZ → PDF com uma imagem por página: abre no PDF Original, com progresso, zoom e marcador de página. Sempre igual para a mesma origem. */
export async function comicPdf(zip: JSZip, fileName: string, toJpeg: ToJpeg, signal?: AbortSignal): Promise<Uint8Array> {
  const names = comicPages(Object.values(zip.files).filter(file => !file.dir).map(file => file.name));
  if (!names.length) throw new BookFormatError("Este CBZ não tem imagens que possam ser abertas.");
  if (names.length > MAX_PAGES) throw new BookFormatError(`Este CBZ tem mais de ${MAX_PAGES} páginas. Divida em volumes e importe de novo.`);
  const pause = createPause(signal);
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(titleFromFile(fileName));
  for (let index = 0; index < names.length; index++) {
    await pause();
    throwIfAborted(signal);
    const broken = () => new BookFormatError(`A página ${index + 1} deste CBZ não pôde ser lida (${names[index].split("/").pop()}).`);
    let data = await withAbort(zip.file(names[index])!.async("uint8array"), signal);
    let type = imageType(data);
    if (!type) throw broken();
    try {
      // Nunca o decodificador de PNG do pdf-lib: com dados danificados, ele entra em laço infinito e congelaria o app (30/11/2026).
      const direct = type === "image/png" ? readPlainPng(data) : null;
      if (!direct && type !== "image/jpeg") {
        const converted = await withAbort(toJpeg(data, type), signal);
        if (!converted || imageType(converted) !== "image/jpeg") throw broken();
        data = converted;
        type = "image/jpeg";
      }
      if (direct) {
        const colors = direct.color === 2 ? 3 : 1;
        const space = direct.color === 2 ? "DeviceRGB" : direct.color === 0 ? "DeviceGray"
          : ["Indexed", "DeviceRGB", direct.palette.length / 3 - 1, PDFHexString.of(Array.from(direct.palette, byte => byte.toString(16).padStart(2, "0")).join(""))];
        const reference = pdf.context.register(PDFRawStream.of(pdf.context.obj({
          Type: "XObject", Subtype: "Image", Width: direct.width, Height: direct.height, ColorSpace: space, BitsPerComponent: direct.bits,
          Filter: "FlateDecode", DecodeParms: { Predictor: 15, Colors: colors, BitsPerComponent: direct.bits, Columns: direct.width },
          Length: direct.data.length,
        }), direct.data));
        const [width, height] = pageSize(direct.width, direct.height);
        const page = pdf.addPage([width, height]), name = PDFName.of("Im0");
        page.node.setXObject(name, reference);
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(width, 0, 0, height, 0, 0), drawObject(name), popGraphicsState());
      } else {
        const image = await pdf.embedJpg(data);
        const [width, height] = pageSize(image.width, image.height);
        pdf.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
        await withAbort(image.embed(), signal);
      }
    } catch (error) {
      throwIfAborted(signal);
      throw error instanceof BookFormatError ? error : broken();
    }
  }
  return withAbort(pdf.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false, objectsPerTick: 20 }), signal);
}

function pageSize(width: number, height: number): [number, number] {
  if (!(width > 0 && height > 0)) throw new Error("size");
  const scale = PAGE_SIDE / Math.max(width, height);
  return [Math.max(1, width * scale), Math.max(1, height * scale)];
}

interface PlainPng { width: number; height: number; bits: number; color: 0 | 2 | 3; palette: Uint8Array; data: Uint8Array }

/**
 * PNG sem transparência nem entrelaçamento: o PDF usa a mesma compressão, então os dados entram sem decodificar (decodificar em
 * JavaScript levaria segundos por página no celular). `null` = usar o caminho comum.
 */
export function readPlainPng(png: Uint8Array): PlainPng | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.length < 45 || view.getUint32(12) !== 0x49484452) return null;
  const width = view.getUint32(16), height = view.getUint32(20), bits = png[24], color = png[25];
  if (!width || !height || bits > 8 || (color !== 0 && color !== 2 && color !== 3) || png[26] !== 0 || png[27] !== 0 || png[28] !== 0) return null;
  const data: Uint8Array[] = [];
  let palette = new Uint8Array(0), ended = false;
  for (let at = 8; at + 12 <= png.length && !ended;) {
    const length = view.getUint32(at), kind = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (at + 12 + length > png.length) return null;
    const chunk = png.subarray(at + 8, at + 8 + length);
    if (kind === "tRNS") return null;
    if (kind === "PLTE") palette = Uint8Array.from(chunk);
    if (kind === "IDAT") data.push(chunk);
    ended = kind === "IEND";
    at += 12 + length;
  }
  if (!ended || !data.length || (color === 3 && (!palette.length || palette.length % 3 !== 0))) return null;
  return { width, height, bits, color, palette, data: concatBytes(data) };
}
