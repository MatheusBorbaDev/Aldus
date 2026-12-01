/**
 * Formatos aceitos além de EPUB e PDF (30/11/2026, tarefa 2 de 8). Eles são CONVERTIDOS na importação, no próprio aparelho: os de texto
 * viram um EPUB de verdade e o CBZ vira um PDF de imagens. Por isso leitor, grifos, diário, sincronização, cotas e servidor continuam
 * conhecendo só EPUB e PDF. O resultado é sempre idêntico para o mesmo arquivo, e o aviso de livro duplicado continua valendo.
 */
export type ConvertibleFormat = "txt" | "cbz" | "mobi" | "fb2" | "docx";

const EXTENSIONS: ReadonlyArray<readonly [RegExp, ConvertibleFormat]> = [
  [/\.fb2(?:\.zip)?$/i, "fb2"],
  [/\.txt$/i, "txt"],
  [/\.cbz$/i, "cbz"],
  [/\.(?:mobi|azw3?|prc)$/i, "mobi"],
  [/\.docx$/i, "docx"],
];
const BOOK_EXTENSION = /\.(?:epub|pdf|txt|cbz|mobi|azw3?|prc|fb2(?:\.zip)?|docx)\s*$/i;

/** Formato pela extensão do nome; `null` para EPUB, PDF e desconhecidos. */
export function convertibleFromName(name: string): ConvertibleFormat | null {
  return EXTENSIONS.find(([pattern]) => pattern.test(name.trim()))?.[1] ?? null;
}

/** Formato guardado na biblioteca depois da conversão. */
export function storedFormat(format: ConvertibleFormat): "epub" | "pdf" {
  return format === "cbz" ? "pdf" : "epub";
}

/** Nome sem a extensão do livro, para títulos. */
export function stripBookExtension(name: string): string {
  return name.replace(BOOK_EXTENSION, "");
}

/** Formato original para mostrar à pessoa ("AZW3", "FB2"…); `null` quando o nome não é de um formato convertido. */
export function originalFormatLabel(name: string): string | null {
  if (!convertibleFromName(name)) return null;
  return /\.fb2\.zip$/i.test(name.trim()) ? "FB2" : name.trim().split(".").pop()!.toUpperCase();
}

export const SUPPORTED_FORMATS_TEXT = "EPUB, PDF, MOBI, AZW3, FB2, DOCX, TXT ou CBZ";

/** Finais de nome procurados nas pastas do aparelho. Só ".zip" fica de fora: quase nunca é um livro. */
export const BOOK_FILE_SUFFIXES: readonly string[] = [".epub", ".pdf", ".txt", ".cbz", ".mobi", ".azw", ".azw3", ".prc", ".fb2", ".fb2.zip", ".docx"];

export function isBookFileName(name: string): boolean {
  return BOOK_EXTENSION.test(name);
}

/** Tipos do seletor. Vários aparelhos e navegadores não conhecem MOBI, FB2 e CBZ e informam só "octet-stream" ou nada. */
export const PICKER_MIME_TYPES: readonly string[] = [
  "application/epub+zip", "application/epub", "application/pdf", "application/octet-stream",
  "text/plain", "application/zip", "application/x-zip-compressed",
  "application/vnd.comicbook+zip", "application/x-cbz",
  "application/x-mobipocket-ebook", "application/vnd.amazon.ebook", "application/vnd.amazon.mobi8-ebook",
  "application/x-fictionbook+xml", "application/x-fictionbook", "text/xml", "application/xml",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
/**
 * "Abrir com Aldus" no Android: os mesmos tipos ficam no manifesto e em app.json. Só tipos específicos de livro ou documento. Ficam de fora
 * os genéricos ("octet-stream", ZIP, XML): o Aldus apareceria para qualquer arquivo. Quando o outro app só informa um deles (comum em
 * MOBI, FB2 e CBZ), o caminho é "Importar arquivo".
 */
export const OPEN_WITH_MIME_TYPES: readonly string[] = [
  "application/pdf", "application/epub+zip", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/x-mobipocket-ebook", "application/vnd.amazon.ebook", "application/vnd.amazon.mobi8-ebook",
  "application/x-fictionbook+xml", "application/x-fictionbook",
  "application/vnd.comicbook+zip", "application/x-cbz",
];
/** O navegador filtra pela extensão quando não conhece o tipo. */
export const PICKER_EXTENSIONS: readonly string[] = [".epub", ".pdf", ".txt", ".cbz", ".mobi", ".azw", ".azw3", ".prc", ".fb2", ".zip", ".docx"];

/** Falha explicada à pessoa; a mensagem aparece como está. */
export class BookFormatError extends Error {
  constructor(message: string) { super(message); this.name = "BookFormatError"; }
}

/** Mesmo aviso de sempre sobre DRM (limitações do beta), agora no momento da recusa. */
export const DRM_MESSAGE = "Este livro tem proteção de loja (DRM) e não pode ser aberto. O Aldus não remove proteções.";
export const CBR_MESSAGE = "Arquivos CBR (RAR) ainda não abrem no Aldus. Converta para CBZ e importe de novo.";
export const DJVU_MESSAGE = "Arquivos DJVU ainda não abrem no Aldus. Converta para PDF e importe de novo.";
export const OLD_WORD_MESSAGE = "Este documento é um .doc antigo ou está protegido por senha. Salve como .docx, sem senha, e importe de novo.";

/** Primeiros bytes suficientes para reconhecer os formatos (o MOBI se identifica na posição 60). */
export const SIGNATURE_BYTES = 200;

/**
 * Formato pelo conteúdo. "zip" precisa olhar a lista de arquivos; `null` = nada reconhecido (pode ser texto). Recusa na hora os que
 * não abrem: DRM de loja, CBR, DJVU e .doc antigo.
 */
export function sniffFormat(head: Uint8Array): "pdf" | "zip" | "mobi" | "fb2" | null {
  let text = "";
  for (let i = 0; i < Math.min(head.length, SIGNATURE_BYTES); i++) text += String.fromCharCode(head[i]);
  if (text.startsWith("%PDF-")) return "pdf";
  if (text.startsWith("PK\u0003\u0004") || text.startsWith("PK\u0005\u0006")) return "zip";
  if (text.slice(60, 68) === "BOOKMOBI" || text.slice(60, 68) === "TEXtREAd") return "mobi";
  // Topaz (azw1) e KFX só existem nos livros da loja Kindle.
  if (text.startsWith("TPZ0") || text.startsWith("\u00eaDRMION") || /^CONT[\u0000-\u0003]\u0000/.test(text)) throw new BookFormatError(DRM_MESSAGE);
  if (text.startsWith("Rar!\u001a")) throw new BookFormatError(CBR_MESSAGE);
  if (text.startsWith("AT&TFORM")) throw new BookFormatError(DJVU_MESSAGE);
  if (text.startsWith("\u00d0\u00cf\u0011\u00e0\u00a1\u00b1\u001a\u00e1")) throw new BookFormatError(OLD_WORD_MESSAGE);
  if (/^(?:ï»¿)?\s*(?:<\?xml[^>]*\?>\s*)?<FictionBook\b/i.test(text)) return "fb2";
  return null;
}
