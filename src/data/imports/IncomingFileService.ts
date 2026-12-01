import { throwIfAborted, withAbort } from "@/src/core/utils/cancellation";
import type { BookConversionService, PreparedBook } from "@/src/data/formats/BookConversionService";
import type { LocalBookImportService } from "@/src/data/imports/LocalBookImportService";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { newLibraryId } from "@/src/domain/entities/libraryId";
import { cleanIncomingName, incomingFileName, incomingFileUri } from "@/src/domain/library/incomingFile";

/** Acesso ao arquivo entregue por outro app. Só Android (`incomingFiles.native.ts`); `null` no site. */
export interface IncomingFiles {
  readonly cacheDirectory: string | null;
  /** Nome e tipo informados pelo app de origem; `null` numa instalação sem essa função. */
  describe(uri: string): Promise<{ name: string | null; type: string | null } | null>;
  copy(from: string, to: string): Promise<void>;
  remove(uri: string): Promise<void>;
}

/**
 * "Abrir com Aldus" (onda C3; outros formatos em 30/11/2026). EPUB e PDF vão direto ao importador, que confere os bytes, como sempre.
 * Os outros são copiados para o cache do app e convertidos pelo mesmo caminho de "Importar arquivo": o endereço recebido (`content://`)
 * não permite ler só o começo do arquivo. As cópias somem no fim, em qualquer caso; o original só é lido.
 */
export class IncomingFileService {
  constructor(
    private readonly files: IncomingFiles | null,
    private readonly converter: Pick<BookConversionService, "prepare">,
    private readonly importer: Pick<LocalBookImportService, "import">,
    private readonly scope: Pick<typeof libraryAccountScope, "capture"> = libraryAccountScope,
  ) {}

  async import(received: string, { signal, onName }: { signal: AbortSignal; onName?: (name: string) => void }): Promise<LibraryBook> {
    const run = this.scope.capture();
    throwIfAborted(signal);
    const uri = incomingFileUri(received), files = this.files;
    if (!uri || !files) throw new Error("Este arquivo não pode ser aberto pelo Aldus.");
    // O nome e o tipo só ajudam a reconhecer e mostrar o arquivo: sem eles, a importação continua pelo conteúdo.
    const described = await withAbort(files.describe(uri).catch(() => null), signal);
    run.check();
    const name = cleanIncomingName(described?.name) ?? incomingFileName(uri), type = described?.type?.toLowerCase().split(";")[0].trim() ?? "";
    onName?.(name);
    const options = { operationId: `open-with-${newLibraryId()}`, signal, onPhase: () => undefined };
    if (/^application\/(?:pdf|epub\+zip|epub)$/.test(type) || /\.(?:pdf|epub)$/i.test(name)) return this.importer.import({ uri, name, mimeType: null, size: null }, options);

    if (!files.cacheDirectory) throw new Error("O armazenamento local não está disponível neste aparelho.");
    const copy = `${files.cacheDirectory}incoming-${newLibraryId()}`;
    let prepared: PreparedBook | null = null, copying: Promise<void> | null = null, copied = false;
    try {
      copying = files.copy(uri, copy);
      await withAbort(copying, signal);
      copied = true;
      run.check();
      // Texto puro não tem marca no conteúdo: sem a extensão, só o tipo informado permite reconhecê-lo.
      prepared = await this.converter.prepare({ uri: copy, name, mimeType: type === "text/plain" ? type : null, size: null }, signal);
      run.check();
      return await this.importer.import(prepared.converted ? prepared.file : { uri: copy, name, mimeType: null, size: null }, options);
    } finally {
      await prepared?.dispose();
      const remove = () => files.remove(copy).catch(() => undefined);
      // Cancelado no meio da cópia: ela ainda pode terminar depois, então é apagada quando parar.
      if (copied) await remove(); else void (copying ?? Promise.resolve()).catch(() => undefined).then(remove);
    }
  }
}
