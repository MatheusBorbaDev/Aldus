import { BookRepository } from "@/src/domain/repositories/BookRepository";
import { ChapterRepository } from "@/src/domain/repositories/ChapterRepository";
import { ReadingProgress, ReadingProgressRepository } from "@/src/domain/repositories/ReadingProgressRepository";
import { LibraryBook, StoredChapter } from "@/src/domain/entities/LibraryBook";
export interface OpenBookResult { book: LibraryBook; chapters: StoredChapter[]; progress: ReadingProgress | null; }
import { applyBookOrganization, BookOrganization, finishedBookRecord, LibraryOrganizationRepository } from "@/src/domain/types/libraryOrganization";
export class OpenBookUseCase {
  constructor(private readonly books: BookRepository, private readonly chapters: ChapterRepository, private readonly progress: ReadingProgressRepository, private readonly organization?: LibraryOrganizationRepository,
    private readonly ensureLocal?: (id:string,signal?:AbortSignal)=>Promise<LibraryBook>,
    /** Called before the position is read: one that arrives later is still new to the open book. */
    private readonly positionSeen?: (id:string)=>Promise<void>,
    /**
     * Fim da última sessão medida do livro (auditoria 08/12/2026, M18). Com ele, reabrir um livro que o Aldus dava como concluído pelo
     * progresso, sem estado escolhido pela pessoa, grava "Concluído" com essa data, antes que a nova sessão a mude.
     */
    private readonly lastSessionEnd?: (id:string)=>Promise<number|undefined>) {}
  async execute(bookId: string, signal?:AbortSignal): Promise<OpenBookResult | null> {
    let book = await this.books.findById(bookId);
    if (!book || book.importComplete===false) return null;
    if(this.ensureLocal)book=await this.ensureLocal(bookId,signal);
    if(this.positionSeen)await this.positionSeen(bookId);
    const records = this.organization ? await this.organization.list() : {};
    const chapters = await this.chapters.listByBookId(bookId), progress = await this.progress.findByBookId(bookId);
    await this.keepCompletion(bookId, progress?.percentage ?? book.progress ?? 0, records[bookId]);
    return { book: applyBookOrganization(book, records[bookId]), chapters, progress };
  }

  /** Abrir o livro vem primeiro: sem a última sessão ou sem gravar, a data continua deduzida, e a próxima abertura tenta de novo. */
  private async keepCompletion(bookId: string, progress: number, record: BookOrganization | undefined): Promise<void> {
    if (!this.organization || !this.lastSessionEnd || progress < 1 || record?.readingStatus) return;
    try {
      const next = finishedBookRecord(bookId, record, (await this.lastSessionEnd(bookId)) ?? null, Date.now());
      if (next) await this.organization.save(next);
    } catch {
      // Nada gravado: o livro segue concluído pelo progresso, como antes.
    }
  }
}
