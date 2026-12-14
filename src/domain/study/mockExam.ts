import { sessionCopy, seededOrder } from "@/src/domain/study/flashcardAnswers";
import { Flashcard, FlashcardSnapshot, MockExam, flashcardKind, isPlayableFlashcard } from "@/src/domain/types/flashcards";

/**
 * Simulado (Estudo 2.0, fase 9, 14/12/2026): uma prova com os flashcards que têm gabarito (alternativas e V/F). A correção só
 * aparece no fim, o tempo é opcional e o resultado fica só para quem fez. Não mexe nas revisões: errar aqui só traz o flashcard
 * de volta para hoje se a pessoa pedir.
 */
export const EXAM_COUNTS = [5, 10, 20, 40] as const;
/** Minutos por questão; 0 = sem tempo. */
export const EXAM_MINUTES = [0, 1, 2, 3] as const;
export const EXAM_MAX = 40;

export const TRUE_FALSE_OPTIONS = ["Verdadeiro", "Falso"];
export const examOptions = (card: Flashcard): string[] => (flashcardKind(card) === "multiple-choice" ? card.options ?? [] : TRUE_FALSE_OPTIONS);
export const examCorrectOption = (card: Flashcard): number => (flashcardKind(card) === "multiple-choice" ? card.correctOption! : card.isTrue ? 0 : 1);

/** Pronto e com gabarito: alternativas ou V/F. */
export function isExamCard(card: Flashcard): boolean {
  const kind = flashcardKind(card);
  return (kind === "multiple-choice" || kind === "true-false") && isPlayableFlashcard(card);
}

/** As questões possíveis, de um deck ou de todos. */
export function examCards(snapshot: Pick<FlashcardSnapshot, "decks" | "cards">, deckId: string | null): Flashcard[] {
  const decks = new Set(snapshot.decks.map((deck) => deck.id));
  return snapshot.cards.filter((card) => decks.has(card.deckId) && (!deckId || card.deckId === deckId) && isExamCard(card));
}

export function buildExam(snapshot: Pick<FlashcardSnapshot, "decks" | "cards">, options: { deckId: string | null; count: number; minutes: number }, id: string, now: number): MockExam {
  const pool = examCards(snapshot, options.deckId);
  if (!pool.length) throw new Error("Não há questões com gabarito para este simulado.");
  const count = Math.min(pool.length, Math.max(1, Math.min(EXAM_MAX, Math.floor(options.count) || 1)));
  const cards = seededOrder(id, pool.length).slice(0, count).map((index) => sessionCopy(pool[index], id));
  return {
    id, title: options.deckId ? snapshot.decks.find((deck) => deck.id === options.deckId)!.title : "Todos os decks",
    cards, answers: {}, startedAt: now, deadline: options.minutes > 0 ? now + options.minutes * 60_000 * cards.length : null, finishedAt: null,
  };
}

export const examExpired = (exam: MockExam, now: number) => exam.finishedAt === null && exam.deadline !== null && now >= exam.deadline;

/** Marca ou troca a resposta. Depois do fim ou do tempo, nada muda. */
export function withExamAnswer(exam: MockExam, cardId: string, option: number, now: number): MockExam {
  const card = exam.cards.find((item) => item.id === cardId);
  if (exam.finishedAt !== null || examExpired(exam, now) || !card) return exam;
  if (!Number.isInteger(option) || option < 0 || option >= examOptions(card).length) throw new Error("Escolha uma das alternativas.");
  return { ...exam, answers: { ...exam.answers, [cardId]: option } };
}

/** Encerra; com o tempo esgotado, o fim é o do relógio da prova, não o de quando o app foi reaberto. */
export const finishedExam = (exam: MockExam, now: number): MockExam =>
  exam.finishedAt !== null ? exam : { ...exam, finishedAt: exam.deadline !== null ? Math.min(now, exam.deadline) : now };

export interface ExamResult { total: number; correct: number; wrong: number; blank: number; seconds: number; missed: string[] }

export function examResult(exam: MockExam): ExamResult {
  let correct = 0, blank = 0;
  const missed: string[] = [];
  for (const card of exam.cards) {
    const answer = exam.answers[card.id];
    if (answer === undefined) blank++;
    if (answer === examCorrectOption(card)) correct++; else missed.push(card.id);
  }
  const total = exam.cards.length;
  return { total, correct, blank, wrong: total - correct - blank, seconds: Math.max(0, Math.round(((exam.finishedAt ?? exam.startedAt) - exam.startedAt) / 1000)), missed };
}

/** "12:05" ou "1:02:05". */
export function clock(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds)), h = Math.floor(value / 3600), m = Math.floor((value % 3600) / 60), s = value % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
