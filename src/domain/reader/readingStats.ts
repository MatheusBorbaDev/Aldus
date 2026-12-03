import { currentStreak } from "@/src/community/domain/metrics";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { localDayKey } from "@/src/domain/reader/readingDiary";
import { completionTime } from "@/src/domain/reader/readingGoal";
import { ReadingSessionRecord } from "@/src/domain/reader/readingSession";
import { inferredReadingStatus, OrganizationRecords } from "@/src/domain/types/libraryOrganization";

/**
 * Estatísticas de leitura (03/12/2026; recurso Pro, liberado para todos no beta). Só o que o Aldus mediu (sessões com tempo ativo) e
 * os livros concluídos com data conhecida. Nada de páginas estimadas, ranking ou comparação com outras pessoas.
 */
export interface MonthStat { month: number; seconds: number; finished: number }
export interface BookStat { bookId: string; title: string; seconds: number; days: number }
export interface ReadingStats {
  year: number;
  totalSeconds: number; yearSeconds: number; monthSeconds: number; weekSeconds: number;
  readingDaysThisYear: number; averagePerReadingDay: number;
  currentStreak: number; bestStreak: number; longestSessionSeconds: number;
  months: MonthStat[]; books: BookStat[]; finishedThisYear: number;
  firstMeasuredAt: number | null;
}

const DAY = 24 * 60 * 60 * 1000;
const measured = (session: ReadingSessionRecord) => Number.isInteger(session.activeSeconds) && session.activeSeconds > 0;

/** Maior número de dias seguidos com leitura medida, em qualquer época. */
export function bestStreak(days: string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = 0, run = 0, previous: number | null = null;
  for (const day of sorted) {
    const [y, m, d] = day.split("-").map(Number), at = new Date(y, m - 1, d, 12).getTime();
    run = previous !== null && Math.round((at - previous) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run); previous = at;
  }
  return best;
}

export function readingStats(sessions: ReadingSessionRecord[], books: LibraryBook[], records: OrganizationRecords, titles: Map<string, string>, now: number): ReadingStats {
  const today = new Date(now), year = today.getFullYear(), month = today.getMonth();
  const weekStart = new Date(year, month, today.getDate() - 6).getTime();
  const valid = sessions.filter(measured);
  const months: MonthStat[] = Array.from({ length: 12 }, (_, index) => ({ month: index, seconds: 0, finished: 0 }));
  const perBook = new Map<string, { seconds: number; days: Set<string> }>(), yearDays = new Set<string>(), allDays: string[] = [];
  let totalSeconds = 0, yearSeconds = 0, monthSeconds = 0, weekSeconds = 0, longest = 0, first: number | null = null;
  const lastEnd = new Map<string, number>();
  for (const session of valid) {
    const start = new Date(session.startedAt), day = localDayKey(session.startedAt);
    totalSeconds += session.activeSeconds; allDays.push(day); longest = Math.max(longest, session.activeSeconds);
    first = first === null ? session.startedAt : Math.min(first, session.startedAt);
    lastEnd.set(session.bookId, Math.max(lastEnd.get(session.bookId) ?? 0, session.endedAt));
    if (start.getFullYear() === year) {
      yearSeconds += session.activeSeconds; yearDays.add(day); months[start.getMonth()].seconds += session.activeSeconds;
      if (start.getMonth() === month) monthSeconds += session.activeSeconds;
    }
    if (session.startedAt >= weekStart && session.startedAt <= now) weekSeconds += session.activeSeconds;
    const entry = perBook.get(session.bookId) ?? { seconds: 0, days: new Set<string>() };
    entry.seconds += session.activeSeconds; entry.days.add(day); perBook.set(session.bookId, entry);
  }
  let finishedThisYear = 0;
  for (const book of books) {
    if (book.isDeleted || inferredReadingStatus(book, records[book.id]) !== "completed") continue;
    const time = completionTime(book, records[book.id], lastEnd.get(book.id));
    if (time === null) continue;
    const date = new Date(time);
    if (date.getFullYear() === year) { finishedThisYear++; months[date.getMonth()].finished++; }
  }
  const bookStats = [...perBook.entries()].map(([bookId, entry]) => ({ bookId, title: titles.get(bookId) ?? "Livro removido da biblioteca", seconds: entry.seconds, days: entry.days.size }))
    .sort((a, b) => b.seconds - a.seconds || a.title.localeCompare(b.title, "pt-BR"));
  return {
    year, totalSeconds, yearSeconds, monthSeconds, weekSeconds,
    readingDaysThisYear: yearDays.size, averagePerReadingDay: yearDays.size ? Math.round(yearSeconds / yearDays.size) : 0,
    currentStreak: currentStreak([...new Set(allDays)], localDayKey(now)), bestStreak: bestStreak(allDays), longestSessionSeconds: longest,
    months, books: bookStats, finishedThisYear, firstMeasuredAt: first,
  };
}

export const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;
