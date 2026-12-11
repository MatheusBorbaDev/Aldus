// Lista da biblioteca em CSV no padrão Goodreads. Saiu do Diário (B2) para o hub "Exportar" (Bitlab B3) usar o mesmo caminho.
import { Platform, Share } from "react-native";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { goodreadsCsv } from "@/src/domain/library/goodreadsCsv";
import { inferredReadingStatus } from "@/src/domain/types/libraryOrganization";

export const LIBRARY_CSV_DONE = "Lista da biblioteca exportada. Só título, autor, data de entrada, situação, coleções e sua nota e resenha, se houver; nenhum arquivo de livro.";

/** Quantos livros entram na lista (os mesmos que `exportLibraryCsv` grava). */
export async function libraryCsvCount(): Promise<number> {
  return (await appDependencies.bookRepository.listActive()).filter(book => !book.isDeleted).length;
}

/** Gera e entrega o CSV (download no site, compartilhar no Android); devolve a frase de confirmação. */
export async function exportLibraryCsv(): Promise<string> {
  const account = libraryAccountScope.capture();
  const [books, records] = await Promise.all([appDependencies.bookRepository.listActive(), libraryOrganization.list()]);
  account.check();
  const csv = goodreadsCsv(books.filter(book => !book.isDeleted).map(book => ({
    title: readableBookTitle(book), author: book.author || null, addedDate: book.addedDate ?? null,
    status: inferredReadingStatus(book, records[book.id]), collections: records[book.id]?.collections ?? [],
    rating: records[book.id]?.rating ?? null, review: records[book.id]?.review ?? null,
  })));
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "aldus-biblioteca-goodreads.csv"; link.click(); URL.revokeObjectURL(url);
  } else await Share.share({ title: "Biblioteca para o Goodreads (CSV)", message: csv });
  return LIBRARY_CSV_DONE;
}
