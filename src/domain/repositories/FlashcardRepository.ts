import {
  Flashcard,
  FlashcardChoice,
  FlashcardDeck,
  FlashcardResponse,
  FlashcardReviewEvent,
  FlashcardReviewResult,
  FlashcardSnapshot,
  FlashcardStudySession,
} from "@/src/domain/types/flashcards";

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
  /** Caderno do livro: "o capítulo em uma frase"; texto vazio apaga. */
  setChapterSentence(bookId: string, chapterKey: string, text: string): Promise<void>;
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
