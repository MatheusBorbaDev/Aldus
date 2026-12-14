import type { FlashcardReviewEvent } from "@/src/domain/types/flashcards";
import { startOfLocalDay } from "@/src/domain/study/todayQueue";

/**
 * Agendamento FSRS-5 (Estudo 2.0, fase 7, 14/12/2026), escrito a partir da descrição pública do algoritmo
 * (github.com/open-spaced-repetition/awesome-fsrs, "The Algorithm"), com os pesos padrão publicados: nada é treinado com os dados de
 * quem lê. A memória de um flashcard não é gravada: sai do histórico de revisões, que já existe, então trocar de agendamento e
 * voltar não perde nada. Funções puras.
 */
export interface FsrsMemory {
  /** Dias até a chance de lembrar cair para 90%. */
  stability: number;
  /** 1 (fácil) a 10 (difícil). */
  difficulty: number;
}

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621] as const;
const DECAY = -0.5, FACTOR = 19 / 81;
const DAY = 86_400_000;
export const FSRS_RETENTION = 0.9;
/** Teto do intervalo: dez anos. */
export const FSRS_MAX_INTERVAL = 3650;
const MIN_STABILITY = 0.01, MAX_STABILITY = 36_500;

type Grade = 1 | 2 | 3 | 4;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const initialDifficulty = (grade: Grade) => W[4] - Math.exp(W[5] * (grade - 1)) + 1;

/** Chance de lembrar depois de `days` dias. */
export const retrievability = (days: number, stability: number) => Math.pow(1 + (FACTOR * days) / stability, DECAY);

/**
 * No Aldus as notas 1 e 2 são erro (com certeza ou em dúvida; "Não lembrei" ou "Lembrei em parte") e voltam amanhã. No FSRS a nota
 * 2 é um acerto difícil: aqui ela entra como erro, para os dois agendamentos contarem a mesma coisa.
 */
export const fsrsGrade = (rating: Grade): Grade => (rating <= 2 ? 1 : rating);

/** Memória depois de uma revisão; `days` são os dias inteiros desde a anterior (0 = no mesmo dia). */
export function nextMemory(memory: FsrsMemory | null, rating: Grade, days: number): FsrsMemory {
  const grade = fsrsGrade(rating);
  if (!memory) return { stability: W[grade - 1], difficulty: clamp(initialDifficulty(grade), 1, 10) };
  const { stability: s, difficulty: d } = memory;
  const damped = d - W[6] * (grade - 3) * ((10 - d) / 9);
  const difficulty = clamp(W[7] * initialDifficulty(4) + (1 - W[7]) * damped, 1, 10);
  let stability: number;
  if (days < 1) stability = s * Math.exp(W[17] * (grade - 3 + W[18]));
  else {
    const r = retrievability(days, s);
    if (grade === 1) stability = Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
    else stability = s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (grade === 4 ? W[16] : 1));
  }
  return { stability: clamp(stability, MIN_STABILITY, MAX_STABILITY), difficulty };
}

/** Dias até a próxima revisão; com 90% de retenção, é a própria estabilidade. */
export function fsrsInterval(memory: FsrsMemory, retention = FSRS_RETENTION): number {
  return clamp(Math.round((memory.stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1)), 1, FSRS_MAX_INTERVAL);
}

const calendarDays = (from: number, to: number) => Math.max(0, Math.round((startOfLocalDay(to) - startOfLocalDay(from)) / DAY));

/** A próxima data pelo FSRS, refazendo o histórico do flashcard; `null` sem revisão. Errar volta em um dia, como no padrão. */
export function fsrsDueAt(history: readonly Pick<FlashcardReviewEvent, "rating" | "reviewedAt">[]): number | null {
  if (!history.length) return null;
  const events = [...history].sort((a, b) => a.reviewedAt - b.reviewedAt);
  let memory: FsrsMemory | null = null, previous = events[0].reviewedAt;
  for (const event of events) {
    memory = nextMemory(memory, event.rating, calendarDays(previous, event.reviewedAt));
    previous = event.reviewedAt;
  }
  const last = events[events.length - 1];
  return last.reviewedAt + (last.rating <= 2 ? 1 : fsrsInterval(memory!)) * DAY;
}
