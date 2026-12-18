import { flashcardStorage } from "./flashcardStorage";
import { FlashcardRepository } from "@/src/domain/repositories/FlashcardRepository";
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
  flashcardKind,
  isPlayableFlashcard,
} from "@/src/domain/types/flashcards";
import { computeFlashcardSrs } from "@/src/domain/study/flashcardSrs";
import { fsrsDueAt } from "@/src/domain/study/fsrs";
import { buildExam, examExpired, finishedExam, withExamAnswer } from "@/src/domain/study/mockExam";
import { rescheduled, schedulerOf } from "@/src/domain/study/scheduler";
import { FLASHCARD_SCORING_VERSION } from "@/src/domain/study/flashcardScoring";
import { answerFlashcard, normalizeResponse, sessionCopy } from "@/src/domain/study/flashcardAnswers";
import { withChapterSentence } from "@/src/domain/study/bookNotebook";
import { LookedUpWord, withLookedUpWord } from "@/src/domain/study/vocabulary";
import { EntityBook, EntityDraft, EntityPassageInput, entityDraftError, isBookEntity, withEditedEntity, withEntityPassage, withNewEntity, withoutEntity, withoutEntityPassage } from "@/src/domain/study/bookEntities";
import { MAX_SESSION_CARDS, TODAY_SESSION_DECK, bookSessionDeck, dueToday, isCurrentSession, localDayKey, startOfNextLocalDay, todayPlan, todaySessionCards, validDailyLimit } from "@/src/domain/study/todayQueue";

export const FLASHCARD_STORAGE_KEY = "@kindle/flashcards.v1";
/** Gravação feita pela pessoa no Estudo de uma conta: a sincronização entre aparelhos (fase 6) agenda uma rodada. */
export const studyWrites = new class {
  private listeners = new Set<() => void>();
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  notify() { for (const listener of this.listeners) { try { listener(); } catch { /* quem ouve não desfaz a gravação */ } } }
};
const emptySnapshot = (): FlashcardSnapshot => ({
  version: 1,
  decks: [],
  cards: [],
  reviews: [],
});
/** O V/F sempre teve título obrigatório; os tipos novos (07/12/2026) podem ficar sem e não ganham "Flashcard" de enfeite. */
const defaultTitle = (card: Flashcard) =>
  card.title ?? (flashcardKind(card) === "true-false" ? card.source.chapterTitle || "Flashcard" : undefined);
const id = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
/** Tempo medido na tela entre mostrar o flashcard e responder; o que não é número vira 0 (sem medida). */
const measuredDuration = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.round(value), 86_400_000) : 0;

/**
 * Flashcard apagado (auditoria 08/12/2026, M29): a sessão não concluída que o mostraria sai, e a próxima começa do zero; a concluída
 * fica como resultado. As revisões já feitas continuam no histórico.
 */
/**
 * A cópia da sessão não guarda a imagem da figura (15/12/2026, `sessionCopy`): ela vem do cartão ao entregar a sessão, para cada
 * figura ficar uma vez só no estudo deste aparelho, que é regravado a cada resposta.
 */
function withFigureImages(session: FlashcardStudySession, cards: readonly Flashcard[]): FlashcardStudySession {
  if (!session.cards.some((card) => card.kind === "occlusion")) return session;
  const images = new Map(cards.filter((card) => card.kind === "occlusion").map((card) => [card.id, card.imageUrl ?? null]));
  return { ...session, cards: session.cards.map((card) => (card.kind === "occlusion" ? { ...card, imageUrl: images.get(card.id) ?? card.imageUrl ?? null } : card)) };
}

function withoutRemovedCards(sessions: FlashcardStudySession[] | undefined, removed: ReadonlySet<string>) {
  return sessions?.filter((session) => session.completed || !session.cards.some((card) => removed.has(card.id)));
}

/**
 * Flashcard editado com uma sessão em andamento (auditoria 08/12/2026, B37): onde ele ainda não foi respondido, a cópia da sessão
 * passa a ser a versão nova, com as alternativas embaralhadas de novo pela mesma semente. Antes a sessão retomada corrigia pelo
 * gabarito antigo e a resposta certa pela versão nova contava como erro no agendamento. Respostas já dadas ficam como foram. Se a
 * edição deixou o flashcard incompleto, a sessão sai, como quando ele é removido.
 */
