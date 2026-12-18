import { computeFlashcardSrs } from "@/src/domain/study/flashcardSrs";
import { fsrsDueAt } from "@/src/domain/study/fsrs";
import { rescheduled, schedulerOf } from "@/src/domain/study/scheduler";
import { ENTITY_LIMITS, isBookEntity } from "@/src/domain/study/bookEntities";
import { validDailyLimit } from "@/src/domain/study/todayQueue";
import {
  BookEntity, ChapterSentence, FLASHCARD_LIMITS, Flashcard, FlashcardDeck, FlashcardReviewEvent, FlashcardSnapshot, VocabularyEntry,
} from "@/src/domain/types/flashcards";

/**
 * Estudo entre aparelhos (Estudo 2.0, fase 6, 18/12/2026; decisões do dono: as figuras levam a imagem, e a edição feita nos dois
 * aparelhos guarda as duas). Cada deck, flashcard, palavra, ficha e frase de capítulo é um item com a revisão do servidor (CAS),
 * nunca o relógio. As revisões só se somam e a data da próxima sai delas, então estudar em dois aparelhos não gera conflito.
 * Ficam só no aparelho: a sessão em andamento e o simulado.
 */
export type StudyKind = "deck" | "card" | "word" | "entity" | "chapter" | "settings";
export const STUDY_KINDS: readonly StudyKind[] = Object.freeze(["deck", "card", "word", "entity", "chapter", "settings"]);
/** Os que são apagados com registro permanente de exclusão; frase de capítulo e ajustes só ficam vazios, para poder voltar. */
const TOMBSTONE_KINDS: ReadonlySet<StudyKind> = new Set(["deck", "card", "word", "entity"]);
export const COPY_SUFFIX = "(cópia deste aparelho)";
export const SETTINGS_ID = "settings";

export interface StudyItem { kind: StudyKind; id: string; payload: unknown; hash: string }
export interface StudyRow { kind: StudyKind; id: string; revision: number; deleted: boolean; payload: unknown }
/** Última versão confirmada pelo servidor: `h` nulo = apagada (ou frase vazia). */
export interface StudyShadow { r: number; h: string | null }
export type StudyShadows = Record<string, StudyShadow>;
export interface StudyOutgoing { kind: StudyKind; id: string; base: number; deleted: boolean; payload: unknown; hash: string | null; size: number }
export interface StudyMergeResult { changed: boolean; removedCards: Set<string>; editedCards: Flashcard[]; removedDecks: Set<string>; copies: number }

export const studyKey = (kind: StudyKind, id: string) => `${kind}:${id}`;
export const chapterItemId = (bookId: string, chapterKey: string) => `${encodeURIComponent(bookId)}|${encodeURIComponent(chapterKey)}`;
function chapterOfId(id: string): { bookId: string; chapterKey: string } | null {
  const parts = id.split("|");
  if (parts.length !== 2) return null;
  try { return { bookId: decodeURIComponent(parts[0]), chapterKey: decodeURIComponent(parts[1]) }; } catch { return null; }
}

/** JSON com as chaves em ordem: a mesma versão dá o mesmo texto aqui e depois de passar pelo banco. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : stableJson(item))).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
function hashText(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0") + text.length.toString(36);
}
/** O agendamento do flashcard sai das revisões; ele não conta como edição (senão cada resposta viraria conflito). */
function cardContent(card: Flashcard) {
  const { interval: _i, repetition: _r, easeFactor: _e, dueAt: _d, updatedAt: _u, ...content } = card;
  return content;
}
export function itemHash(kind: StudyKind, payload: unknown): string | null {
  if (payload === null || payload === undefined) return null;
  if (kind === "chapter" && (payload as ChapterSentence).text === "") return null;
  return hashText(stableJson(kind === "card" ? cardContent(payload as Flashcard) : payload));
}
const settingsOf = (snapshot: FlashcardSnapshot) => ({
  dailyLimit: snapshot.dailyLimit ?? null, scheduler: snapshot.scheduler ?? null, vocabularyPaused: snapshot.vocabularyPaused ?? null,
});

