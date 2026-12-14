import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { isRecordBook } from "@/src/domain/entities/LibraryBook";
import { ExportedBook, exportedBook, ExportedSentence } from "@/src/domain/study/highlightExport";
import { applyBookOrganization, OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { catalogBookFor, readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";

/**
 * Grifos e notas da conta atual: de um livro ou de todos (`null`). Lê só o que já está no aparelho, um livro por vez, e nunca os
 * capítulos. `only` (seleção em Todas as anotações): chaves "h:<id>" e "b:<id>"; só elas saem. Título e autor são os que a pessoa vê na Biblioteca. Livros sem grifo nem nota não entram.
 * `sentences`: as frases dos capítulos, que o Caderno do livro já tem abertas; só valem para a exportação de um livro.
 */
export async function loadHighlightExport(bookId: string | null, only?: ReadonlySet<string>, sentences: ExportedSentence[] = []): Promise<ExportedBook[]> {
  const run = libraryAccountScope.capture();
  const [books, records] = await Promise.all([
    appDependencies.bookRepository.listActive(),
    libraryOrganization.list().catch((): OrganizationRecords => ({})),
  ]);
  run.check();
  const own = bookId !== null && !only ? sentences : [];
  const result: ExportedBook[] = [];
  for (const original of books) {
    if (original.isDeleted || isRecordBook(original) || (bookId !== null && original.id !== bookId)) continue;
    const [allHighlights, allBookmarks] = await Promise.all([
      appDependencies.highlightRepository.listByBookId(original.id),
      appDependencies.bookmarkRepository.listByBookId(original.id),
    ]);
    run.check();
    const highlights = only ? allHighlights.filter(item => only.has(`h:${item.id}`)) : allHighlights;
    const bookmarks = only ? allBookmarks.filter(item => only.has(`b:${item.id}`)) : allBookmarks;
    if (!highlights.length && !bookmarks.length && !own.length) continue;
    const record = records[original.id], book = applyBookOrganization(original, record);
    const exported = exportedBook({
      id: book.id,
      title: record ? book.title : readableBookTitle(book),
      author: record ? book.author : catalogBookFor(book)?.author ?? book.author,
    }, highlights, bookmarks, own);
    if (exported.highlights.length || exported.bookmarkNotes.length || exported.sentences?.length) result.push(exported);
  }
  return result.sort((a, b) => a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base", numeric: true }));
}
