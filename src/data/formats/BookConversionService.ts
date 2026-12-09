import JSZip from "jszip";
import { throwIfAborted, withAbort } from "@/src/core/utils/cancellation";
import { explainLoadFailure, isAppUpdated } from "@/src/core/utils/appUpdate";
import { PickedBookFile } from "@/src/data/imports/LocalBookImportService";
import { BookFormatError, ConvertibleFormat, convertibleFromName, sniffFormat, storedFormat, stripBookExtension } from "@/src/domain/import/bookFormats";
import type { ToJpeg } from "./comicPdf";
import type { BookContent } from "./epubBuilder";

/** Acesso aos arquivos, separado por plataforma (`conversionFiles.ts` e `.native.ts`). */
export interface ConversionFiles {
  /** Maior arquivo que cabe com segurança na memória durante a conversão. */
  readonly maxBytes: number;
  size(file: PickedBookFile, signal: AbortSignal): Promise<number | null>;
  /** Primeiros bytes; `null` quando o sistema não deixa ler um pedaço do arquivo. */
  head(file: PickedBookFile, signal: AbortSignal): Promise<Uint8Array | null>;
  bytes(file: PickedBookFile, signal: AbortSignal): Promise<Uint8Array>;
  /** Guarda o resultado; no Android, num arquivo próprio na pasta pedida (ou na temporária). */
  store(data: Uint8Array, name: string, mimeType: string, directory?: string): Promise<PickedBookFile>;
  remove(file: PickedBookFile): Promise<void>;
  toJpeg: ToJpeg;
}

export interface PreparedBook {
  file: PickedBookFile;
  converted: boolean;
  /** Apaga a cópia temporária convertida. O arquivo original da pessoa nunca é tocado. */
  dispose(): Promise<void>;
}

async function loadReaders() {
  try {
    return await import("./readers");
  } catch (error) {
    // Aba aberta antes de uma publicação: o conversor antigo saiu do ar e só recarregar resolve (auditoria 08/12/2026, M35).
    const reason = await explainLoadFailure(error);
    if (isAppUpdated(reason)) throw reason;
    throw new BookFormatError("Não foi possível carregar o conversor. Confira a internet e tente de novo.");
  }
}

const MAX_UNPACKED = 1024 * 1024 * 1024;

/**
 * Converte TXT, FB2, DOCX, MOBI/AZW3 e CBZ para EPUB ou PDF antes da importação (30/11/2026). EPUB e PDF passam direto, sem serem
 * lidos; assim, a importação de sempre não muda. Tudo acontece no aparelho.
 */
export class BookConversionService {
  constructor(private readonly files: ConversionFiles) {}

  async prepare(file: PickedBookFile, signal: AbortSignal, directory?: string): Promise<PreparedBook> {
    throwIfAborted(signal);
    const unchanged: PreparedBook = { file, converted: false, dispose: async () => undefined };
    const mime = file.mimeType?.toLowerCase() ?? "";
    if (/^application\/(?:pdf|epub\+zip|epub)$/.test(mime) || /\.(?:epub|pdf)$/i.test(file.name)) return unchanged;
    const declared = convertibleFromName(file.name);
    const head = await this.files.head(file, signal);
    if (!head) {
      // "Abrir com" não deixa ler um pedaço antes da cópia: o importador confere os bytes depois.
      if (!declared) return unchanged;
    } else {
      if (!head.length) throw new BookFormatError("O arquivo está vazio.");
      const sniffed = sniffFormat(head);
      if (sniffed === "pdf" || (!sniffed && !declared && mime !== "text/plain")) return unchanged;
    }
    const size = await this.files.size(file, signal);
    if (size !== null && size > this.files.maxBytes) {
      throw new BookFormatError(`Este arquivo é grande demais para ser convertido neste aparelho (limite de ${Math.round(this.files.maxBytes / 1024 / 1024)} MB).`);
    }
    const bytes = await withAbort(this.files.bytes(file, signal), signal);
    throwIfAborted(signal);
    const result = await this.convert(bytes, file.name, declared ?? (mime === "text/plain" ? "txt" : null), signal);
    if (!result) return unchanged;
    throwIfAborted(signal);
    const format = storedFormat(result.format);
    const name = `${stripBookExtension(file.name).replace(/\.zip$/i, "").trim() || "Livro"}.${format}`;
    const stored = await this.files.store(result.data, name, format === "pdf" ? "application/pdf" : "application/epub+zip", directory);
    if (signal.aborted) { await this.files.remove(stored); throwIfAborted(signal); }
    return { file: stored, converted: true, dispose: () => this.files.remove(stored).catch(() => undefined) };
  }

