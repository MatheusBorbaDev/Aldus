import { Flashcard, FlashcardReviewEvent, FlashcardSnapshot, FlashcardStudySession, isPlayableFlashcard } from "@/src/domain/types/flashcards";

/**
 * "Hoje" (Estudo 2.0, fase 3, 07/12/2026). Uma fila só com o que vence hoje em todos os decks, um limite diário que você ajusta,
 * e o porquê de cada flashcard voltar. Funções puras; o repositório grava a sessão. Nada é estimado sem medida: o tempo previsto
 * só aparece depois de revisões cronometradas e a contagem vem do que está gravado no aparelho.
 */

/** Sessão da fila de hoje; as sessões por livro usam `@livro:<id>`. Não colide com os decks, cujos ids começam por "deck-". */
export const TODAY_SESSION_DECK = "@hoje";
export const bookSessionDeck = (bookId: string) => `@livro:${bookId}`;
export const DAILY_LIMIT_OPTIONS = [10, 20, 30, 50, 100] as const;
export const DEFAULT_DAILY_LIMIT = 20;
/** Uma sessão de "revisar mais" ou de um livro não passa disto, para a sessão gravada não crescer sem fim. */
export const MAX_SESSION_CARDS = 200;

const DAY = 86_400_000;

/** Início do dia local de `now`. */
export function startOfLocalDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Início do dia seguinte (local), robusto a horário de verão. */
export function startOfNextLocalDay(now: number): number {
  const date = new Date(startOfLocalDay(now) + DAY + 3_600_000 * 3);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function localDayKey(now: number): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function validDailyLimit(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1000 ? value : DEFAULT_DAILY_LIMIT;
}

/** Flashcards de um livro: a origem aponta para ele, ou o deck está ligado a ele (decks "Grifos: <livro>" e "Gerar do livro"). */
export function cardBelongsToBook(card: Flashcard, bookId: string, bookDecks: ReadonlySet<string>): boolean {
  return card.source?.bookId === bookId || bookDecks.has(card.deckId);
}

export function bookDeckIds(snapshot: Pick<FlashcardSnapshot, "decks">, bookId: string): Set<string> {
  return new Set(snapshot.decks.filter((deck) => deck.bookIds.includes(bookId)).map((deck) => deck.id));
}

/**
 * Prontos (aprovados e completos), de decks que existem, que vencem até o fim de hoje: os mais atrasados primeiro; empate pela
 * ordem dos decks e pela criação. "Hoje" vale o dia inteiro: um flashcard que vence às 18h já entra de manhã.
 */
export function dueToday(snapshot: Pick<FlashcardSnapshot, "decks" | "cards">, now: number, bookId?: string): Flashcard[] {
  const order = new Map(snapshot.decks.map((deck, index) => [deck.id, index]));
  const end = startOfNextLocalDay(now);
  const bookDecks = bookId ? bookDeckIds(snapshot, bookId) : null;
  return snapshot.cards
    .filter((card) => order.has(card.deckId) && isPlayableFlashcard(card) && card.dueAt < end && (!bookDecks || cardBelongsToBook(card, bookId!, bookDecks)))
    .sort((a, b) => a.dueAt - b.dueAt || order.get(a.deckId)! - order.get(b.deckId)! || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export function reviewsToday(reviews: FlashcardReviewEvent[], now: number): number {
  const start = startOfLocalDay(now), end = startOfNextLocalDay(now);
  return reviews.filter((review) => review.reviewedAt >= start && review.reviewedAt < end).length;
}

export interface TodayPlan {
  /** Tudo o que vence hoje, na ordem da fila. */
  due: Flashcard[];
  /** Revisões gravadas hoje, em qualquer deck. */
  reviewed: number;
  limit: number;
  /** Quantos cabem ainda no limite de hoje. */
  allowance: number;
}

export function todayPlan(snapshot: FlashcardSnapshot, now: number): TodayPlan {
  const limit = validDailyLimit(snapshot.dailyLimit);
  const reviewed = reviewsToday(snapshot.reviews, now);
  return { due: dueToday(snapshot, now), reviewed, limit, allowance: Math.max(0, limit - reviewed) };
}

/** Os flashcards da próxima sessão de hoje: até o limite, ou os que restam quando você pede para revisar mais. */
export function todaySessionCards(plan: TodayPlan, more: boolean): Flashcard[] {
  return plan.due.slice(0, more ? MAX_SESSION_CARDS : Math.min(plan.allowance, MAX_SESSION_CARDS));
}

/** A sessão gravada ainda vale: é de hoje (as de outro dia são refeitas; as respostas delas já estão nas revisões). */
export function isCurrentSession(session: FlashcardStudySession | undefined, now: number): session is FlashcardStudySession {
  return !!session && session.dayKey === localDayKey(now);
}

const ON_WEEKDAY = ["no domingo", "na segunda", "na terça", "na quarta", "na quinta", "na sexta", "no sábado"];

/** "hoje", "ontem", "na terça" (até 6 dias) ou "em 3/12". */
export function relativeDay(at: number, now: number): string {
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / DAY);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  const date = new Date(at);
  if (days < 7) return ON_WEEKDAY[date.getDay()];
  return `em ${date.getDate()}/${date.getMonth() + 1}`;
}

/**
 * Por que o flashcard volta hoje, a partir da última revisão gravada dele. Sem revisão: é novo. Nada é suposto além disso.
 */
export function reviewReason(cardId: string, reviews: FlashcardReviewEvent[], now: number): string {
  let last: FlashcardReviewEvent | null = null;
  for (const review of reviews) if (review.cardId === cardId && review.reviewedAt <= now && (!last || review.reviewedAt > last.reviewedAt)) last = review;
  if (!last) return "Primeira revisão";
  const when = relativeDay(last.reviewedAt, now);
  // Nota 1: errou com certeza ou "Não lembrei"; nota 2: errou no "Talvez" ou "Lembrei em parte".
  if (last.rating === 1) return `Volta hoje porque você errou ${when}`;
  if (last.rating === 2) return `Volta hoje porque você ficou em dúvida ${when}`;
  return `Revisão espaçada: a última foi ${when}`;
}

/** Tempos medidos que entram na estimativa: de 1 s a 5 min (acima disso, o aparelho provavelmente ficou parado). */
const MEASURED_MIN = 1_000, MEASURED_MAX = 300_000;
export const MIN_MEASURED_REVIEWS = 10;

/**
 * Tempo previsto para `count` flashcards: mediana das últimas 30 revisões cronometradas vezes `count`, só com pelo menos 10
 * medidas. `null` quando não há medida suficiente (as revisões antigas foram gravadas com 0 ms, que não é medida).
 */
export function estimateMinutes(reviews: FlashcardReviewEvent[], count: number): number | null {
  if (count <= 0) return null;
  const measured = reviews
    .filter((review) => Number.isFinite(review.durationMs) && review.durationMs >= MEASURED_MIN && review.durationMs <= MEASURED_MAX)
    .sort((a, b) => b.reviewedAt - a.reviewedAt)
    .slice(0, 30)
    .map((review) => review.durationMs)
    .sort((a, b) => a - b);
  if (measured.length < MIN_MEASURED_REVIEWS) return null;
  const middle = Math.floor(measured.length / 2);
  const median = measured.length % 2 ? measured[middle] : (measured[middle - 1] + measured[middle]) / 2;
  return (median * count) / 60_000;
}

export function estimateLabel(minutes: number | null): string | null {
  if (minutes === null) return null;
  return minutes < 1 ? "menos de 1 min" : `cerca de ${Math.round(minutes)} min`;
}
