import {
  Flashcard,
  FlashcardChoice,
  FlashcardDeck,
  FlashcardResponse,
  FlashcardReviewEvent,
  FlashcardReviewResult,
  FlashcardScheduler,
  FlashcardSnapshot,
  FlashcardStudySession,
  MockExam,
} from "@/src/domain/types/flashcards";
import type { LookedUpWord } from "@/src/domain/study/vocabulary";

export interface FlashcardRepository {
  load(): Promise<FlashcardSnapshot>;
  save(snapshot: FlashcardSnapshot): Promise<void>;
  createDeck(deck: FlashcardDeck): Promise<void>;
  updateDeck(deck: FlashcardDeck): Promise<void>;
  removeDeck(deckId: string): Promise<void>;
  createCards(cards: Flashcard[]): Promise<void>;
  /** Importação numa gravação só, para um deck novo ou o id de um que existe; ou entra tudo, ou nada. */
  importCards(target: FlashcardDeck | string, cards: Flashcard[]): Promise<void>;
  updateCard(card: Flashcard): Promise<void>;
  removeCard(cardId: string): Promise<void>;
  recordReview(
    card: Flashcard,
    event: FlashcardReviewEvent,
  ): Promise<FlashcardReviewResult>;
  studySession(
    deckId: string,
    restart?: boolean,
  ): Promise<FlashcardStudySession>;
  /** Fila "Hoje" entre decks (ou só de um livro), retomável no mesmo dia (Estudo 2.0, fase 3). */
  todaySession(options?: { now?: number; restart?: boolean; more?: boolean; bookId?: string }): Promise<FlashcardStudySession>;
  setDailyLimit(limit: number): Promise<void>;
  /** Simulado: monta, marca, encerra e, se a pessoa pedir, traz os errados para a fila de hoje. Não grava revisão. */
  startExam(options: { deckId: string | null; count: number; minutes: number }): Promise<MockExam>;
  answerExam(examId: string, cardId: string, option: number): Promise<MockExam>;
  finishExam(examId: string): Promise<MockExam>;
  bringToToday(cardIds: string[]): Promise<number>;
  /** Troca o agendamento e refaz as datas pelo histórico; voltar devolve as datas de antes. */
  setScheduler(scheduler: FlashcardScheduler): Promise<void>;
  /** Caderno do livro: "o capítulo em uma frase"; texto vazio apaga. */
  setChapterSentence(bookId: string, chapterKey: string, text: string): Promise<void>;
  /** Vocabulário: guarda a palavra consultada; `false` quando a pessoa o desligou. */
  rememberWord(input: LookedUpWord): Promise<boolean>;
  setVocabularyPaused(paused: boolean): Promise<void>;
  forgetWords(ids: string[]): Promise<void>;
  /** Flashcard de uma palavra, com o deck do livro se ele ainda não existe, numa gravação só. */
  createWordCard(entryId: string, deck: FlashcardDeck, card: Flashcard): Promise<void>;
  answerStudy(
    sessionId: string,
    cardId: string,
    response: FlashcardResponse | FlashcardChoice,
    durationMs?: number,
  ): Promise<FlashcardStudySession>;
  advanceStudy(
    sessionId: string,
    cardId: string,
  ): Promise<FlashcardStudySession>;
}
