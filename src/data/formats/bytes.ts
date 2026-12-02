import { cancellableWait, throwIfAborted } from "@/src/core/utils/cancellation";

// Faixas em que as codificações antigas diferem do Latin-1 (posições 0x80-0x9F e 0x80-0xBF).
const CP1252 = "\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178";
const CP1251 = "\u0402\u0403\u201a\u0453\u201e\u2026\u2020\u2021\u20ac\u2030\u0409\u2039\u040a\u040c\u040b\u040f\u0452\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u0098\u2122\u0459\u203a\u045a\u045c\u045b\u045f\u00a0\u040e\u045e\u0408\u00a4\u0490\u00a6\u00a7\u0401\u00a9\u0404\u00ab\u00ac\u00ad\u00ae\u0407\u00b0\u00b1\u0406\u0456\u0491\u00b5\u00b6\u00b7\u0451\u2116\u0454\u00bb\u0458\u0405\u0455\u0457";

function fromUnits(length: number, unit: (index: number) => number): string {
  const out: string[] = [];
  for (let start = 0; start < length; start += 8192) {
    const part: number[] = [];
    for (let i = start; i < Math.min(length, start + 8192); i++) part.push(unit(i));
    out.push(String.fromCharCode(...part));
  }
  return out.join("");
}

/** Um caractere por byte: para procurar marcas ASCII sem mudar as posições. */
export function binaryString(bytes: Uint8Array): string { return fromUnits(bytes.length, i => bytes[i]); }

/** Tamanho da sequência UTF-8 válida que começa em `i` (0 quando o byte não começa uma). */
function utf8Length(bytes: Uint8Array, i: number): number {
  const byte = bytes[i];
  const extra = byte >= 0xc2 && byte <= 0xdf ? 1 : byte >= 0xe0 && byte <= 0xef ? 2 : byte >= 0xf0 && byte <= 0xf4 ? 3 : 0;
  if (!extra || i + extra >= bytes.length) return 0;
  for (let k = 1; k <= extra; k++) if ((bytes[i + k] & 0xc0) !== 0x80) return 0;
  return extra + 1;
}

/** Quantas sequências UTF-8 válidas e quantos bytes altos soltos há no arquivo. */
function utf8Shape(bytes: Uint8Array): { valid: number; invalid: number } {
  let valid = 0, invalid = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] < 0x80) continue;
    const length = utf8Length(bytes, i);
    if (length) { valid++; i += length - 1; } else invalid++;
  }
  return { valid, invalid };
}

const cp1252Char = (byte: number) => byte >= 0x80 && byte < 0xa0 ? CP1252.charAt(byte - 0x80) : String.fromCharCode(byte);

/**
 * UTF-8 com alguns bytes soltos (arquivo editado em dois programas): as sequências válidas seguem como UTF-8 e só os bytes soltos
 * são lidos como Windows-1252. Antes, um único byte estragado trocava todos os acentos do livro ("aÃ§Ã£o").
 */
function mixedUtf8(bytes: Uint8Array): string {
  const out: string[] = [], decoder = new TextDecoder("utf-8");
  let start = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] < 0x80) continue;
    const length = utf8Length(bytes, i);
    if (length) { i += length - 1; continue; }
    out.push(decoder.decode(bytes.subarray(start, i)), cp1252Char(bytes[i]));
    start = i + 1;
  }
  out.push(decoder.decode(bytes.subarray(start)));
  return out.join("");
}

function utf16(bytes: Uint8Array, little: boolean): string {
  return fromUnits(bytes.length >> 1, i => little ? bytes[2 * i] | bytes[2 * i + 1] << 8 : bytes[2 * i] << 8 | bytes[2 * i + 1]);
}

/**
 * Texto de um arquivo, sem depender de codificações que só o navegador conhece. Ordem: marca BOM, codificação declarada, UTF-16 sem
 * marca, UTF-8 válido e, por fim, Windows-1252 (comum em textos antigos em português).
 */
export function decodeText(bytes: Uint8Array, declared?: string | null): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16(bytes.subarray(2), true);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16(bytes.subarray(2), false);
  const label = declared?.trim().toLowerCase().replace(/[_\s]/g, "-") ?? "";
  if (/1251$/.test(label)) {
    return fromUnits(bytes.length, i => bytes[i] < 0x80 ? bytes[i] : bytes[i] < 0xc0 ? CP1251.charCodeAt(bytes[i] - 0x80) : 0x0410 + bytes[i] - 0xc0);
  }
  if (!/1252$|8859-1$|latin-?1$/.test(label)) {
    let even = 0, odd = 0;
    const sample = Math.min(bytes.length, 2000);
    for (let i = 0; i < sample; i++) if (bytes[i] === 0) { if (i % 2) odd++; else even++; }
    if (sample > 3 && Math.max(even, odd) > sample / 5) return utf16(bytes, odd > even);
    const shape = utf8Shape(bytes);
    if (!shape.invalid) return new TextDecoder("utf-8").decode(bytes);
    // Declarado UTF-8, ou quase todo UTF-8: só os bytes soltos mudam. Um Windows-1252 de verdade quase não forma sequências válidas.
    if (/utf-?8$/.test(label) || shape.valid >= shape.invalid * 4) return mixedUtf8(bytes);
  }
  return fromUnits(bytes.length, i => bytes[i] >= 0x80 && bytes[i] < 0xa0 ? CP1252.charCodeAt(bytes[i] - 0x80) : bytes[i]);
}

/** XML com a codificação declarada na primeira linha (FB2 costuma vir em Windows-1251). */
export function decodeXml(bytes: Uint8Array): string {
  const declared = binaryString(bytes.subarray(0, 200)).match(/<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i)?.[1];
  return decodeText(bytes, declared);
}

export function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

export function base64ToBytes(value: string): Uint8Array {
  const clean = value.replace(/[^A-Za-z0-9+/]/g, "");
  const parts: Uint8Array[] = [];
  for (let start = 0; start < clean.length; start += 32768) {
    const chunk = clean.slice(start, start + 32768);
    const raw = atob(chunk.padEnd(Math.ceil(chunk.length / 4) * 4, "="));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    parts.push(bytes);
  }
  return concatBytes(parts);
}

export function bytesToBase64(bytes: Uint8Array): string {
  const out: string[] = [];
  // Múltiplo de 3: nenhum pedaço do meio ganha preenchimento.
  for (let start = 0; start < bytes.length; start += 24576) out.push(btoa(binaryString(bytes.subarray(start, start + 24576))));
  return out.join("");
}

export type ImageType = "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "image/bmp" | "image/avif";
export const IMAGE_EXTENSION: Record<ImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp", "image/avif": "avif" };

/** Tipo pela assinatura: extensões erradas são comuns em CBZ. */
export function imageType(bytes: Uint8Array): ImageType | null {
  const head = binaryString(bytes.subarray(0, 16));
  if (head.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
  if (head.startsWith("\u0089PNG\r\n\u001a\n")) return "image/png";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image/webp";
  if (head.slice(4, 8) === "ftyp" && /^avi[fs]/.test(head.slice(8))) return "image/avif";
  if (head.startsWith("BM") && bytes.length > 54) return "image/bmp";
  return null;
}

/** Devolve a vez à tela de tempos em tempos (toques e Cancelar) durante a conversão. */
export function createPause(signal?: AbortSignal): () => Promise<void> {
  let last = Date.now();
  return async () => {
    throwIfAborted(signal);
    if (Date.now() - last < 12) return;
    await cancellableWait(0, signal);
    last = Date.now();
  };
}