/** Os itens do Estudo deste aparelho. Os ajustes só viram item depois de mudados aqui ou recebidos da conta. */
export function studyItems(snapshot: FlashcardSnapshot, shadows: StudyShadows = {}): StudyItem[] {
  const items: StudyItem[] = [];
  const add = (kind: StudyKind, id: string, payload: unknown) => {
    const hash = itemHash(kind, payload);
    if (hash !== null) items.push({ kind, id, payload, hash });
  };
  for (const deck of snapshot.decks) add("deck", deck.id, deck);
  for (const card of snapshot.cards) add("card", card.id, card);
  for (const word of snapshot.vocabulary ?? []) add("word", word.id, word);
  for (const entity of Array.isArray(snapshot.entities) ? snapshot.entities : []) if (isBookEntity(entity)) add("entity", entity.id, entity);
  for (const sentence of snapshot.chapterSentences ?? []) add("chapter", chapterItemId(sentence.bookId, sentence.chapterKey), sentence);
  const settings = settingsOf(snapshot);
  if (shadows[studyKey("settings", SETTINGS_ID)] || Object.values(settings).some((value) => value !== null)) add("settings", SETTINGS_ID, settings);
  return items;
}

/** O que mudou aqui desde a última confirmação: novo, editado ou apagado. */
export function pendingStudyItems(snapshot: FlashcardSnapshot, shadows: StudyShadows, now: number): StudyOutgoing[] {
  const items = studyItems(snapshot, shadows), seen = new Set<string>(), out: StudyOutgoing[] = [];
  for (const item of items) {
    const key = studyKey(item.kind, item.id), shadow = shadows[key];
    seen.add(key);
    if (shadow && shadow.h === item.hash) continue;
    out.push({ kind: item.kind, id: item.id, base: shadow?.r ?? 0, deleted: false, payload: item.payload, hash: item.hash, size: stableJson(item.payload).length });
  }
  for (const [key, shadow] of Object.entries(shadows)) {
    if (seen.has(key) || shadow.h === null) continue;
    const at = key.indexOf(":"), kind = key.slice(0, at) as StudyKind, id = key.slice(at + 1);
    if (TOMBSTONE_KINDS.has(kind)) out.push({ kind, id, base: shadow.r, deleted: true, payload: null, hash: null, size: 0 });
    else if (kind === "chapter") {
      const chapter = chapterOfId(id);
      if (chapter) out.push({ kind, id, base: shadow.r, deleted: false, payload: { ...chapter, text: "", updatedAt: now }, hash: null, size: 120 });
    }
  }
  // Decks antes dos flashcards, para o outro aparelho receber o deck primeiro quando os dois vão juntos.
  const order = (kind: StudyKind) => STUDY_KINDS.indexOf(kind);
  return out.sort((a, b) => order(a.kind) - order(b.kind));
}

