import { Flashcard, FlashcardDeck, FLASHCARD_LIMITS, newFlashcardSource } from "@/src/domain/types/flashcards";
import { ReadingAnchor, TextReadingAnchor, parseReadingAnchor } from "@/src/domain/types/readingAnchor";

/**
 * Do trecho ao flashcard (Estudo 2.0, fase 2, 07/12/2026). Funções puras: o rascunho que abre no editor a partir de um trecho do
 * leitor ou de um grifo, o deck do livro e a âncora que leva de volta ao trecho.
 */

/** Categoria dos decks "Grifos: <livro>" (a mesma que o painel de grifos já criava desde a onda A1). */
export const BOOK_DECK_CATEGORY = "Grifos";

export interface PassageBook {
  id: string;
  title: string;
}

/** Deck do livro já existente: categoria "Grifos" ligada ao livro. Vários? O mais recente (os decks novos entram no início). */
export function bookDeckFor(decks: FlashcardDeck[], book: PassageBook): FlashcardDeck | null {
  return decks.find(deck => deck.category === BOOK_DECK_CATEGORY && deck.bookIds.includes(book.id)) ?? null;
}

export function newBookDeck(book: PassageBook, id: string, now: number): FlashcardDeck {
  return {
    id,
    title: `Grifos: ${book.title.trim() || "Livro"}`,
    description: "Flashcards criados a partir dos trechos do livro",
    category: BOOK_DECK_CATEGORY,
    bookIds: [book.id],
    isGenerated: false,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Rascunho do flashcard de um trecho: lacuna com o texto (você toca nas palavras para esconder), ou pergunta com o trecho como
 * resposta quando ele passa do limite da lacuna. Nada é inventado: sem pergunta pronta, sem gabarito, sem título. A origem guarda
 * livro, capítulo, trecho e a âncora do leitor.
 */
export function passageFlashcardDraft(input: {
  id: string;
  deckId: string;
  bookId: string;
  chapterTitle: string | null;
  anchor: TextReadingAnchor;
  text: string;
  now: number;
}): Flashcard {
  const text = input.text.trim();
  const long = text.length > FLASHCARD_LIMITS.clozeText;
  return {
    id: input.id,
    deckId: input.deckId,
    kind: long ? "question" : "cloze",
    statement: long ? "" : text,
    explanation: long ? text : "",
    clozes: long ? undefined : [],
    front: long ? "" : text,
    back: text,
    difficulty: "MEDIUM",
    tags: ["trecho"],
    status: "approved",
    interval: 1,
    repetition: 0,
    easeFactor: 2.5,
    dueAt: input.now,
    source: newFlashcardSource({
      kind: "highlight",
      bookId: input.bookId,
      chapterId: input.anchor.chapterId,
      chapterTitle: input.chapterTitle?.trim() || null,
      quote: input.anchor.quote,
      prefix: input.anchor.prefix,
      suffix: input.anchor.suffix,
      anchor: input.anchor,
    }),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/**
 * Para onde "Ver no livro" leva: só a âncora gravada e válida (flashcards de trecho a partir de 07/12/2026). Flashcards antigos
 * de grifo guardam só o texto, não a posição; para eles não há o botão, em vez de procurar um trecho parecido.
 */
export function flashcardSourceAnchor(card: Pick<Flashcard, "source">): { bookId: string; anchor: ReadingAnchor } | null {
  const source = card.source;
  if (!source?.bookId || !source.anchor) return null;
  try {
    return { bookId: source.bookId, anchor: parseReadingAnchor(source.anchor) };
  } catch {
    return null;
  }
}
