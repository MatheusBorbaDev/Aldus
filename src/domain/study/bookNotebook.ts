import type { HighlightColor } from "@/src/domain/repositories/HighlightRepository";
import type { ChapterSentence, Flashcard, FlashcardSnapshot } from "@/src/domain/types/flashcards";
import type { TextReadingAnchor } from "@/src/domain/types/readingAnchor";
import { bookDeckIds, cardBelongsToBook, dueToday } from "@/src/domain/study/todayQueue";

/**
 * Caderno do livro (Estudo 2.0, fase 3, 07/12/2026): por capítulo, na ordem do livro, os grifos e notas, os flashcards e "o
 * capítulo em uma frase", escrita por você. Junta o que já está guardado (grifos no repositório do livro, flashcards e frases no
 * estudo da conta); não copia nada nem inventa capítulo, título ou data.
 */

export const CHAPTER_SENTENCE_LIMIT = 300;
/** Chave do grupo de flashcards sem capítulo de origem (manuais num deck do livro). */
export const NO_CHAPTER = "";

/** Uma frase: espaços e quebras viram um espaço só; vazia apaga. */
export function normalizeChapterSentence(text: string): string {
  const value = text.replace(/\s+/g, " ").trim();
  if (value.length > CHAPTER_SENTENCE_LIMIT) throw new Error(`Use até ${CHAPTER_SENTENCE_LIMIT} caracteres na frase do capítulo.`);
  return value;
}

export function chapterSentenceFor(sentences: ChapterSentence[] | undefined, bookId: string, chapterKey: string): ChapterSentence | null {
  return sentences?.find((value) => value.bookId === bookId && value.chapterKey === chapterKey) ?? null;
}

/** Grava (ou apaga, com texto vazio) a frase do capítulo no snapshot de estudo. */
export function withChapterSentence(sentences: ChapterSentence[] | undefined, bookId: string, chapterKey: string, text: string, now: number): ChapterSentence[] {
  if (!bookId || typeof chapterKey !== "string" || chapterKey.length > 2000) throw new Error("Capítulo inválido.");
  const value = normalizeChapterSentence(text);
  const others = (sentences ?? []).filter((item) => !(item.bookId === bookId && item.chapterKey === chapterKey));
  return value ? [...others, { bookId, chapterKey, text: value, updatedAt: now }] : others;
}

export interface NotebookChapterInfo {
  id: string;
  title: string;
  index: number;
}

export interface NotebookHighlight {
  id: string;
  text: string;
  note: string | null;
  color: HighlightColor;
  pinned: boolean;
  createdAt: number;
  chapterTitle: string | null;
  anchor: TextReadingAnchor;
}

export interface NotebookSection {
  key: string;
  title: string;
  /** Posição no livro; `null` quando o capítulo não está na lista guardada (livro sem capítulos baixados, Leitura Livre). */
  index: number | null;
  sentence: string | null;
  highlights: NotebookHighlight[];
  cards: Flashcard[];
}

export interface BookNotebook {
  sections: NotebookSection[];
  /** Capítulos do livro sem nada ainda, para escrever a frase deles. */
  emptyChapters: NotebookSection[];
  highlightCount: number;
  noteCount: number;
  cardCount: number;
  dueToday: number;
}

/** Flashcards do livro em decks que existem: origem nele, ou deck ligado a ele. */
export function bookCards(snapshot: Pick<FlashcardSnapshot, "decks" | "cards">, bookId: string): Flashcard[] {
  const known = new Set(snapshot.decks.map((deck) => deck.id));
  const decks = bookDeckIds(snapshot, bookId);
  return snapshot.cards.filter((card) => known.has(card.deckId) && cardBelongsToBook(card, bookId, decks));
}