const text = (value: unknown, max: number) => typeof value === "string" && value.length <= max;
const shortId = (value: unknown) => text(value, 200) && (value as string).length > 0;
/** Confere o que chegou do servidor antes de gravar: um item estranho recusa a rodada inteira, sem tocar no Estudo. */
export function validStudyRow(value: unknown): value is StudyRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (!STUDY_KINDS.includes(row.kind as StudyKind) || !text(row.id, 600) || !(row.id as string).length) return false;
  if (!Number.isSafeInteger(row.revision) || (row.revision as number) < 1 || typeof row.deleted !== "boolean") return false;
  if (row.deleted) return row.payload === null && TOMBSTONE_KINDS.has(row.kind as StudyKind);
  const payload = row.payload as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  switch (row.kind as StudyKind) {
    case "deck": return payload.id === row.id && text(payload.title, 1000) && Array.isArray(payload.bookIds);
    case "card": return payload.id === row.id && shortId(payload.deckId) && Number.isFinite(payload.interval) && Number.isFinite(payload.easeFactor)
      && Number.isFinite(payload.dueAt) && Number.isFinite(payload.repetition) && Array.isArray(payload.tags) && !!payload.source && typeof payload.source === "object";
    case "word": return payload.id === row.id && text(payload.word, 200) && shortId(payload.bookId) && Number.isFinite(payload.lookups);
    case "entity": return payload.id === row.id && isBookEntity(payload);
    case "chapter": {
      const chapter = chapterOfId(row.id as string);
      return !!chapter && payload.bookId === chapter.bookId && payload.chapterKey === chapter.chapterKey && text(payload.text, 2000) && Number.isFinite(payload.updatedAt);
    }
    case "settings": return row.id === SETTINGS_ID && (payload.dailyLimit === null || validDailyLimit(payload.dailyLimit as number) === payload.dailyLimit)
      && (payload.scheduler === null || payload.scheduler === "fsrs") && (payload.vocabularyPaused === null || payload.vocabularyPaused === true);
  }
  return false;
}
export function validStudyReview(value: unknown): value is FlashcardReviewEvent {
  if (!value || typeof value !== "object") return false;
  const review = value as Record<string, unknown>;
  return shortId(review.id) && shortId(review.cardId) && [1, 2, 3, 4].includes(review.rating as number)
    && Number.isSafeInteger(review.reviewedAt) && (review.reviewedAt as number) > 0
    && Number.isSafeInteger(review.durationMs) && (review.durationMs as number) >= 0 && (review.durationMs as number) <= 86_400_000;
}

const withSuffix = (value: string, max: number) => {
  const base = value.trim().slice(0, Math.max(0, max - COPY_SUFFIX.length - 1)).trim();
  return base ? `${base} ${COPY_SUFFIX}` : COPY_SUFFIX;
};

/**
 * Junta ao Estudo deste aparelho o que veio da conta. Item sem edição pendente aqui recebe a versão da conta. Com edição dos dois
 * lados, a da conta fica no lugar e a deste aparelho vira uma cópia ao lado (deck, flashcard e ficha); a palavra soma as consultas;
 * a frase de capítulo fica com a escrita por último; os ajustes ficam com os da conta. Apagado lá e editado aqui também vira cópia.
 */