function withEditedCard(sessions: FlashcardStudySession[] | undefined, card: Flashcard) {
  if (!isPlayableFlashcard(card)) return withoutRemovedCards(sessions, new Set([card.id]));
  return sessions?.map((session) => {
    const at = session.cards.findIndex((item) => item.id === card.id);
    if (session.completed || at < session.index || at < 0) return session;
    const cards = [...session.cards]; cards[at] = sessionCopy(card, session.id);
    return { ...session, cards };
  });
}

/** Com o FSRS ligado, a data da próxima revisão vem dele; os campos do SM-2 seguem atualizados, para dar para voltar. */
function applyScheduler(snapshot: FlashcardSnapshot, card: Flashcard) {
  if (schedulerOf(snapshot) === "fsrs") card.dueAt = fsrsDueAt(snapshot.reviews.filter((review) => review.cardId === card.id)) ?? card.dueAt;
}

function appendCards(snapshot: FlashcardSnapshot, cards: Flashcard[]) {
  const ids = new Set(snapshot.cards.map((card) => card.id));
  const normalized = cards
    .filter((card) => {
      if (ids.has(card.id)) return false;
      ids.add(card.id);
      return true;
    })
    .map((card) => ({
      ...card,
      statement: card.statement ?? card.front,
      explanation: card.explanation ?? card.back,
      title: defaultTitle(card),
      front: card.front || card.statement || "",
      back: card.back || card.explanation || "",
    }));
  snapshot.cards.push(...normalized);
}

