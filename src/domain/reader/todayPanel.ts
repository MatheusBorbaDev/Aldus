import type { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { inferredReadingStatus, type OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import type { FlashcardSnapshot } from "@/src/domain/types/flashcards";
import { isPlayableFlashcard } from "@/src/domain/types/flashcards";
import { lastReadingActivity } from "@/src/domain/library/readingShelves";
import { formatActiveTime, localDayKey } from "@/src/domain/reader/readingDiary";
import { readingStreak } from "@/src/domain/reader/readingGoal";
import type { ReadingSessionRecord } from "@/src/domain/reader/readingSession";
import { todayPlan } from "@/src/domain/study/todayQueue";

/**
 * Painel "Hoje" (plano Bitlab, Onda 3, B4; 14/12/2026). Cada número vem de um registro do aparelho: sessões medidas, flashcards e
 * biblioteca. `undefined` = não deu para ler; `null` = nunca medido; zero = medido e deu zero. Páginas por dia não entram: as sessões
 * não guardam páginas, e nada é estimado a partir do tempo.
 */
export interface TodayInput {
  sessions: ReadingSessionRecord[] | undefined;
  /** `null`: a conta não usa flashcards. */
  flashcards: FlashcardSnapshot | null | undefined;
  books: LibraryBook[];
  organization: OrganizationRecords;
  now: number;
}

export interface TodayPanel {
  streak: number | null | undefined;
  secondsToday: number | null | undefined;
  /** `null`: sem flashcards na conta, ou nenhum pronto para revisar. */
  reviews: { due: number; done: number } | null | undefined;
  reading: LibraryBook[];
}

export function todayPanel({ sessions, flashcards, books, organization, now }: TodayInput): TodayPanel {
  const today = localDayKey(now);
  const measured = sessions && sessions.length > 0;
  const reading = books.filter(book => inferredReadingStatus(book, organization[book.id]) === "reading")
    .sort((a, b) => lastReadingActivity(b) - lastReadingActivity(a) || a.id.localeCompare(b.id));
  let reviews: TodayPanel["reviews"] = flashcards === undefined ? undefined : null;
  if (flashcards && flashcards.cards.some(isPlayableFlashcard)) {
    const plan = todayPlan(flashcards, now);
    reviews = { due: plan.due.length, done: plan.reviewed };
  }
  return {
    streak: sessions === undefined ? undefined : measured ? readingStreak(sessions, now) : null,
    secondsToday: sessions === undefined ? undefined
      : measured ? sessions.filter(session => localDayKey(session.startedAt) === today).reduce((total, session) => total + session.activeSeconds, 0) : null,
    reviews, reading,
  };
}

export interface TodayRow { id: "streak" | "time" | "reviews"; title: string; description: string; href: string }

const UNREAD = "Não foi possível ler este dado no aparelho agora.";
const UNMEASURED = "Aparece depois que você lê um livro no Aldus.";

/** As linhas do painel, em português. `hideCounts` segue "Ocultar porcentagem e páginas", como no Diário. */
export function todayRows(panel: TodayPanel, hideCounts: boolean): TodayRow[] {
  const { streak, secondsToday, reviews } = panel;
  const rows: TodayRow[] = [];
  rows.push({ id: "time", href: "/stats", ...(
    secondsToday === undefined ? { title: "Tempo de hoje indisponível", description: UNREAD }
    : secondsToday === null ? { title: "Tempo de leitura ainda não medido", description: UNMEASURED }
    : secondsToday === 0 ? { title: "Nenhuma leitura medida hoje", description: "Só conta o tempo com o livro aberto e em uso." }
    : hideCounts ? { title: "Você leu hoje", description: "Os minutos estão ocultos nos seus ajustes de leitura." }
    : { title: `${formatActiveTime(secondsToday)} de leitura hoje`, description: "Tempo com o livro aberto e em uso." }) });
  rows.push({ id: "streak", href: "/diary", ...(
    streak === undefined ? { title: "Sequência indisponível", description: UNREAD }
    : streak === null ? { title: "Sequência ainda não medida", description: UNMEASURED }
    : streak === 0 ? { title: "Nenhuma sequência agora", description: "Dias seguidos com leitura medida." }
    : { title: streak === 1 ? "1 dia seguido de leitura" : `${streak} dias seguidos de leitura`, description: secondsToday ? "Com a leitura de hoje." : "Contados até ontem." }) });
  if (reviews === undefined) rows.push({ id: "reviews", href: "/study", title: "Revisões indisponíveis", description: UNREAD });
  else if (reviews) {
    const done = reviews.done === 0 ? "Nenhuma revisão feita hoje." : reviews.done === 1 ? "1 revisão feita hoje." : `${reviews.done} revisões feitas hoje.`;
    rows.push(reviews.due === 0 ? { id: "reviews", href: "/study", title: "Nenhuma revisão vence hoje", description: done }
      : { id: "reviews", href: "/study/today", title: `${reviews.due} ${reviews.due === 1 ? "flashcard vence" : "flashcards vencem"} hoje`, description: done });
  }
  return rows;
}
