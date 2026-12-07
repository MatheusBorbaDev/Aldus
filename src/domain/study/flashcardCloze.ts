import { FLASHCARD_LIMITS, FlashcardCloze, validFlashcardClozes } from "@/src/domain/types/flashcards";

/**
 * Lacunas por toque nas palavras (Estudo 2.0, fase 1, 07/12/2026). Funções puras sobre o texto do flashcard: as posições são do
 * texto gravado em `statement`, sem cortar espaços depois de marcadas (ver `trimClozeText`).
 */
export interface ClozeWord {
  start: number;
  end: number;
  text: string;
}

const WORD = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

/** Palavras que podem ser escondidas, na ordem do texto. Pontuação e espaços ficam de fora. */
export function clozeWords(text: string): ClozeWord[] {
  return [...text.matchAll(WORD)].map(match => ({ start: match.index!, end: match.index! + match[0].length, text: match[0] }));
}

/**
 * Junta palavras escolhidas que estão lado a lado (separadas só por espaço) numa única lacuna: "olhos de ressaca" vira um trecho.
 * Uma vírgula ou ponto entre elas mantém as lacunas separadas.
 */
export function mergeClozeWords(text: string, words: ClozeWord[]): FlashcardCloze[] {
  const sorted = [...words].sort((a, b) => a.start - b.start);
  const merged: FlashcardCloze[] = [];
  for (const word of sorted) {
    const last = merged[merged.length - 1];
    if (last && /^\s*$/.test(text.slice(last.end, word.start))) last.end = Math.max(last.end, word.end);
    else merged.push({ start: word.start, end: word.end });
  }
  return merged;
}

/** Palavras do texto que estão dentro das lacunas atuais. */
export function selectedClozeWords(text: string, clozes: FlashcardCloze[]): ClozeWord[] {
  return clozeWords(text).filter(word => clozes.some(cloze => word.start >= cloze.start && word.end <= cloze.end));
}

export function isClozeWordSelected(word: ClozeWord, clozes: FlashcardCloze[]): boolean {
  return clozes.some(cloze => word.start >= cloze.start && word.end <= cloze.end);
}

/**
 * Esconde ou mostra uma palavra. Devolve as lacunas novas; `null` quando passaria do limite de lacunas (o editor avisa e não muda).
 */
export function toggleClozeWord(text: string, clozes: FlashcardCloze[], word: ClozeWord): FlashcardCloze[] | null {
  const selected = selectedClozeWords(text, clozes);
  const isSelected = selected.some(item => item.start === word.start);
  const next = isSelected ? selected.filter(item => item.start !== word.start) : [...selected, word];
  const merged = mergeClozeWords(text, next);
  return merged.length > FLASHCARD_LIMITS.maxClozes ? null : merged;
}

/** Mantém só as lacunas cujo trecho continua igual depois de o texto ser editado; as outras saem. */
export function retainClozes(previousText: string, nextText: string, clozes: FlashcardCloze[]): FlashcardCloze[] {
  return clozes.filter(cloze => cloze.end <= nextText.length && nextText.slice(cloze.start, cloze.end) === previousText.slice(cloze.start, cloze.end));
}

/** Corta os espaços das pontas do texto e desloca as lacunas junto, para gravar. */
export function trimClozeText(text: string, clozes: FlashcardCloze[]): { text: string; clozes: FlashcardCloze[] } {
  const lead = text.length - text.trimStart().length;
  const trimmed = text.trim();
  return {
    text: trimmed,
    clozes: clozes
      .map(cloze => ({ start: cloze.start - lead, end: cloze.end - lead }))
      .filter(cloze => cloze.start >= 0 && cloze.end <= trimmed.length),
  };
}

export interface ClozeSegment {
  text: string;
  hidden: boolean;
}

/** Texto em pedaços visíveis e escondidos, para a frente (lacunas em branco) e o verso (lacunas destacadas). */
export function clozeSegments(text: string, clozes: FlashcardCloze[]): ClozeSegment[] {
  if (!validFlashcardClozes(text, clozes)) return [{ text, hidden: false }];
  const segments: ClozeSegment[] = [];
  let cursor = 0;
  for (const cloze of clozes) {
    if (cloze.start > cursor) segments.push({ text: text.slice(cursor, cloze.start), hidden: false });
    segments.push({ text: text.slice(cloze.start, cloze.end), hidden: true });
    cursor = cloze.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), hidden: false });
  return segments;
}

/** Marca usada no lugar de cada trecho escondido; o leitor de tela ouve "lacuna". */
export const CLOZE_BLANK = "[ … ]";

/** Texto da frente em uma linha (prévias e listas): cada lacuna vira `CLOZE_BLANK`. */
export function clozeFrontText(text: string, clozes: FlashcardCloze[]): string {
  return clozeSegments(text, clozes).map(segment => (segment.hidden ? CLOZE_BLANK : segment.text)).join("");
}
