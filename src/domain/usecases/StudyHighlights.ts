import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { parseReadingAnchor, TextReadingAnchor } from "@/src/domain/types/readingAnchor";
/**
 * `mode` (18/11/2026): grifo feito na Leitura Livre de um PDF. A âncora é a mesma do EPUB, sobre os capítulos derivados do PDF
 * (`<livro>-reflow-<n>`). Ausente = EPUB, como em todos os grifos anteriores; apps antigos ignoram o campo.
 */
export type HighlightReaderMode = "epub" | "pdf-reflow";
export interface StudyHighlightLocation { format: "kindle-study-highlight"; version: 1; anchor: TextReadingAnchor; chapterTitle: string; note: string; mode?: "pdf-reflow" }
export function readHighlightLocation(highlight: Highlight): StudyHighlightLocation | null {
  try {
    const value = JSON.parse(highlight.startCfi);
    if (value?.format !== "kindle-study-highlight" || value.version !== 1 || typeof value.note !== "string" || typeof value.chapterTitle !== "string") return null;
    const anchor = parseReadingAnchor(value.anchor);
    if (anchor.kind !== "epub-text") return null;
    // A mode this version does not know is not shown in the wrong reader.
    if (value.mode !== undefined && value.mode !== "pdf-reflow") return null;
    return { format: "kindle-study-highlight", version: 1, anchor, note: value.note, chapterTitle: value.chapterTitle, ...(value.mode === "pdf-reflow" ? { mode: "pdf-reflow" as const } : {}) };
  } catch { return null; }
}
/** Cópia de segurança, que pode ser restaurada. Markdown, CSV e texto ficam em `domain/study/highlightExport.ts`. */
export function exportStudyHighlights(book: LibraryBook, highlights: Highlight[]): string {
  return JSON.stringify({ format: "kindle-study-highlights", version: 1, book: { id: book.id, title: book.title, author: book.author, fileHash: book.fileHash }, highlights }, null, 2);
}
export function parseStudyHighlightsBackup(text: string, book: LibraryBook): Highlight[] {
  if (text.length > 20_000_000) throw new Error("Backup de grifos excede 20 MB.");
  let value: any; try { value = JSON.parse(text); } catch { throw new Error("JSON inválido."); }
  if (value?.format !== "kindle-study-highlights" || value.version !== 1 || value.book?.id !== book.id || !Array.isArray(value.highlights) || value.highlights.length > 10000 || (value.book.fileHash && book.fileHash && value.book.fileHash !== book.fileHash)) throw new Error("Backup incompatível ou de outra edição/livro.");
  const ids = new Set();
  return value.highlights.map((h: any) => {
    if (!h || typeof h.id !== "string" || !h.id || h.id.length > 2000 || ids.has(h.id) || h.bookId !== book.id || typeof h.chapterId !== "string" || typeof h.highlightedText !== "string" || !h.highlightedText.trim() || h.highlightedText.length > 10000 || typeof h.startCfi !== "string" || h.startCfi.length > 200000 || typeof h.endCfi !== "string" || h.endCfi.length > 200000 || !["yellow", "green", "blue", "pink", "purple"].includes(h.colorLabel) || !Number.isSafeInteger(h.createdAt) || h.createdAt < 0) throw new Error("Grifo inválido ou duplicado.");
    // O "Fixado" volta com a cópia (auditoria 08/12/2026, B11); só `true` vale, como em `isPinned`.
    const result: Highlight = { id: h.id, bookId: h.bookId, chapterId: h.chapterId, startCfi: h.startCfi, endCfi: h.endCfi, highlightedText: h.highlightedText, colorLabel: h.colorLabel, createdAt: h.createdAt, ...(h.pinned === true ? { pinned: true } : {}) };
    const location = readHighlightLocation(result);
    if (!location) {
      let raw: any; try { raw = JSON.parse(result.startCfi); } catch { /* Preserve legacy CFI without interpreting it. */ }
      if (raw?.format === "kindle-study-highlight") throw new Error("Localização do grifo inválida.");
      ids.add(h.id); return result;
    }
    if (location.note.length > 100000 || location.chapterTitle.length > 2000 || location.anchor.chapterId !== result.chapterId || location.anchor.quote !== result.highlightedText) throw new Error("Localização do grifo inválida.");
    ids.add(h.id); return result;
  });
}

/**
 * Registro de um grifo novo a partir de um trecho capturado (painel e pop-up de seleção usam o mesmo formato). Relógio e
 * identificador injetáveis para teste. A nota acima de 100 mil caracteres é recusada, como no painel.
 */
export function createStudyHighlight(input: { bookId: string; anchor: TextReadingAnchor; chapterTitle: string; color: Highlight["colorLabel"]; note?: string; now?: number; id?: string; mode?: HighlightReaderMode }): Highlight {
  const note = (input.note ?? "").trim();
  if (note.length > 100000) throw new Error("A nota excede 100 mil caracteres.");
  const location: StudyHighlightLocation = { format: "kindle-study-highlight", version: 1, anchor: input.anchor, chapterTitle: input.chapterTitle, note, ...(input.mode === "pdf-reflow" ? { mode: "pdf-reflow" as const } : {}) };
  const encoded = JSON.stringify(location);
  const now = input.now ?? Date.now();
  return { id: input.id ?? `highlight-${now}-${Math.random().toString(36).slice(2)}`, bookId: input.bookId, chapterId: input.anchor.chapterId, startCfi: encoded, endCfi: encoded, highlightedText: input.anchor.quote, colorLabel: input.color, createdAt: now, pinned: false };
}

/**
 * Capítulo de um trecho: o da âncora, pela lista de capítulos do livro (auditoria 08/12/2026, B10). O título mostrado no leitor
 * é o da página aberta e pode ser outro (seleção que começa no fim de um capítulo, livro de rolagem). Sem o capítulo na lista, o da tela.
 */
export function anchorChapterTitle(anchor: TextReadingAnchor, chapters: readonly { id: string; title: string }[], shown: string | null): string | null {
  const title = chapters.find(chapter => chapter.id === anchor.chapterId)?.title.trim();
  return title || shown;
}

/** Grifos que este modo de leitura sabe mostrar: a Leitura Livre só os seus; o EPUB os sem modo (inclusive os antigos sem localização). */
export function highlightsForReaderMode(highlights: Highlight[], mode: HighlightReaderMode): Highlight[] {
  return highlights.filter(highlight => {
    const location = readHighlightLocation(highlight);
    return mode === "pdf-reflow" ? location?.mode === "pdf-reflow" : location ? location.mode === undefined : !isStudyHighlightRecord(highlight);
  });
}

function isStudyHighlightRecord(highlight: Highlight): boolean {
  try { return JSON.parse(highlight.startCfi)?.format === "kindle-study-highlight"; } catch { return false; }
}
