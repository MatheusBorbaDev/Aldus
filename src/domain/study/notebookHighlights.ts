import type { Highlight } from "@/src/domain/repositories/HighlightRepository";
import type { NotebookHighlight } from "@/src/domain/study/bookNotebook";
import { isPinned } from "@/src/domain/study/pinnedHighlights";
import { readHighlightLocation } from "@/src/domain/usecases/StudyHighlights";

/**
 * Os grifos guardados de um livro no formato do Caderno (e do seletor de trechos das fichas). Os antigos, sem âncora de texto,
 * ficam de fora: não há como levar ao trecho.
 */
export function notebookHighlights(stored: readonly Highlight[]): NotebookHighlight[] {
  const highlights: NotebookHighlight[] = [];
  for (const highlight of stored) {
    const location = readHighlightLocation(highlight);
    if (!location) continue;
    highlights.push({ id: highlight.id, text: highlight.highlightedText, note: location.note.trim() || null, color: highlight.colorLabel, pinned: isPinned(highlight),
      createdAt: highlight.createdAt, chapterTitle: location.chapterTitle || null, anchor: location.anchor });
  }
  return highlights;
}
