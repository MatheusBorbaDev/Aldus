// Tempo de leitura medido, por dia e livro, para o hub "Exportar". Lê as mesmas sessões do Diário e das Estatísticas; nada é enviado.
import { appDependencies } from "@/src/presentation/services/dependencies";
import { readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { saveTextFile } from "@/src/presentation/services/exportFile";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { readingTimeCsv } from "@/src/domain/export/readingTimeCsv";
import { buildDiary, localDayKey } from "@/src/domain/reader/readingDiary";

async function loadReadingTime() {
  const account = libraryAccountScope.capture();
  if (!account.userId) return { days: [], authors: new Map<string, string>(), since: null };
  const [sessions, books, since] = await Promise.all([appDependencies.readingSessions.list(account.userId),
    appDependencies.bookRepository.listActive(), appDependencies.readingSessions.historyStart(account.userId)]);
  account.check();
  return { days: buildDiary(sessions, new Map(books.map(book => [book.id, readableBookTitle(book)]))), since,
    authors: new Map(books.flatMap(book => book.author?.trim() ? [[book.id, book.author.trim()] as const] : [])) };
}

/** Dias e livros que entram na planilha; `since` quando o limite do aparelho já cortou o começo do histórico. */
export async function readingTimeCount(): Promise<{ days: number; books: number; since: number | null }> {
  const { days, since } = await loadReadingTime();
  return { days: days.length, books: new Set(days.flatMap(day => day.books.map(book => book.bookId))).size, since };
}

/** Salva a planilha; devolve a frase de confirmação, ou `null` se a pessoa desistiu de salvar. */
export async function exportReadingTime(): Promise<string | null> {
  const { days, authors } = await loadReadingTime();
  const saved = await saveTextFile(`aldus-tempo-de-leitura-${localDayKey(Date.now())}.csv`, "text/csv", readingTimeCsv(days, authors));
  return saved === "saved" ? "Tempo de leitura exportado. Só data, livro, autor, tempo e número de sessões." : null;
}