export function buildNotebook(input: {
  bookId: string;
  chapters: NotebookChapterInfo[];
  highlights: NotebookHighlight[];
  snapshot: Pick<FlashcardSnapshot, "decks" | "cards" | "chapterSentences"> | null;
  now: number;
}): BookNotebook {
  const chapterById = new Map(input.chapters.map((chapter) => [chapter.id, chapter]));
  const sections = new Map<string, NotebookSection & { first: number }>();
  const section = (key: string, fallbackTitle: string | null | undefined, at: number) => {
    let value = sections.get(key);
    if (!value) {
      const chapter = chapterById.get(key);
      value = {
        key,
        title: chapter?.title.trim() || fallbackTitle?.trim() || (key === NO_CHAPTER ? "Sem capítulo" : "Capítulo sem título"),
        index: chapter ? chapter.index : null,
        sentence: null,
        highlights: [],
        cards: [],
        first: at,
      };
      sections.set(key, value);
    } else if (!chapterById.has(key) && value.title === "Capítulo sem título" && fallbackTitle?.trim()) value.title = fallbackTitle.trim();
    value.first = Math.min(value.first, at);
    return value;
  };
  for (const highlight of input.highlights) section(highlight.anchor.chapterId, highlight.chapterTitle, highlight.createdAt).highlights.push(highlight);
  const cards = input.snapshot ? bookCards(input.snapshot, input.bookId) : [];
  for (const card of cards) section(card.source?.bookId === input.bookId && card.source.chapterId ? card.source.chapterId : NO_CHAPTER, card.source?.chapterTitle, card.createdAt).cards.push(card);
  const sentences = (input.snapshot?.chapterSentences ?? []).filter((item) => item.bookId === input.bookId);
  for (const sentence of sentences) {
    const target = sections.get(sentence.chapterKey) ?? (chapterById.has(sentence.chapterKey) ? section(sentence.chapterKey, null, sentence.updatedAt) : null);
    if (target) target.sentence = sentence.text;
  }
  const ordered = [...sections.values()].sort((a, b) =>
    Number(a.key === NO_CHAPTER) - Number(b.key === NO_CHAPTER) ||
    (a.index ?? Number.MAX_SAFE_INTEGER) - (b.index ?? Number.MAX_SAFE_INTEGER) ||
    a.first - b.first || a.key.localeCompare(b.key));
  for (const value of ordered) {
    value.highlights.sort((a, b) => a.anchor.start - b.anchor.start || a.createdAt - b.createdAt);
    value.cards.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }
  const emptyChapters = input.chapters
    .filter((chapter) => !sections.has(chapter.id))
    .sort((a, b) => a.index - b.index)
    .map((chapter) => ({ key: chapter.id, title: chapter.title.trim() || "Capítulo sem título", index: chapter.index, sentence: null, highlights: [], cards: [] }));
  return {
    sections: ordered.map(({ first: _first, ...value }) => value),
    emptyChapters,
    highlightCount: input.highlights.length,
    noteCount: input.highlights.filter((highlight) => highlight.note).length,
    cardCount: cards.length,
    dueToday: input.snapshot ? dueToday(input.snapshot, input.now, input.bookId).length : 0,
  };
}

export interface NotebookShelfItem {
  bookId: string;
  highlights: number;
  cards: number;
  dueToday: number;
  /** Último grifo ou flashcard, para pôr no topo os livros em que você mexeu por último. */
  lastActivity: number;
}

/** "Seus livros" no Estudo: só livros com grifo, flashcard ou frase; os mexidos por último primeiro. */
export function notebookShelf(books: Array<{ id: string; highlights: Array<{ createdAt: number }> }>, snapshot: FlashcardSnapshot | null, now: number): NotebookShelfItem[] {
  const items: NotebookShelfItem[] = [];
  for (const book of books) {
    const cards = snapshot ? bookCards(snapshot, book.id) : [];
    const sentences = snapshot?.chapterSentences?.filter((item) => item.bookId === book.id) ?? [];
    if (!book.highlights.length && !cards.length && !sentences.length) continue;
    const lastActivity = Math.max(0, ...book.highlights.map((h) => h.createdAt), ...cards.map((c) => c.updatedAt || c.createdAt), ...sentences.map((s) => s.updatedAt));
    items.push({ bookId: book.id, highlights: book.highlights.length, cards: cards.length, dueToday: snapshot ? dueToday(snapshot, now, book.id).length : 0, lastActivity });
  }
  return items.sort((a, b) => b.lastActivity - a.lastActivity || a.bookId.localeCompare(b.bookId));
}
