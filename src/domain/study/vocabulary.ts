import { clozeWords } from "@/src/domain/study/flashcardCloze";
import { Flashcard, FlashcardSnapshot, FLASHCARD_LIMITS, newFlashcardSource, VocabularyEntry } from "@/src/domain/types/flashcards";
import { TextReadingAnchor } from "@/src/domain/types/readingAnchor";

/**
 * Vocabulário (Estudo 2.0, fase 5, 14/12/2026): as palavras consultadas em "Definir" ficam com a frase do livro, só neste aparelho e
 * só na conta que leu, e viram flashcard em um toque. A pessoa desliga em Vocabulário. A definição do Wikcionário não passa pelo app:
 * nada aqui finge saber o significado.
 */
export const VOCABULARY_LIMIT = 2000;
export const VOCABULARY_TAG = "vocabulário";
const SENTENCE_LIMIT = 600;

export interface LookedUpWord {
  bookId: string;
  bookTitle: string;
  word: string;
  /** Frase do livro com a palavra; `null` quando o leitor não conseguiu a frase. */
  sentence: string | null;
  /** Posição da palavra na frase, quando o leitor a informa. */
  at?: number;
  chapterTitle: string | null;
  anchor: TextReadingAnchor | null;
}

const sameWord = (a: string, b: string) => a.toLocaleLowerCase("pt-BR") === b.toLocaleLowerCase("pt-BR");
const invisible = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;

/** Frase numa linha só, com a posição da palavra. Sem a palavra dentro dela, a frase não serve e fica de fora. */
export function wordInSentence(sentence: string | null | undefined, word: string, at?: number): { sentence: string; start: number } | null {
  if (!sentence) return null;
  const flat = (value: string) => value.normalize("NFC").replace(invisible, "").replace(/\s+/g, " ");
  const text = flat(sentence).trim(), near = typeof at === "number" ? flat(sentence.slice(0, at)).trimStart().length : 0;
  if (text.length > SENTENCE_LIMIT) return null;
  const places: number[] = [];
  const words = clozeWords(text);
  // Palavra inteira: "ar" não é encontrada dentro de "mar".
  for (let from = text.indexOf(word); from >= 0; from = text.indexOf(word, from + 1)) {
    const end = from + word.length;
    if (words.some((item) => item.start === from) && words.some((item) => item.end === end)) places.push(from);
  }
  if (!places.length) return null;
  const start = places.reduce((best, place) => (Math.abs(place - near) < Math.abs(best - near) ? place : best));
  return { sentence: text, start };
}

/**
 * Frase em volta da palavra num pedaço solto de texto (PDF Original). Se a palavra aparece mais de uma vez no pedaço, não dá para
 * saber qual foi tocada: sem frase. Onde o pedaço acaba antes do fim da frase, entram reticências.
 */
export function sentenceFromContext(context: string, word: string): string | null {
  const text = context.replace(invisible, "").replace(/\s+/g, " ").trim();
  const at = text.indexOf(word);
  if (at < 0 || text.indexOf(word, at + 1) >= 0) return null;
  const before = text.slice(0, at), after = text.slice(at + word.length);
  const open = Math.max(...[".", "!", "?", "…"].map((mark) => before.lastIndexOf(mark)));
  const close = after.search(/[.!?…]/);
  const head = open >= 0 ? before.slice(open + 1).trimStart() : before.replace(/^\S*\s/, "");
  const tail = close >= 0 ? after.slice(0, close + 1) : after.replace(/\s\S*$/, "");
  return `${open >= 0 || !head ? "" : "… "}${head}${word}${tail}${close >= 0 || !tail.trim() ? "" : " …"}`;
}

/** Guarda a palavra. A mesma palavra no mesmo livro não repete: sobe para o topo, conta a consulta e ganha a frase se não tinha. */
export function withLookedUpWord(entries: VocabularyEntry[] | undefined, input: LookedUpWord, id: string, now: number): VocabularyEntry[] {
  const word = input.word.trim();
  if (!input.bookId || !word) throw new Error("Palavra inválida.");
  const found = wordInSentence(input.sentence, word, input.at);
  const previous = entries?.find((entry) => entry.bookId === input.bookId && sameWord(entry.word, word));
  const fresh = { word, sentence: found?.sentence ?? null, wordStart: found?.start ?? null, chapterTitle: input.chapterTitle?.trim() || null, anchor: input.anchor };
  const next: VocabularyEntry = previous
    ? { ...previous, ...(previous.sentence ? null : fresh), bookTitle: input.bookTitle, lookups: previous.lookups + 1, lookedUpAt: now }
    : { id, bookId: input.bookId, bookTitle: input.bookTitle, ...fresh, lookups: 1, lookedUpAt: now };
  return [next, ...(entries ?? []).filter((entry) => entry !== previous)].slice(0, VOCABULARY_LIMIT);
}

/** Da mais recente para a mais antiga; com `bookId`, só as do livro. */
export function vocabularyList(snapshot: Pick<FlashcardSnapshot, "vocabulary"> | null, bookId?: string | null): VocabularyEntry[] {
  return (snapshot?.vocabulary ?? []).filter((entry) => !bookId || entry.bookId === bookId).sort((a, b) => b.lookedUpAt - a.lookedUpAt);
}

/** A palavra já virou flashcard e ele ainda existe? Flashcard apagado libera criar de novo. */
export function wordCard(snapshot: Pick<FlashcardSnapshot, "cards">, entry: VocabularyEntry): Flashcard | null {
  return entry.cardId ? snapshot.cards.find((card) => card.id === entry.cardId) ?? null : null;
}

/** Lacuna com a palavra escondida na frase do livro. Sem frase, a frente é a palavra e a resposta fica para a pessoa escrever. */
export function vocabularyFlashcard(entry: VocabularyEntry, id: string, deckId: string, now: number): Flashcard {
  const cloze = !!entry.sentence && entry.wordStart !== null && entry.sentence.length <= FLASHCARD_LIMITS.clozeText && entry.sentence.length > entry.word.length;
  const text = cloze ? entry.sentence! : entry.word;
  return {
    id, deckId,
    kind: cloze ? "cloze" : "question",
    statement: text,
    explanation: "",
    clozes: cloze ? [{ start: entry.wordStart!, end: entry.wordStart! + entry.word.length }] : undefined,
    front: text,
    back: cloze ? text : "",
    difficulty: "MEDIUM",
    tags: [VOCABULARY_TAG],
    status: "approved",
    interval: 1, repetition: 0, easeFactor: 2.5, dueAt: now,
    source: newFlashcardSource({
      kind: "highlight",
      bookId: entry.bookId,
      chapterId: entry.anchor?.chapterId ?? null,
      chapterTitle: entry.chapterTitle,
      quote: entry.sentence ?? entry.word,
      ...(entry.anchor ? { prefix: entry.anchor.prefix, suffix: entry.anchor.suffix, anchor: entry.anchor } : null),
    }),
    createdAt: now, updatedAt: now,
  };
}
