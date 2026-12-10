import { currentStreak } from "@/src/community/domain/metrics";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { localDayKey } from "@/src/domain/reader/readingDiary";
import { ReadingSessionRecord } from "@/src/domain/reader/readingSession";
import { BookOrganization, inferredReadingStatus, OrganizationRecords } from "@/src/domain/types/libraryOrganization";

/**
 * Meta do ano e sequência de dias (03/12/2026, pedido do dono; grátis para todos). Só dados medidos ou informados: a sequência
 * conta dias com sessão medida pelo Aldus; a meta conta livros concluídos com data conhecida. Livro concluído sem data aparece
 * à parte, sem chute de ano.
 */
export interface ReadingGoal { year: number; books: number }
export const MAX_GOAL_BOOKS = 1000;

export function parseReadingGoal(value: unknown): ReadingGoal | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { year, books } = value as Record<string, unknown>;
  if (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > 9999) return null;
  if (!Number.isInteger(books) || (books as number) < 1 || (books as number) > MAX_GOAL_BOOKS) return null;
  return { year: year as number, books: books as number };
}

/** Dias seguidos com leitura medida, terminando hoje ou ontem (ler hoje ainda mantém a sequência de ontem). */
export function readingStreak(sessions: ReadingSessionRecord[], now: number): number {
  const days = sessions.filter(session => Number.isInteger(session.activeSeconds) && session.activeSeconds > 0).map(session => localDayKey(session.startedAt));
  return currentStreak([...new Set(days)], localDayKey(now));
}

/**
 * Quando o livro foi concluído: a data gravada ao marcar "Concluído"; sem ela, o fim da última sessão medida do livro.
 * Sem nenhuma das duas, null (não se inventa uma data). Desde a auditoria 08/12/2026 (M18), chegar ao fim ou reabrir o livro já no fim
 * grava a data (`finishedBookRecord`); a última sessão só vale para o livro concluído que não foi reaberto desde então.
 */
export function completionTime(book: LibraryBook, record: BookOrganization | undefined, lastSessionEnd: number | undefined): number | null {
  if (inferredReadingStatus(book, record) !== "completed") return null;
  if (record?.completedAt) return record.completedAt;
  return lastSessionEnd ?? null;
}

/** Fim da última sessão medida do livro, a mesma que a meta usa (auditoria 08/12/2026, M18); undefined sem sessão. */
export function lastSessionEndOf(sessions: ReadingSessionRecord[], bookId: string): number | undefined {
  let end: number | undefined;
  for (const session of sessions) if (session.bookId === bookId && (end === undefined || session.endedAt > end)) end = session.endedAt;
  return end;
}

export interface GoalProgress { done: number; undated: number }
export function goalProgress(books: LibraryBook[], records: OrganizationRecords, sessions: ReadingSessionRecord[], year: number): GoalProgress {
  const lastEnd = new Map<string, number>();
  for (const session of sessions) lastEnd.set(session.bookId, Math.max(lastEnd.get(session.bookId) ?? 0, session.endedAt));
  let done = 0, undated = 0;
  for (const book of books) {
    if (book.isDeleted || inferredReadingStatus(book, records[book.id]) !== "completed") continue;
    const time = completionTime(book, records[book.id], lastEnd.get(book.id));
    if (time === null) undated++;
    else if (new Date(time).getFullYear() === year) done++;
  }
  return { done, undated };
}

/**
 * A frase do ritmo da meta (auditoria 08/12/2026, B20): "Falta 1 livro", no singular; em dezembro, "até o fim do ano" em vez de
 * "por mês até dezembro"; meta de outro ano, sem ritmo por mês.
 */
export function goalPaceText(goal: ReadingGoal, done: number, now: number): string {
  const { remaining, perMonth } = goalPace(goal, done, now);
  if (remaining === 0) return "Meta cumprida.";
  const missing = remaining === 1 ? "Falta 1 livro" : `Faltam ${remaining} livros`;
  if (perMonth === null) return `${missing}.`;
  if (new Date(now).getMonth() === 11) return `${missing} até o fim do ano.`;
  return `${missing}; cerca de ${String(perMonth).replace(".", ",")} por mês até dezembro.`;
}

/** Quanto falta e quantos livros por mês até 31/12, contando o mês atual. Só para o ano em curso. */
export function goalPace(goal: ReadingGoal, done: number, now: number): { remaining: number; perMonth: number | null } {
  const remaining = Math.max(0, goal.books - done), today = new Date(now);
  if (goal.year !== today.getFullYear()) return { remaining, perMonth: null };
  const months = 12 - today.getMonth();
  return { remaining, perMonth: remaining === 0 ? 0 : Math.round((remaining / months) * 10) / 10 };
}