export function mergeStudyRows(snapshot: FlashcardSnapshot, rows: StudyRow[], shadows: StudyShadows): StudyMergeResult {
  const result: StudyMergeResult = { changed: false, removedCards: new Set(), editedCards: [], removedDecks: new Set(), copies: 0 };
  if (!rows.length) return result;
  const local = new Map(studyItems(snapshot, shadows).map((item) => [studyKey(item.kind, item.id), item]));
  const ids = new Set(local.keys());
  let schedulerChanged = false;
  const addedCards: string[] = [], deckRemovedAt = new Map<string, number>();
  for (const row of rows) {
    const key = studyKey(row.kind, row.id), shadow = shadows[key];
    if (shadow && shadow.r >= row.revision) continue;
    const mine = local.get(key), remoteHash = row.deleted ? null : itemHash(row.kind, row.payload), mineHash = mine?.hash ?? null;
    const untouched = shadow ? mineHash === shadow.h : mine === undefined;
    let keepMine = false;
    if (mineHash !== remoteHash && !untouched) {
      if (row.kind === "deck" || row.kind === "card" || row.kind === "entity") {
        if (mine) keepCopy(mine);
      } else if (row.kind === "word" && mine && !row.deleted) {
        mergeWord(mine.payload as VocabularyEntry, row.payload as VocabularyEntry); keepMine = true;
      } else if (row.kind === "chapter" && mine && (mine.payload as ChapterSentence).updatedAt > (row.payload as ChapterSentence).updatedAt) keepMine = true;
    }
    if (!keepMine && mineHash !== remoteHash) apply(row);
    shadows[key] = { r: row.revision, h: remoteHash };
  }
  keepDecksOfPendingCards();
  if (snapshot.vocabulary) snapshot.vocabulary.sort((a, b) => b.lookedUpAt - a.lookedUpAt);
  if (schedulerChanged) snapshot.cards = rescheduled(snapshot.cards, snapshot.reviews, schedulerOf(snapshot));
  if (addedCards.length) replaySchedules(snapshot, new Set(addedCards));
  return result;

  /**
   * Deck apagado lá com flashcard deste aparelho ainda não enviado (novo, editado ou a cópia de agora) ou gravado na conta depois da
   * exclusão (enviado daqui antes de saber dela): o deck volta como cópia, com esses flashcards, para nenhum ficar sem deck. Os
   * anteriores à exclusão e sem mudança ficam onde estão: a exclusão deles vem da conta, logo depois da do deck.
   */
  function keepDecksOfPendingCards() {
    for (const deckId of result.removedDecks) {
      const deck = local.get(studyKey("deck", deckId));
      if (!deck) continue;
      const removedAt = deckRemovedAt.get(deckId) ?? Infinity;
      const pending = snapshot.cards.filter((card) => {
        if (card.deckId !== deckId) return false;
        const shadow = shadows[studyKey("card", card.id)];
        return !shadow || shadow.h !== itemHash("card", card) || shadow.r > removedAt;
      });
      if (!pending.length) continue;
      const copyId = keepCopy(deck), moved = new Set(pending.map((card) => card.id));
      snapshot.cards = snapshot.cards.map((card) => (moved.has(card.id) ? { ...card, deckId: copyId } : card));
      result.changed = true;
    }
  }
  function keepCopy(mine: StudyItem): string {
    const copyId = `${mine.id}-copia-${mine.hash.slice(0, 8)}`;
    if (ids.has(studyKey(mine.kind, copyId))) return copyId;
    ids.add(studyKey(mine.kind, copyId)); result.copies++; result.changed = true;
    if (mine.kind === "deck") {
      const deck = mine.payload as FlashcardDeck;
      snapshot.decks = [{ ...deck, id: copyId, title: withSuffix(deck.title, 240) }, ...snapshot.decks];
    } else if (mine.kind === "card") {
      const card = mine.payload as Flashcard;
      snapshot.cards.push({ ...card, id: copyId, title: withSuffix(card.title ?? "", FLASHCARD_LIMITS.title) });
    } else {
      const { cardId: _card, ...entity } = mine.payload as BookEntity;
      snapshot.entities = [...(Array.isArray(snapshot.entities) ? snapshot.entities : []), { ...entity, id: copyId, name: withSuffix(entity.name, ENTITY_LIMITS.name) }];
    }
    return copyId;
  }
  function mergeWord(mine: VocabularyEntry, remote: VocabularyEntry) {
    const latest = mine.lookedUpAt >= remote.lookedUpAt ? mine : remote;
    const merged: VocabularyEntry = { ...latest, lookups: Math.max(mine.lookups, remote.lookups), lookedUpAt: Math.max(mine.lookedUpAt, remote.lookedUpAt) };
    const cardId = remote.cardId ?? mine.cardId;
    if (cardId) merged.cardId = cardId; else delete merged.cardId;
    snapshot.vocabulary = (snapshot.vocabulary ?? []).map((entry) => (entry.id === mine.id ? merged : entry));
    result.changed = true;
  }
  function apply(row: StudyRow) {
    result.changed = true;
    const remove = row.deleted;
    switch (row.kind) {
      case "deck": {
        const deck = row.payload as FlashcardDeck;
        if (remove) { snapshot.decks = snapshot.decks.filter((value) => value.id !== row.id); result.removedDecks.add(row.id); deckRemovedAt.set(row.id, row.revision); }
        else if (snapshot.decks.some((value) => value.id === row.id)) snapshot.decks = snapshot.decks.map((value) => (value.id === row.id ? deck : value));
        else snapshot.decks = [deck, ...snapshot.decks];
        return;
      }
      case "card": {
        const current = snapshot.cards.find((value) => value.id === row.id);
        if (remove) { snapshot.cards = snapshot.cards.filter((value) => value.id !== row.id); result.removedCards.add(row.id); return; }
        const remote = row.payload as Flashcard;
        if (current) {
          // O agendamento fica o deste aparelho; as revisões dos dois lados o acertam.
          const card = { ...remote, interval: current.interval, repetition: current.repetition, easeFactor: current.easeFactor, dueAt: current.dueAt };
          snapshot.cards = snapshot.cards.map((value) => (value.id === row.id ? card : value));
          result.editedCards.push(card);
        } else { snapshot.cards.push({ ...remote }); addedCards.push(row.id); }
        return;
      }
      case "word": {
        const list = (snapshot.vocabulary ?? []).filter((entry) => entry.id !== row.id);
        snapshot.vocabulary = remove ? list : [row.payload as VocabularyEntry, ...list];
        return;
      }
      case "entity": {
        const list = (Array.isArray(snapshot.entities) ? snapshot.entities : []).filter((entity) => !(isBookEntity(entity) && entity.id === row.id));
        const next = remove ? list : [...list, row.payload as BookEntity];
        if (next.length) snapshot.entities = next; else delete snapshot.entities;
        return;
      }
      case "chapter": {
        const sentence = row.payload as ChapterSentence;
        const list = (snapshot.chapterSentences ?? []).filter((value) => !(value.bookId === sentence.bookId && value.chapterKey === sentence.chapterKey));
        const next = sentence.text ? [...list, sentence] : list;
        if (next.length) snapshot.chapterSentences = next; else delete snapshot.chapterSentences;
        return;
      }
      case "settings": {
        const settings = row.payload as ReturnType<typeof settingsOf>;
        const before = schedulerOf(snapshot);
        if (settings.dailyLimit === null) delete snapshot.dailyLimit; else snapshot.dailyLimit = settings.dailyLimit;
        if (settings.scheduler === "fsrs") snapshot.scheduler = "fsrs"; else delete snapshot.scheduler;
        if (settings.vocabularyPaused) snapshot.vocabularyPaused = true; else delete snapshot.vocabularyPaused;
        schedulerChanged ||= before !== schedulerOf(snapshot);
        return;
      }
    }
  }
}

