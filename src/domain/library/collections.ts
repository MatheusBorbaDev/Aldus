import { isRecordBook, LibraryBook } from "@/src/domain/entities/LibraryBook";
import { normalizeLibraryText, OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { RECORD_FORMAT_LABELS } from "@/src/domain/catalog/recordBook";

/**
 * Coleções (30/11/2026). Uma coleção continua sendo um nome na organização de cada livro: um livro pode estar em várias, e isso já
 * sincroniza. Só o nome de uma coleção vazia não tem onde ficar; ele é guardado neste aparelho (`EmptyCollectionsStore`).
 */
export const MAX_COLLECTION_NAME = 120;

const compare = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true }) || a.localeCompare(b, "pt-BR");

export function cleanCollectionName(value: string): string {
  const name = value.replace(/\s+/g, " ").trim();
  if (!name || name.length > MAX_COLLECTION_NAME) throw new Error(`Use um nome entre 1 e ${MAX_COLLECTION_NAME} caracteres.`);
  return name;
}

/** "Ficção", "ficção" e "FICCAO" são o mesmo nome para quem lê: criar outro assim só confunde. Os que já existem não mudam. */
export function sameCollectionName(a: string, b: string): boolean {
  return normalizeLibraryText(a) === normalizeLibraryText(b);
}

export function usedCollections(books: LibraryBook[], organization: OrganizationRecords): string[] {
  return [...new Set(books.flatMap(book => organization[book.id]?.collections ?? []))];
}

/** Com livros e vazias, em ordem. */
export function allCollections(used: string[], empty: string[]): string[] {
  return [...new Set([...used, ...empty])].sort(compare);
}

export type BookGrouping = "none" | "author" | "format";
export interface BookGroup { key: string; title: string; books: LibraryBook[] }
export const UNKNOWN_AUTHOR = "Autor desconhecido";

/** Mantém, dentro de cada grupo, a ordem recebida. Autores iguais com acento ou maiúsculas diferentes ficam juntos. */
export function groupBooks(books: LibraryBook[], grouping: Exclude<BookGrouping, "none">, authorOf: (book: LibraryBook) => string = book => book.author): BookGroup[] {
  const groups = new Map<string, BookGroup & { spellings: Map<string, number> }>();
  for (const book of books) {
    const title = grouping === "format" ? formatLabel(book) : authorOf(book).replace(/\s+/g, " ").trim() || UNKNOWN_AUTHOR;
    const key = `${grouping}:${normalizeLibraryText(title)}`;
    const group = groups.get(key) ?? { key, title, books: [], spellings: new Map<string, number>() };
    group.books.push(book);
    group.spellings.set(title, (group.spellings.get(title) ?? 0) + 1);
    groups.set(key, group);
  }
  const unknown = `author:${normalizeLibraryText(UNKNOWN_AUTHOR)}`;
  return [...groups.values()].map(({ key, books: members, spellings }) => ({ key, title: bestSpelling(spellings), books: members })).sort((a, b) => Number(a.key === unknown) - Number(b.key === unknown) || compare(a.title, b.title));
}

/** A grafia mais usada; no empate, a mais completa (maiúsculas e acentos). Não depende da ordem dos livros. */
function bestSpelling(spellings: Map<string, number>): string {
  const detail = (title: string) => [...title].filter(letter => letter !== letter.toLocaleLowerCase("pt-BR")).length + title.normalize("NFD").length - title.normalize("NFC").length;
  return [...spellings].sort(([a, first], [b, second]) => second - first || detail(b) - detail(a) || (a < b ? -1 : 1))[0][0];
}

/** Formato em que o livro está na Biblioteca: os convertidos na importação aparecem como EPUB ou PDF. */
function formatLabel(book: LibraryBook): string {
  if (isRecordBook(book)) return RECORD_FORMAT_LABELS[book.recordFormat ?? "physical"];
  return book.mimeType === "application/pdf" ? "PDF" : "EPUB";
}
