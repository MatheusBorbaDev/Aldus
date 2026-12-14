import { dueToday, startOfNextLocalDay } from "@/src/domain/study/todayQueue";
import { fsrsDueAt } from "@/src/domain/study/fsrs";
import { Flashcard, FlashcardReviewEvent, FlashcardScheduler, FlashcardSnapshot } from "@/src/domain/types/flashcards";

/**
 * Escolha do agendamento (Estudo 2.0, fase 7). O padrão (SM-2) e o FSRS saem do mesmo histórico: os campos do SM-2 continuam
 * atualizados a cada revisão mesmo com o FSRS ligado, e só a data (`dueAt`) muda de dono.
 */
export const schedulerOf = (snapshot: Pick<FlashcardSnapshot, "scheduler">): FlashcardScheduler => (snapshot.scheduler === "fsrs" ? "fsrs" : "sm2");

const DAY = 86_400_000;

function historyByCard(reviews: FlashcardReviewEvent[]): Map<string, FlashcardReviewEvent[]> {
  const history = new Map<string, FlashcardReviewEvent[]>();
  for (const review of reviews) {
    const list = history.get(review.cardId);
    if (list) list.push(review); else history.set(review.cardId, [review]);
  }
  return history;
}

/** Os flashcards com a data do agendamento pedido. Sem revisão gravada, a data fica como está. */
export function rescheduled(cards: Flashcard[], reviews: FlashcardReviewEvent[], scheduler: FlashcardScheduler): Flashcard[] {
  const history = historyByCard(reviews);
  return cards.map((card) => {
    const events = history.get(card.id);
    if (!events) return card;
    const dueAt = scheduler === "fsrs" ? fsrsDueAt(events)! : Math.max(...events.map((event) => event.reviewedAt)) + card.interval * DAY;
    return dueAt === card.dueAt ? card : { ...card, dueAt };
  });
}

export interface SchedulerComparison {
  /** Flashcards já revistos, os únicos em que os dois podem diferir. */
  reviewed: number;
  week: Record<FlashcardScheduler, number>;
  month: Record<FlashcardScheduler, number>;
}

/** Quantos flashcards prontos vencem até 7 e 30 dias em cada agendamento, com o histórico de agora. Não prevê acertos futuros. */
export function compareSchedulers(snapshot: FlashcardSnapshot, now: number): SchedulerComparison {
  const ids = new Set(snapshot.reviews.map((review) => review.cardId));
  const within = (scheduler: FlashcardScheduler, days: number) =>
    dueToday({ decks: snapshot.decks, cards: rescheduled(snapshot.cards, snapshot.reviews, scheduler) }, startOfNextLocalDay(now) - 1 + (days - 1) * DAY).length;
  return {
    reviewed: snapshot.cards.filter((card) => ids.has(card.id)).length,
    week: { sm2: within("sm2", 7), fsrs: within("fsrs", 7) },
    month: { sm2: within("sm2", 30), fsrs: within("fsrs", 30) },
  };
}