export class LocalFlashcardRepository implements FlashcardRepository {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly storage = flashcardStorage,
    private readonly storageKey = FLASHCARD_STORAGE_KEY,
    /** Só o Estudo de uma conta avisa; o local sem conta não sincroniza. */
    private readonly announce = false,
  ) {}
  private async readSnapshot(): Promise<FlashcardSnapshot> {
    const raw = await this.storage.getItem(this.storageKey);
    if (!raw) return emptySnapshot();
    const parsed = JSON.parse(raw) as FlashcardSnapshot;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.decks) ||
      !Array.isArray(parsed.cards) ||
      !Array.isArray(parsed.reviews) ||
      (parsed.sessions !== undefined && !Array.isArray(parsed.sessions))
    )
      throw new Error("Dados de estudo inválidos.");
    return parsed;
  }
  async load(): Promise<FlashcardSnapshot> {
    await this.queue.catch(() => undefined);
    return this.readSnapshot();
  }
  async save(snapshot: FlashcardSnapshot): Promise<void> {
    const job = this.queue
      .catch(() => undefined)
      .then(() =>
        this.storage.setItem(this.storageKey, JSON.stringify(snapshot)),
      );
    this.queue = job;
    await job;
    if (this.announce) studyWrites.notify();
  }
  private async mutate(
    mutator: (snapshot: FlashcardSnapshot) => void | false,
    silent = false,
  ): Promise<void> {
    let wrote = false;
    const job = this.queue
      .catch(() => undefined)
      .then(async () => {
        const snapshot = await this.readSnapshot();
        if (mutator(snapshot) === false) return;
        await this.storage.setItem(this.storageKey, JSON.stringify(snapshot));
        wrote = true;
      });
    this.queue = job;
    await job;
    if (wrote && this.announce && !silent) studyWrites.notify();
  }
  /**
   * O que chegou de outro aparelho (fase 6), numa gravação só e sem avisar a sincronização (senão ela se chamaria de novo). Flashcard
   * apagado ou editado lá acerta a sessão em andamento como quando é feito aqui; deck apagado leva a sessão dele.
   */
  async applySync<T extends { changed: boolean; removedCards: ReadonlySet<string>; editedCards: readonly Flashcard[]; removedDecks: ReadonlySet<string> }>(
    merge: (snapshot: FlashcardSnapshot) => T,
  ): Promise<T> {
    let result!: T;
    await this.mutate((snapshot) => {
      result = merge(snapshot);
      if (!result.changed) return false;
      if (result.removedCards.size) snapshot.sessions = withoutRemovedCards(snapshot.sessions, new Set(result.removedCards));
      for (const card of result.editedCards) snapshot.sessions = withEditedCard(snapshot.sessions, card);
      if (result.removedDecks.size) snapshot.sessions = snapshot.sessions?.filter((session) => !result.removedDecks.has(session.deckId));
    }, true);
    return result;
  }
  async createDeck(deck: FlashcardDeck) {
    await this.mutate((snapshot) => {
      snapshot.decks = [deck, ...snapshot.decks];
    });
  }
  async updateDeck(deck: FlashcardDeck) {
    await this.mutate((snapshot) => {
      snapshot.decks = snapshot.decks.map((value) =>
        value.id === deck.id ? deck : value,
      );
    });
  }
  async removeDeck(deckId: string) {
    await this.mutate((snapshot) => {
      const removed = new Set(snapshot.cards.filter((card) => card.deckId === deckId).map((card) => card.id));
      snapshot.decks = snapshot.decks.filter((deck) => deck.id !== deckId);
      snapshot.cards = snapshot.cards.filter((card) => card.deckId !== deckId);
      snapshot.sessions = withoutRemovedCards(snapshot.sessions, removed)?.filter((session) => session.deckId !== deckId);
    });
  }
  async createCards(cards: Flashcard[]) {
    await this.mutate((snapshot) => appendCards(snapshot, cards));
  }
  async importCards(target: FlashcardDeck | string, cards: Flashcard[]) {
    await this.mutate((snapshot) => {
      if (typeof target !== "string") snapshot.decks = [target, ...snapshot.decks];
      else if (!snapshot.decks.some((deck) => deck.id === target)) throw new Error("Este deck não existe mais neste aparelho.");
      appendCards(snapshot, cards);
    });
  }
  async updateCard(card: Flashcard) {
    const normalized: Flashcard = {
      ...card,
      statement: card.statement ?? card.front,
      explanation: card.explanation ?? card.back,
      title: defaultTitle(card),
      front: card.front || card.statement || "",
      back: card.back || card.explanation || "",
    };
    await this.mutate((snapshot) => {
      snapshot.cards = snapshot.cards.map((value) =>
        value.id === normalized.id ? normalized : value,
      );
      snapshot.sessions = withEditedCard(snapshot.sessions, normalized);
    });
  }
  async removeCard(cardId: string) {
    await this.mutate((snapshot) => {
      snapshot.cards = snapshot.cards.filter((card) => card.id !== cardId);
      snapshot.sessions = withoutRemovedCards(snapshot.sessions, new Set([cardId]));
    });
  }
  async studySession(
    deckId: string,
    restart = false,
  ): Promise<FlashcardStudySession> {
    let result!: FlashcardStudySession;
    let liveCards: readonly Flashcard[] = [];
    await this.mutate((snapshot) => {
      liveCards = snapshot.cards;
      const sessions = (snapshot.sessions ??= []);
      const existing = sessions.find((s) => s.deckId === deckId);
      if (existing && !restart) {
        result = existing;
        return;
      }
      if (!snapshot.decks.some((d) => d.id === deckId))
        throw new Error("Deck não encontrado.");
      const cards = snapshot.cards.filter(
        (c) => c.deckId === deckId && isPlayableFlashcard(c),
      );
      if (!cards.length)
        throw new Error(
          "Este deck não tem flashcards completos. Cadastre um flashcard ou complete os que estão marcados como incompletos.",
        );
      const sessionId = id("session");
      result = {
        id: sessionId,
        deckId,
        // Cópia congelada: alternativas embaralhadas uma vez e guardadas, para retomar na mesma ordem.
        cards: cards.map((card) => sessionCopy(card, sessionId)),
        index: 0,
        answers: [],
        score: 0,
        completed: false,
        scoringVersion: FLASHCARD_SCORING_VERSION,
        createdAt: Date.now(),
      };
      snapshot.sessions = [
        ...sessions.filter((s) => s.deckId !== deckId),
        result,
      ];
    });
    return withFigureImages(result, liveCards);
  }
  /**
   * "Hoje" (Estudo 2.0, fase 3): fila única com o que vence hoje em todos os decks, até o limite diário; `more` monta outra com
   * os que ainda vencem hoje, além do limite, porque você pediu. Com `bookId`, só os flashcards desse livro (sem limite: é um
   * pedido explícito no Caderno). A sessão do dia é retomada; a de outro dia é refeita, pois as respostas já viraram revisões.
   */
  async todaySession(options: { now?: number; restart?: boolean; more?: boolean; bookId?: string } = {}): Promise<FlashcardStudySession> {
    const now = options.now ?? Date.now();
    const deckId = options.bookId ? bookSessionDeck(options.bookId) : TODAY_SESSION_DECK;
    let result!: FlashcardStudySession;
    let liveCards: readonly Flashcard[] = [];
    await this.mutate((snapshot) => {
      liveCards = snapshot.cards;
      const sessions = (snapshot.sessions ??= []);
      const existing = sessions.find((s) => s.deckId === deckId);
      if (isCurrentSession(existing, now) && !options.restart && !options.more) {
        result = existing;
        return;
      }
      const cards = options.bookId
        ? dueToday(snapshot, now, options.bookId).slice(0, MAX_SESSION_CARDS)
        : todaySessionCards(todayPlan(snapshot, now), !!options.more);
      if (!cards.length)
        throw new Error(options.bookId ? "Nada deste livro para revisar hoje." : "Nada para revisar hoje dentro do limite diário.");
      const sessionId = id("session");
      result = {
        id: sessionId,
        deckId,
        cards: cards.map((card) => sessionCopy(card, sessionId)),
        index: 0,
        answers: [],
        score: 0,
        completed: false,
        scoringVersion: FLASHCARD_SCORING_VERSION,
        createdAt: now,
        dayKey: localDayKey(now),
      };
      snapshot.sessions = [...sessions.filter((s) => s.deckId !== deckId), result];
    });
    return withFigureImages(result, liveCards);
  }
  /** Caderno do livro: grava "o capítulo em uma frase"; texto vazio apaga. */
  async setChapterSentence(bookId: string, chapterKey: string, text: string) {
    const now = Date.now();
    withChapterSentence([], bookId, chapterKey, text, now); // valida antes de abrir a fila de gravação
    await this.mutate((snapshot) => {
      const next = withChapterSentence(snapshot.chapterSentences, bookId, chapterKey, text, now);
      if (next.length) snapshot.chapterSentences = next;
      else delete snapshot.chapterSentences;
    });
  }
  async rememberWord(input: LookedUpWord): Promise<boolean> {
    let kept = false;
    await this.mutate((snapshot) => {
      if (snapshot.vocabularyPaused) return;
      snapshot.vocabulary = withLookedUpWord(snapshot.vocabulary, input, id("word"), Date.now());
      kept = true;
    });
    return kept;
  }
  async setVocabularyPaused(paused: boolean) {
    await this.mutate((snapshot) => {
      if (paused) snapshot.vocabularyPaused = true;
      else delete snapshot.vocabularyPaused;
    });
  }
  async forgetWords(ids: string[]) {
    const gone = new Set(ids);
    await this.mutate((snapshot) => {
      snapshot.vocabulary = (snapshot.vocabulary ?? []).filter((entry) => !gone.has(entry.id));
    });
  }
  async createWordCard(entryId: string, deck: FlashcardDeck, card: Flashcard) {
    await this.mutate((snapshot) => {
      const entry = snapshot.vocabulary?.find((value) => value.id === entryId);
      if (!entry) throw new Error("Esta palavra não está mais no vocabulário.");
      if (entry.cardId && snapshot.cards.some((value) => value.id === entry.cardId)) return;
      if (!snapshot.decks.some((value) => value.id === deck.id)) snapshot.decks = [deck, ...snapshot.decks];
      appendCards(snapshot, [card]);
      entry.cardId = card.id;
    });
  }
  /** Personagens e conceitos: ficha nova no estudo da conta; devolve o id. Validada antes de abrir a fila de gravação. */
  async createEntity(book: EntityBook, draft: EntityDraft): Promise<string> {
    const error = entityDraftError(draft);
    if (error) throw new Error(error);
    const entityId = id("entity");
    await this.mutate((snapshot) => {
      snapshot.entities = withNewEntity(snapshot.entities, book, draft, entityId, Date.now());
    });
    return entityId;
  }
  async editEntity(entityId: string, draft: EntityDraft) {
    const error = entityDraftError(draft);
    if (error) throw new Error(error);
    await this.mutate((snapshot) => {
      snapshot.entities = withEditedEntity(snapshot.entities, entityId, draft, Date.now());
    });
  }
  /** Apaga só a ficha: os grifos e o flashcard criado dela continuam. */
  async removeEntity(entityId: string) {
    await this.mutate((snapshot) => {
      const next = withoutEntity(snapshot.entities, entityId);
      if (next.length) snapshot.entities = next;
      else delete snapshot.entities;
    });
  }
  async linkEntityPassage(entityId: string, passage: EntityPassageInput) {
    await this.mutate((snapshot) => {
      snapshot.entities = withEntityPassage(snapshot.entities, entityId, passage, Date.now());
    });
  }
  async unlinkEntityPassage(entityId: string, highlightId: string) {
    await this.mutate((snapshot) => {
      snapshot.entities = withoutEntityPassage(snapshot.entities, entityId, highlightId, Date.now());
    });
  }
  /** O flashcard da ficha, no deck do livro, numa gravação só. Enquanto ele existir, pedir de novo não duplica. */
  async createEntityCard(entityId: string, deck: FlashcardDeck, card: Flashcard) {
    await this.mutate((snapshot) => {
      const entity = Array.isArray(snapshot.entities) ? snapshot.entities.find((value) => isBookEntity(value) && value.id === entityId) : undefined;
      if (!entity) throw new Error("Esta ficha não existe mais.");
      if (entity.cardId && snapshot.cards.some((value) => value.id === entity.cardId)) return;
      if (!snapshot.decks.some((value) => value.id === deck.id)) snapshot.decks = [deck, ...snapshot.decks];
      appendCards(snapshot, [card]);
      entity.cardId = card.id;
    });
  }
  async setDailyLimit(limit: number) {
    if (validDailyLimit(limit) !== limit) throw new Error("Limite diário inválido.");
    await this.mutate((snapshot) => {
      snapshot.dailyLimit = limit;
    });
  }
  async startExam(options: { deckId: string | null; count: number; minutes: number }): Promise<MockExam> {
    let result!: MockExam;
    await this.mutate((snapshot) => { result = snapshot.exam = buildExam(snapshot, options, id("exam"), Date.now()); });
    return result;
  }
  /** Só o simulado aberto muda; o de outra aba ou já trocado é recusado. O tempo esgotado encerra aqui também. */
  private async changeExam(examId: string, change: (exam: MockExam, now: number) => MockExam): Promise<MockExam> {
    let result!: MockExam;
    await this.mutate((snapshot) => {
      if (snapshot.exam?.id !== examId) throw new Error("Este simulado não está mais aberto.");
      const now = Date.now();
      result = snapshot.exam = examExpired(snapshot.exam, now) ? finishedExam(snapshot.exam, now) : change(snapshot.exam, now);
    });
    return result;
  }
  answerExam(examId: string, cardId: string, option: number) {
    return this.changeExam(examId, (exam, now) => withExamAnswer(exam, cardId, option, now));
  }
  finishExam(examId: string) {
    return this.changeExam(examId, finishedExam);
  }
  async bringToToday(cardIds: string[]): Promise<number> {
    const wanted = new Set(cardIds), now = Date.now();
    let moved = 0;
    await this.mutate((snapshot) => {
      for (const card of snapshot.cards) if (wanted.has(card.id)) { moved++; card.dueAt = Math.min(card.dueAt, now); }
    });
    return moved;
  }
  async setScheduler(scheduler: FlashcardScheduler) {
    await this.mutate((snapshot) => {
      if (schedulerOf(snapshot) === scheduler) return;
      if (scheduler === "fsrs") snapshot.scheduler = "fsrs";
      else delete snapshot.scheduler;
      snapshot.cards = rescheduled(snapshot.cards, snapshot.reviews, scheduler);
    });
  }
  /**
   * Grava a resposta antes de qualquer revelação; repetir a mesma resposta não conta duas vezes. Aceita a escolha V/F antiga.
   * `durationMs` é o tempo medido na tela (Estudo 2.0, fase 3); sem ele, a revisão fica sem medida (0), como as antigas.
   */
  async answerStudy(
    sessionId: string,
    cardId: string,
    response: FlashcardResponse | FlashcardChoice,
    durationMs?: number,
  ): Promise<FlashcardStudySession> {
    let result!: FlashcardStudySession;
    let liveCards: readonly Flashcard[] = [];
    await this.mutate((snapshot) => {
      liveCards = snapshot.cards;
      const session = snapshot.sessions?.find((s) => s.id === sessionId);
      if (!session) throw new Error("Sessão não encontrada.");
      result = session;
      if (session.answers.some((a) => a.cardId === cardId)) return;
      const card = session.cards[session.index];
      if (session.completed || !card || card.id !== cardId)
        throw new Error("Flashcard fora da sequência.");
      const { answer, rating } = answerFlashcard(card, normalizeResponse(response));
      session.answers.push({ ...answer, cardId, answeredAt: Date.now() });
      session.score += answer.points;
      const current = snapshot.cards.find((c) => c.id === cardId);
      const reviewedAt = Date.now();
      // Estudar o deck inteiro é treino (auditoria 08/12/2026, M28): só o flashcard que vence até o fim de hoje segue o SM-2. Acertar
      // antes da hora não muda a data (repetir no mesmo dia inflava o intervalo); errar ou ficar em dúvida (nota 1 ou 2) traz o
      // flashcard de volta para amanhã.
      if (current && (current.dueAt < startOfNextLocalDay(reviewedAt) || rating <= 2)) {
        const event: FlashcardReviewEvent = {
          id: `${session.id}:${cardId}`,
          cardId,
          rating,
          reviewedAt,
          durationMs: measuredDuration(durationMs),
        };
        Object.assign(
          current,
          computeFlashcardSrs(
            rating,
            current.interval,
            current.repetition,
            current.easeFactor,
            event.reviewedAt,
          ),
        );
        snapshot.reviews.push(event);
        applyScheduler(snapshot, current);
      }
    });
    return withFigureImages(result, liveCards);
  }
  async advanceStudy(
    sessionId: string,
    cardId: string,
  ): Promise<FlashcardStudySession> {
    let result!: FlashcardStudySession;
    let liveCards: readonly Flashcard[] = [];
    await this.mutate((snapshot) => {
      liveCards = snapshot.cards;
      const session = snapshot.sessions?.find((s) => s.id === sessionId);
      if (!session) throw new Error("Sessão não encontrada.");
      result = session;
      if (session.completed || session.cards[session.index]?.id !== cardId)
        return;
      if (!session.answers.some((a) => a.cardId === cardId))
        throw new Error("Responda antes de avançar.");
      if (session.index + 1 === session.cards.length) session.completed = true;
      else session.index++;
    });
    return withFigureImages(result, liveCards);
  }
  async recordReview(
    card: Flashcard,
    event: FlashcardReviewEvent,
  ): Promise<FlashcardReviewResult> {
    let result: FlashcardReviewResult | null = null;
    await this.mutate((snapshot) => {
      const previousEvent = snapshot.reviews.find(
        (value) => value.id === event.id,
      );
      const current =
        snapshot.cards.find((value) => value.id === card.id) ?? card;
      if (previousEvent) {
        result = { card: current, event: previousEvent };
        return;
      }
      const updated: Flashcard = {
        ...current,
        ...computeFlashcardSrs(
          event.rating,
          current.interval,
          current.repetition,
          current.easeFactor,
          event.reviewedAt,
        ),
        updatedAt: event.reviewedAt,
      };
      snapshot.cards = snapshot.cards.map((value) =>
        value.id === card.id ? updated : value,
      );
      snapshot.reviews.push(event);
      applyScheduler(snapshot, updated);
      result = { card: updated, event };
    });
    return result!;
  }
}

export const localFlashcards = new LocalFlashcardRepository();
const accountRepositories = new Map<string, LocalFlashcardRepository>();
export function flashcardsForUser(userId: string): LocalFlashcardRepository {
  if (!/^[0-9a-f-]{36}$/i.test(userId))
    throw new Error("Conta inválida para o estudo local.");
  let repository = accountRepositories.get(userId);
  if (!repository) {
    repository = new LocalFlashcardRepository(
      flashcardStorage,
      `${FLASHCARD_STORAGE_KEY}:${userId}`,
      true,
    );
    accountRepositories.set(userId, repository);
  }
  return repository;
}
export function createFlashcardId() {
  return id("card");
}
export function createFlashcardDeckId() {
  return id("deck");
}