  /** O conteúdo decide; a extensão só serve para texto puro. `null` = EPUB, PDF ou desconhecido, que seguem pelo caminho normal. */
  private async convert(bytes: Uint8Array, name: string, declared: ConvertibleFormat | null, signal: AbortSignal): Promise<{ format: ConvertibleFormat; data: Uint8Array } | null> {
    const { buildEpub, comicPages, comicPdf, docxBook, fb2Book, mobiBook, txtBook } = await withAbort(loadReaders(), signal);
    const epub = async (format: ConvertibleFormat, book: BookContent) => ({ format, data: await buildEpub(book, bytes, signal) });
    const sniffed = sniffFormat(bytes);
    if (sniffed === "pdf") return null;
    if (sniffed === "mobi") return epub("mobi", await this.read(() => mobiBook(bytes, name, signal), signal));
    if (sniffed === "fb2") return epub("fb2", await this.read(() => fb2Book(bytes, name, signal), signal));
    if (sniffed === "zip") {
      let zip: JSZip;
      try { zip = await withAbort(JSZip.loadAsync(bytes), signal); } catch { throwIfAborted(signal); throw new BookFormatError("Este arquivo está incompleto ou corrompido."); }
      const entries = Object.values(zip.files).filter(entry => !entry.dir);
      const unpacked = entries.reduce((total, entry) => total + ((entry as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0), 0);
      if (unpacked > MAX_UNPACKED) throw new BookFormatError("O conteúdo deste arquivo é grande demais para ser convertido.");
      if (zip.file("META-INF/container.xml")) return null;
      if (zip.file("word/document.xml")) return epub("docx", await this.read(() => docxBook(zip, name, signal), signal));
      const fb2 = entries.find(entry => /\.fb2$/i.test(entry.name) && !/(?:^|\/)(?:__MACOSX\/|\.)/.test(entry.name));
      if (fb2) {
        const inner = await withAbort(fb2.async("uint8array"), signal);
        return epub("fb2", await this.read(() => fb2Book(inner, name, signal), signal));
      }
      if (declared === "cbz" || comicPages(entries.map(entry => entry.name)).length) {
        return { format: "cbz", data: await this.read(() => comicPdf(zip, name, this.files.toJpeg, signal), signal) };
      }
      return declared ? this.mismatch(declared) : null;
    }
    if (declared === "txt") return epub("txt", await this.read(async () => txtBook(bytes, name), signal));
    if (declared === "fb2") return epub("fb2", await this.read(() => fb2Book(bytes, name, signal), signal));
    return declared ? this.mismatch(declared) : null;
  }

  private mismatch(declared: ConvertibleFormat): never {
    throw new BookFormatError(`Este arquivo não é um ${declared === "mobi" ? "MOBI ou AZW3" : declared.toUpperCase()} válido.`);
  }

  /** Um arquivo malformado vira uma mensagem clara, nunca um erro técnico. */
  private async read<T>(job: () => Promise<T>, signal: AbortSignal): Promise<T> {
    try {
      return await job();
    } catch (error) {
      throwIfAborted(signal);
      if (error instanceof BookFormatError || (error instanceof Error && error.name === "AbortError")) throw error;
      throw new BookFormatError("Não foi possível converter este arquivo. Ele pode estar incompleto ou corrompido.");
    }
  }
}
