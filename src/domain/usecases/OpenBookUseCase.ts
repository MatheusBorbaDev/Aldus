import { BookRepository } from "@/src/domain/repositories/BookRepository";
import { ChapterRepository } from "@/src/domain/repositories/ChapterRepository";
import { ReadingProgress, ReadingProgressRepository } from "@/src/domain/repositories/ReadingProgressRepository";
import { LibraryBook, StoredChapter } from "@/src/domain/entities/LibraryBook";
export interface OpenBookResult { book: LibraryBook; chapters: StoredChapter[]; progress: ReadingProgress | null; }
import { applyBookOrganization, LibraryOrganizationRepository } from "@/src/domain/types/libraryOrganization";
export class OpenBookUseCase {
  constructor(private readonly books: BookRepository, private readonly chapters: ChapterRepository, private readonly progress: ReadingProgressRepository, private readonly organization?: LibraryOrganizationRepository,
    private readonly ensureLocal?: (id:string,signal?:AbortSignal)=>Promise<LibraryBook>,
    /** Called before the position is read: one that arrives later is still new to the open book. */
    private readonly positionSeen?: (id:string)=>Promise<void>) {}
  async execute(bookId: string, signal?:AbortSignal): Promise<OpenBookResult | null> {
    let book = await this.books.findById(bookId);
    if (!book || book.importComplete===false) return null;
    if(this.ensureLocal)book=await this.ensureLocal(bookId,signal);
    if(this.positionSeen)await this.positionSeen(bookId);
    const records = this.organization ? await this.organization.list() : {};
    return { book: applyBookOrganization(book, records[bookId]), chapters: await this.chapters.listByBookId(bookId), progress: await this.progress.findByBookId(bookId) };
  }
}
