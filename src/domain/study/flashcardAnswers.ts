import {
  Flashcard,
  FlashcardAnswerResult,
  FlashcardChoice,
  FlashcardConfidence,
  FlashcardResponse,
  FlashcardScoringMode,
  flashcardKind,
  isSelfGradedKind,
} from "@/src/domain/types/flashcards";
import { FLASHCARD_SCORING_RULE, evaluateFlashcardAnswer } from "./flashcardScoring";

export type FlashcardRating = 1 | 2 | 3 | 4;

/** Nota da revisão espaçada a partir de acerto e confiança (mesma regra do V/F desde o início): 4/3 acerto, 1/2 erro. */
export function ratingFor(isCorrect: boolean, confidence: FlashcardConfidence): FlashcardRating {
  if (isCorrect) return confidence === "HIGH" ? 4 : 3;
  return confidence === "HIGH" ? 1 : 2;
}

/**
 * Alternativas: escolher a correta com "Tenho certeza" vale +10 e errar com certeza −10; com "Talvez", +5/−5 — a mesma regra
 * versionada do V/F (`FLASHCARD_SCORING_RULE`), sem bônus nem cronômetro.
 */
export function evaluateMultipleChoice(correctOption: number, option: number, confidence: FlashcardConfidence) {
  const isCorrect = option === correctOption;
  const rule = FLASHCARD_SCORING_RULE;
  const points = isCorrect
    ? (confidence === "HIGH" ? rule.correctHigh : rule.correctLow)
    : (confidence === "HIGH" ? rule.penaltyHigh : rule.penaltyLow);
  return { isCorrect, points };
}

/** Resposta do V/F antigo (só a escolha) ou a resposta tipada nova. */
export function normalizeResponse(response: FlashcardResponse | FlashcardChoice): FlashcardResponse {
  return typeof response === "string" ? { kind: "true-false", choice: response } : response;
}

/**
 * Avalia a resposta contra o flashcard (já na ordem de alternativas da sessão) e devolve o registro e a nota da revisão.
 * Recusa uma resposta que não combina com o tipo: o V/F só aceita XX/X/✓/✓✓; alternativas, um índice válido e a confiança;
 * pergunta e lacuna, a autoavaliação. Pergunta e lacuna não somam pontos.
 */
export function answerFlashcard(
  card: Flashcard,
  response: FlashcardResponse,
  mode: FlashcardScoringMode = "solo",
): { answer: Omit<FlashcardAnswerResult, "cardId" | "answeredAt">; rating: FlashcardRating } {
  const kind = flashcardKind(card);
  if (kind === "true-false" && response.kind === "true-false") {
    if (typeof card.isTrue !== "boolean") throw new Error("Edite este flashcard e selecione o gabarito antes de estudar.");
    const evaluation = evaluateFlashcardAnswer(card.isTrue, response.choice, mode);
    return { answer: { ...evaluation, kind: "true-false" }, rating: ratingFor(evaluation.isCorrect, evaluation.confidence) };
  }
  if (kind === "multiple-choice" && response.kind === "multiple-choice") {
    const options = card.options ?? [];
    if (!Number.isInteger(response.option) || response.option < 0 || response.option >= options.length) throw new Error("Escolha uma das alternativas.");
    if (response.confidence !== "HIGH" && response.confidence !== "LOW") throw new Error("Escolha se tem certeza ou não.");
    const result = evaluateMultipleChoice(card.correctOption!, response.option, response.confidence);
    return {
      answer: { kind: "multiple-choice", isCorrect: result.isCorrect, points: result.points, mode, option: response.option, confidence: response.confidence },
      rating: ratingFor(result.isCorrect, response.confidence),
    };
  }
  if (isSelfGradedKind(kind) && response.kind === "self") {
    if (![1, 2, 3, 4].includes(response.rating)) throw new Error("Escolha como foi lembrar.");
    return { answer: { kind: kind!, isCorrect: response.rating >= 3, points: 0, mode, rating: response.rating }, rating: response.rating };
  }
  throw new Error("Esta resposta não combina com o tipo do flashcard.");
}

/** Embaralhamento estável (mesma semente, mesma ordem), para a sessão guardar e retomar as alternativas na mesma ordem. */
export function seededOrder(seed: string, length: number): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  const next = () => {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    hash ^= hash >>> 16;
    return (hash >>> 0) / 4294967296;
  };
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Cópia do flashcard para a sessão: alternativas embaralhadas pela semente da sessão e o gabarito acompanhando. */
export function sessionCopy(card: Flashcard, seed: string): Flashcard {
  // Figura (15/12/2026): a cópia não repete a imagem, que fica só no cartão; o repositório a devolve ao entregar a sessão.
  const copy: Flashcard = JSON.parse(JSON.stringify(flashcardKind(card) === "occlusion" ? { ...card, imageUrl: null } : card));
  if (flashcardKind(copy) !== "multiple-choice" || !copy.options) return copy;
  const order = seededOrder(`${seed}:${copy.id}`, copy.options.length);
  copy.options = order.map(index => card.options![index]);
  copy.correctOption = order.indexOf(card.correctOption!);
  return copy;
}
