import AsyncStorage from "@react-native-async-storage/async-storage";
import { throwIfAborted, withAbort } from "@/src/core/utils/cancellation";
import { BookConversionService, PreparedBook } from "@/src/data/formats/BookConversionService";
import { LibraryAccountScope, libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { isRecordBook, LibraryBook } from "@/src/domain/entities/LibraryBook";
import { newLibraryId } from "@/src/domain/entities/libraryId";
import { BOOK_FILE_SUFFIXES } from "@/src/domain/import/bookFormats";
import { DeviceBooksState, DeviceCandidate, DeviceFile, DeviceFolder, documentKey, MAX_DEVICE_FOLDERS, parseDeviceBooks, rememberDeviceFile, SeenFile, seenUnchanged, serializeDeviceBooks, sortDeviceFiles, uniqueDeviceFiles } from "@/src/domain/import/deviceBooks";
import { friendlyImportError } from "@/src/domain/import/importErrors";
import { BookRepository } from "@/src/domain/repositories/BookRepository";
import { ImportDuplicateService } from "./ImportDuplicateService";
import { LegacyBundledReattachService } from "./LegacyBundledReattachService";
import { LocalBookImportService } from "./LocalBookImportService";

/** Acesso às pastas (Android, `modules/aldus-folders`). Ausente no navegador e em instalações antigas. */
export interface DeviceFolders {
  /** Pasta temporária do app, onde fica uma cópia de cada vez. */
  readonly cacheDirectory: string;
  pickFolder(): Promise<DeviceFolder | null>;
  scanFolder(uri: string, suffixes: string[], operationId: number): Promise<{ files: DeviceFile[]; truncated: boolean; unreadable: number }>;
  copyFile(uri: string, destination: string, operationId: number): Promise<{ hash: string; size: number }>;
  releaseFolder(uri: string): Promise<void>;
  cancelOperation(operationId: number): Promise<unknown>;
  remove(uri: string): Promise<void>;
}

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

export interface DeviceScan {
  files: DeviceCandidate[];
  /** Pastas sem acesso (movidas, apagadas ou com o acesso retirado). Nada é esquecido por causa delas. */
  unavailable: string[];
  /** Há mais arquivos do que o limite da busca. */
  truncated: boolean;
  /** Subpastas que o sistema não deixou ler. */
  unreadable: number;
}
export type DeviceImportOutcome = "imported" | "restored" | "duplicate" | "error";
export interface DeviceImportResult { file: DeviceFile; outcome: DeviceImportOutcome; bookId: string | null; message?: string }

export const DEVICE_BOOKS_KEY_PREFIX = "@aldus/device-books.v1:";
const keyFor = (userId: string) => DEVICE_BOOKS_KEY_PREFIX + encodeURIComponent(userId);

/**
 * Pastas e importação em lote (30/11/2026). Nada é importado sozinho: a pessoa marca os arquivos. Cada um segue o mesmo caminho da
 * importação normal (conversão, aviso de duplicado pelo conteúdo, acervo antigo, gravação); um repetido é pulado, nunca copiado.
 */
export class DeviceBooksService {
  private queue: Promise<unknown> = Promise.resolve();
  private operation = 0;

  constructor(
    readonly folders: DeviceFolders | null,
    private readonly books: Pick<BookRepository, "findById" | "listActive">,
    private readonly converter: Pick<BookConversionService, "prepare">,
    private readonly duplicates: Pick<ImportDuplicateService, "check" | "find" | "hashFile" | "remember">,
    private readonly legacy: Pick<LegacyBundledReattachService, "find" | "reattach">,
    private readonly importer: Pick<LocalBookImportService, "import">,
    private readonly storage: KeyValueStorage = AsyncStorage,
    private readonly scope: LibraryAccountScope = libraryAccountScope
  ) {}

  get available(): boolean { return !!this.folders; }

  async listFolders(): Promise<DeviceFolder[]> {
    const run = this.account();
    await this.queue.catch(() => undefined);
    const state = await this.read(run.userId); run.check();
    return state.folders;
  }

  /** `null` quando a pessoa fecha o seletor. Escolher de novo a mesma pasta renova o acesso, sem repetir. */
  async addFolder(): Promise<DeviceFolder | null> {
    const run = this.account();
    const chosen = await this.required().pickFolder();
    if (!chosen) return null;
    try {
      run.check();
      await this.update(run, state => {
        const others = state.folders.filter(folder => folder.uri !== chosen.uri);
        if (others.length >= MAX_DEVICE_FOLDERS) throw new Error(`O limite é de ${MAX_DEVICE_FOLDERS} pastas. Remova uma para adicionar outra.`);
        return { ...state, folders: [...others, { uri: chosen.uri, name: chosen.name }] };
      });
    } catch (error) {
      await this.releaseIfUnused(chosen.uri);
      throw error;
    }
    return chosen;
  }

  /** Para de olhar a pasta. Os livros já importados continuam na Biblioteca, e os arquivos, no aparelho. */
  async removeFolder(uri: string): Promise<void> {
    const run = this.account();
    await this.update(run, state => ({ ...state, folders: state.folders.filter(folder => folder.uri !== uri) }));
    await this.releaseIfUnused(uri);
  }

  /** O acesso é do app inteiro: outra conta deste aparelho pode estar usando a mesma pasta. */
  private async releaseIfUnused(uri: string): Promise<void> {
    try {
      for (const key of await this.storage.getAllKeys()) {
        if (key.startsWith(DEVICE_BOOKS_KEY_PREFIX) && parseDeviceBooks(await this.storage.getItem(key)).folders.some(folder => folder.uri === uri)) return;
      }
      await this.required().releaseFolder(uri);
    } catch { /* Sem confirmar que ninguém usa, o acesso de leitura fica como está. */ }
  }

  /** Procura nas pastas da conta. Uma pasta sem acesso não impede as outras. */
  async scan(signal: AbortSignal): Promise<DeviceScan> {
    const run = this.account(), native = this.required();
    const folders = await this.listFolders();
    const found: DeviceFile[] = [], unavailable: string[] = [];
    let truncated = false, unreadable = 0;
    for (const folder of folders) {
      try {
        const result = await this.cancellable(signal, id => native.scanFolder(folder.uri, [...BOOK_FILE_SUFFIXES], id));
        for (const file of result.files) found.push({ ...file, path: [folder.name, file.path].filter(Boolean).join("/") });
        truncated ||= result.truncated; unreadable += result.unreadable;
      } catch (error) {
        throwIfAborted(signal);
        unavailable.push(folder.uri);
      }
      run.check();
    }
    return { files: await this.recognize(found, signal), unavailable, truncated, unreadable };
  }

  /**
   * Diz quais arquivos são novos. Só lê o conteúdo quando o tamanho é igual ao de um livro ou arquivo conhecido; assim, uma pasta
   * grande não é lida inteira. Formatos convertidos que entraram por outro caminho só são reconhecidos na importação, pelo resultado.
   */
  async recognize(input: DeviceFile[], signal: AbortSignal): Promise<DeviceCandidate[]> {
    const run = this.account();
    await this.queue.catch(() => undefined);
    const state = await this.read(run.userId), books = (await this.books.listActive()).filter(book => !book.isDeleted && !isRecordBook(book)); run.check();
    const present = new Set(books.map(book => book.id));
    const sizes = new Set(books.map(book => book.fileSize));
    const seenByKey = new Map<string, SeenFile>(), seenByHash = new Map<string, SeenFile>();
    for (const [uri, seen] of Object.entries(state.seen)) {
      seenByKey.set(documentKey(uri), seen);
      if (!seen.hash) continue;
      sizes.add(seen.size);
      // Com mais de um registro do mesmo conteúdo, vale o que ainda tem livro na Biblioteca.
      const other = seenByHash.get(seen.hash);
      if (!other || !(other.bookId && present.has(other.bookId))) seenByHash.set(seen.hash, seen);
    }
    const result: DeviceCandidate[] = [], learned: Array<[string, SeenFile]> = [];
    for (const file of uniqueDeviceFiles(input)) {
      throwIfAborted(signal);
      const known = seenByKey.get(documentKey(file.uri));
      if (seenUnchanged(file, known)) {
        let status = statusOf(known, present);
        // O livro deste arquivo saiu, mas o mesmo conteúdo pode ter voltado por outra cópia ou pela importação normal.
        if (status.status !== "library" && known.hash) {
          const same = statusOf(seenByHash.get(known.hash) ?? known, present);
          const existing = same.status === "library" ? null : await this.duplicates.find(known.hash); run.check();
          status = same.status === "library" ? same : existing ? { status: "library", bookId: existing.id } : status;
        }
        result.push({ ...file, ...status });
        continue;
      }
      let candidate: DeviceCandidate = { ...file, status: "new", bookId: null };
      if (file.size > 0 && sizes.has(file.size)) {
        const hash = await this.duplicates.hashFile({ uri: file.uri, name: file.name, size: file.size }, signal).catch(error => { if (signal.aborted) throw error; return null; });
        run.check();
        const existing = hash ? await this.duplicates.find(hash) : null; run.check();
        const match = hash ? seenByHash.get(hash) : undefined;
        if (existing) {
          candidate = { ...file, status: "library", bookId: existing.id };
          learned.push([file.uri, entryFor(file, hash, existing.id)]);
        } else if (match) {
          candidate = { ...file, ...statusOf(match, present) };
          learned.push([file.uri, { ...entryFor(file, hash, match.bookId), ...(match.ignored ? { ignored: true } : {}) }]);
        }
      }
      result.push(candidate);
    }
    if (learned.length) await this.update(run, current => learned.reduce((next, [uri, entry]) => rememberDeviceFile(next, uri, entry), current));
    return sortDeviceFiles(result);
  }

  /** "Não mostrar mais": o arquivo continua no aparelho e pode ser importado depois. */
  async ignore(files: DeviceFile[]): Promise<void> {
    const run = this.account();
    await this.update(run, state => files.reduce((next, file) => {
      const previous = next.seen[file.uri];
      return rememberDeviceFile(next, file.uri, { ...entryFor(file, seenUnchanged(file, previous) ? previous.hash : null, null), ignored: true });
    }, state));
  }

  /**
   * Importa um arquivo por vez. A falha de um não para os outros; cancelar ou trocar de conta para tudo, e o que já entrou fica.
   */
  async import(files: DeviceFile[], options: { signal: AbortSignal; onStart?(index: number, file: DeviceFile): void; onResult?(result: DeviceImportResult): void }): Promise<DeviceImportResult[]> {
    const run = this.account(), native = this.required();
    const results: DeviceImportResult[] = [];
    // Sobra de uma importação interrompida (o app fechou no meio da cópia).
    await native.remove(native.cacheDirectory).catch(() => undefined);
    for (const [index, file] of files.entries()) {
      throwIfAborted(options.signal); run.check();
      options.onStart?.(index, file);
      let result: DeviceImportResult;
      try {
        result = await this.importOne(file, run, options.signal);
      } catch (error) {
        throwIfAborted(options.signal); run.check();
        result = { file, outcome: "error", bookId: null, message: accessLost(error) ? "O Aldus não tem mais acesso a este arquivo. Procure de novo." : friendlyImportError(error) };
      }
      results.push(result);
      options.onResult?.(result);
    }
    return results;
  }

  private async importOne(file: DeviceFile, run: Run, signal: AbortSignal): Promise<DeviceImportResult> {
    const native = this.required();
    const extension = /\.[a-z0-9]{1,5}$/i.exec(file.name)?.[0] ?? "";
    const copy = `${native.cacheDirectory}device-import-${newLibraryId()}${extension}`;
    let prepared: PreparedBook | null = null;
    try {
      // A cópia primeiro: a conversão e o importador trabalham num arquivo estável do app, e o original só é lido uma vez.
      const original = await this.cancellable(signal, id => native.copyFile(file.uri, copy, id)); run.check();
      const finish = async (outcome: DeviceImportOutcome, book: LibraryBook): Promise<DeviceImportResult> => {
        await this.remember(run, { ...file, size: file.size || original.size }, original.hash, book.id);
        return { file, outcome, bookId: book.id };
      };
      const before = await this.bookWithOriginal(run, original.hash);
      if (before) return await finish("duplicate", before);
      prepared = await this.converter.prepare({ uri: copy, name: file.name, size: original.size }, signal); run.check();
      const check = await this.duplicates.check(prepared.file, signal); run.check();
      const legacy = await this.legacy.find(check.hash); run.check();
      if (legacy && check.hash) {
        const book = await this.legacy.reattach(legacy, prepared.file, check.hash, signal);
        await this.duplicates.remember(check, book.id).catch(() => undefined);
        return await finish("restored", book);
      }
      if (check.existing) return await finish("duplicate", check.existing);
      const book = await this.importer.import(prepared.file, { operationId: newLibraryId(), signal, onPhase: () => undefined });
      // Esperar aqui: a próxima cópia igual desta mesma seleção precisa encontrar este livro.
      await this.duplicates.remember(check, book.id).catch(() => undefined);
      return await finish("imported", book);
    } finally {
      await prepared?.dispose();
      await native.remove(copy).catch(() => undefined);
    }
  }

  /** Perder este registro só faz o arquivo ser comparado de novo; o livro já está gravado, então isso nunca vira uma falha. */
  private async remember(run: Run, file: DeviceFile, hash: string, bookId: string): Promise<void> {
    await this.update(run, state => rememberDeviceFile(state, file.uri, entryFor(file, hash, bookId))).catch(() => undefined);
  }

  /** O mesmo arquivo original já virou um livro que continua na Biblioteca (vale também para os convertidos). */
  private async bookWithOriginal(run: Run, hash: string): Promise<LibraryBook | null> {
    const state = await this.read(run.userId); run.check();
    for (const seen of Object.values(state.seen)) {
      if (seen.hash !== hash || !seen.bookId) continue;
      const book = await this.books.findById(seen.bookId).catch(() => null); run.check();
      if (book && !book.isDeleted) return book;
    }
    return null;
  }

  private async cancellable<T>(signal: AbortSignal, job: (operationId: number) => Promise<T>): Promise<T> {
    throwIfAborted(signal);
    const native = this.required(), id = ++this.operation;
    const cancel = () => { void native.cancelOperation(id).catch(() => undefined); };
    signal.addEventListener("abort", cancel, { once: true });
    try { return await withAbort(job(id), signal); } finally { signal.removeEventListener("abort", cancel); }
  }

  private required(): DeviceFolders {
    if (!this.folders) throw new Error("Esta função precisa da versão mais nova do Aldus para Android.");
    return this.folders;
  }

  private account(): Run {
    const run = this.scope.capture();
    if (!run.userId) throw new Error("Entre na sua conta.");
    return run as Run;
  }

  private async read(userId: string): Promise<DeviceBooksState> {
    return parseDeviceBooks(await this.storage.getItem(keyFor(userId)));
  }

  private update(run: Run, change: (state: DeviceBooksState) => DeviceBooksState): Promise<void> {
    const job = this.queue.catch(() => undefined).then(async () => {
      run.check();
      const next = change(await this.read(run.userId));
      run.check();
      await this.storage.setItem(keyFor(run.userId), serializeDeviceBooks(next));
    });
    this.queue = job;
    return job;
  }
}

interface Run { userId: string; check(): void }

function entryFor(file: DeviceFile, hash: string | null, bookId: string | null): SeenFile {
  return { size: file.size, modified: file.modified, hash, bookId };
}

function statusOf(seen: SeenFile, present: Set<string>): Pick<DeviceCandidate, "status" | "bookId"> {
  if (seen.bookId && present.has(seen.bookId)) return { status: "library", bookId: seen.bookId };
  return { status: seen.ignored ? "ignored" : "removed", bookId: null };
}

function accessLost(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "ERR_FOLDER_ACCESS";
}