/** As revisões que vieram de outro aparelho entram no histórico; a data de cada flashcard revisto é refeita com o histórico todo. */
export function mergeStudyReviews(snapshot: FlashcardSnapshot, incoming: FlashcardReviewEvent[]): number {
  const known = new Set(snapshot.reviews.map((review) => review.id)), touched = new Set<string>();
  for (const review of incoming) {
    if (known.has(review.id)) continue;
    known.add(review.id); touched.add(review.cardId);
    snapshot.reviews.push({ id: review.id, cardId: review.cardId, rating: review.rating, reviewedAt: review.reviewedAt, durationMs: review.durationMs });
  }
  if (touched.size) replaySchedules(snapshot, touched);
  return touched.size;
}

/** SM-2 desde o começo, na ordem das revisões: os dois aparelhos chegam à mesma data com o mesmo histórico. */
function replaySchedules(snapshot: FlashcardSnapshot, cardIds: ReadonlySet<string>) {
  const history = new Map<string, FlashcardReviewEvent[]>();
  for (const review of snapshot.reviews) if (cardIds.has(review.cardId)) (history.get(review.cardId) ?? history.set(review.cardId, []).get(review.cardId)!).push(review);
  const fsrs = schedulerOf(snapshot) === "fsrs";
  snapshot.cards = snapshot.cards.map((card) => {
    const events = history.get(card.id);
    if (!events?.length) return card;
    events.sort((a, b) => a.reviewedAt - b.reviewedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    let state = { interval: 1, repetition: 0, easeFactor: 2.5, dueAt: card.dueAt };
    for (const event of events) state = computeFlashcardSrs(event.rating, state.interval, state.repetition, state.easeFactor, event.reviewedAt);
    if (fsrs) state.dueAt = fsrsDueAt(events) ?? state.dueAt;
    return { ...card, ...state };
  });
}
