import { Bookmark } from "@/src/domain/repositories/BookmarkRepository";
import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import { HIGHLIGHT_COLOR_NAMES } from "@/src/domain/study/highlightColors";

/**
 * Exportar grifos e notas (30/11/2026, tarefa 5 de 8). Sai só o que a pessoa grifou e escreveu: trechos, notas, capítulo, cor e data.
 * Nunca o livro, o arquivo dele nem a prévia da página guardada nos marcadores. O que não foi registrado fica de fora, sem estimativa
 * (um grifo não tem número de página). Nada é cortado.
 */
export type TextExportFormat = "markdown" | "readwise" | "text";
/** Word e PDF (03/12/2026): o mesmo conteúdo, montado em `highlightDocument.ts`. */
export type HighlightExportFormat = TextExportFormat | "docx" | "pdf";
export const isTextExport = (format: HighlightExportFormat): format is TextExportFormat => format !== "docx" && format !== "pdf";
export interface ExportedHighlight { text: string; note: string; chapter: string; color: string; createdAt: number | null }
/** Nota escrita num marcador. O trecho da página não entra: ele não foi grifado. */
export interface ExportedBookmarkNote { name: string; place: string; note: string; createdAt: number | null }
/** "O capítulo em uma frase", escrita pela pessoa no Caderno do livro (14/12/2026). Só sai quando a exportação começa no Caderno. */
export interface ExportedSentence { chapter: string; text: string }
export const SENTENCES_TITLE = "Capítulos em uma frase";
export interface ExportedBook { title: string; author: string; highlights: ExportedHighlight[]; bookmarkNotes: ExportedBookmarkNote[]; sentences?: ExportedSentence[] }

export const EXPORT_FILES: Record<HighlightExportFormat, { extension: string; mimeType: string }> = {
  markdown: { extension: "md", mimeType: "text/markdown" },
  readwise: { extension: "csv", mimeType: "text/csv" },
  text: { extension: "txt", mimeType: "text/plain" },
  docx: { extension: "docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  pdf: { extension: "pdf", mimeType: "application/pdf" },
};

// O Aldus não existia antes de 2000: uma data anterior é falta de registro, não uma data.
const FIRST_DATE = Date.UTC(2000, 0, 1);
const LAST_DATE = Date.UTC(10000, 0, 1) - 1;
const dateOf = (value: unknown): number | null => typeof value === "number" && value >= FIRST_DATE && value <= LAST_DATE ? value : null;
const clean = (value: unknown): string => typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "";
const oneLine = (value: unknown): string => clean(value).replace(/\s+/g, " ");

/**
 * Nota, capítulo e posição gravados no grifo. Aqui não importa se esta versão sabe mostrar o grifo no leitor (por exemplo, um modo de
 * leitura mais novo): a nota da pessoa precisa sair de qualquer forma. Grifos muito antigos só têm o trecho.
 */
function savedLocation(highlight: Highlight): { note: string; chapter: string; start: number } {
  try {
    const value = JSON.parse(highlight.startCfi);
    if (value?.format === "kindle-study-highlight") {
      return { note: clean(value.note), chapter: oneLine(value.chapterTitle), start: Number.isFinite(value.anchor?.start) ? value.anchor.start : Infinity };
    }
  } catch { /* Localização antiga. */ }
  return { note: "", chapter: "", start: Infinity };
}

/** Nome e lugar gravados no marcador, mesmo que a posição exata não seja mais reconhecida. */
function savedMarker(bookmark: Bookmark): { name: string; place: string } {
  try {
    const value = JSON.parse(bookmark.cfiPosition ?? "null");
    if (value?.format === "kindle-study-bookmark") {
      const page = value.anchor?.kind === "pdf-page" ? value.anchor.sourcePage : null;
      return { name: oneLine(value.name), place: Number.isSafeInteger(page) && page > 0 ? `Página ${page} do PDF` : oneLine(value.chapterTitle) };
    }
  } catch { /* Localização antiga. */ }
  return { name: "", place: "" };
}

/** Os capítulos gravados terminam com o número da ordem. Serve só para ordenar; nunca aparece como número de capítulo. */
function chapterOrder(chapterId: string): number {
  const match = /(?:^|\D)(\d{1,6})$/.exec(chapterId);
  return match ? Number(match[1]) : Infinity;
}

const compare = (a: number, b: number) => a === b ? 0 : a < b ? -1 : 1;

/** Ordem de leitura; o que não tem posição vem depois, por data. */
export function exportedBook(book: { id: string; title: string; author: string }, highlights: Highlight[], bookmarks: Bookmark[], sentences: ExportedSentence[] = []): ExportedBook {
  const ordered = highlights.filter(highlight => highlight.bookId === book.id && clean(highlight.highlightedText))
    .map(highlight => ({ highlight, saved: savedLocation(highlight), order: chapterOrder(highlight.chapterId ?? "") }))
    .sort((a, b) => compare(a.order, b.order) || compare(a.saved.start, b.saved.start) || compare(a.highlight.createdAt, b.highlight.createdAt) || (a.highlight.id < b.highlight.id ? -1 : 1));
  return {
    title: oneLine(book.title), author: oneLine(book.author),
    highlights: ordered.map(({ highlight, saved }) => ({ text: clean(highlight.highlightedText), note: saved.note, chapter: saved.chapter,
      color: HIGHLIGHT_COLOR_NAMES[highlight.colorLabel] ?? "", createdAt: dateOf(highlight.createdAt) })),
    bookmarkNotes: bookmarks.filter(bookmark => bookmark.bookId === book.id && clean(bookmark.note))
      .sort((a, b) => compare(a.createdAt, b.createdAt) || (a.id < b.id ? -1 : 1))
      .map(bookmark => ({ ...savedMarker(bookmark), note: clean(bookmark.note), createdAt: dateOf(bookmark.createdAt) })),
    ...(sentences.length ? { sentences: sentences.map(item => ({ chapter: oneLine(item.chapter), text: oneLine(item.text) })).filter(item => item.text) } : {}),
  };
}

export function exportCounts(books: ExportedBook[]): { books: number; highlights: number; notes: number; bookmarkNotes: number; sentences: number } {
  const highlights = books.flatMap(book => book.highlights), bookmarkNotes = books.reduce((total, book) => total + book.bookmarkNotes.length, 0);
  return { books: books.length, highlights: highlights.length, notes: highlights.filter(item => item.note).length, bookmarkNotes, sentences: books.reduce((total, book) => total + (book.sentences?.length ?? 0), 0) };
}

export function buildHighlightExport(books: ExportedBook[], format: TextExportFormat): string {
  return format === "readwise" ? readwiseCsv(books) : format === "markdown" ? markdown(books) : plainText(books);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Data e hora do aparelho, como no resto do app. */
function localDate(value: number | null): string {
  if (value === null) return "";
  const date = new Date(value);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const details = (item: ExportedHighlight) => [item.color && `Cor: ${item.color}`, localDate(item.createdAt)].filter(Boolean).join(" · ");
const NO_CHAPTER = "Sem capítulo registrado";
const heading = (book: ExportedBook) => book.title || "Livro sem título";

/**
 * Texto da pessoa e do livro dentro do Markdown: nada pode virar título, lista, link, etiqueta, fórmula ou comentário no Notion e no
 * Obsidian. Recuos no começo da linha saem, porque virariam bloco de código.
 */
export function escapeMarkdown(value: string): string {
  return value.split("\n").map(line => line.trim()
    .replace(/[\\`*_[\]<>#|~$]/g, "\\$&")
    .replace(/={2,}|%{2,}|\^/g, run => [...run].map(letter => `\\${letter}`).join(""))
    .replace(/&(?=#?\w+;)/g, "\\&")
    .replace(/^(?:[-+=](?=[-+=\s]|$)|:(?=::))/, "\\$&")
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2")).join("\n");
}

/** Dois espaços no fim mantêm a quebra de linha (versos, diálogos, listas da nota). */
const lines = (value: string, prefix = "") => escapeMarkdown(value).split("\n").map((line, index, all) => (prefix + line).trimEnd() + (line && index < all.length - 1 && all[index + 1] ? "  " : "")).join("\n");

function markdown(books: ExportedBook[]): string {
  const level = books.length > 1 ? "##" : "#";
  const parts = books.length > 1 ? ["# Grifos e notas"] : [];
  for (const book of books) {
    parts.push(`${level} ${escapeMarkdown(heading(book))}`);
    if (book.author) parts.push(`Autor: ${escapeMarkdown(book.author)}`);
    if (book.sentences?.length) parts.push(`${level}# ${SENTENCES_TITLE}`, ...book.sentences.map(item => `**${escapeMarkdown(item.chapter || NO_CHAPTER)}:** ${escapeMarkdown(item.text)}`));
    let chapter: string | null = null;
    for (const item of book.highlights) {
      if (item.chapter !== chapter) { chapter = item.chapter; parts.push(`${level}# ${escapeMarkdown(chapter || NO_CHAPTER)}`); }
      parts.push(lines(item.text, "> "));
      if (item.note) parts.push(`**Nota:** ${lines(item.note)}`);
      if (details(item)) parts.push(details(item));
      parts.push("---");
    }
    if (book.bookmarkNotes.length) {
      parts.push(`${level}# Notas dos marcadores`);
      for (const item of book.bookmarkNotes) {
        const place = [...new Set([item.name, item.place].filter(Boolean))].map(escapeMarkdown).join(" · ");
        if (place) parts.push(`**${place}**`);
        parts.push(lines(item.note));
        if (item.createdAt !== null) parts.push(localDate(item.createdAt));
        parts.push("---");
      }
    }
  }
  return parts.join("\n\n") + "\n";
}

function plainText(books: ExportedBook[]): string {
  const blocks = books.map(book => {
    const parts = [[heading(book), book.author].filter(Boolean).join("\n")];
    if (book.sentences?.length) parts.push([SENTENCES_TITLE, ...book.sentences.map(item => `${item.chapter || NO_CHAPTER}: ${item.text}`)].join("\n"));
    for (const item of book.highlights) {
      parts.push([item.chapter || NO_CHAPTER, item.text, item.note && `Nota: ${item.note}`, details(item)].filter(Boolean).join("\n"));
    }
    if (book.bookmarkNotes.length) {
      parts.push("Notas dos marcadores");
      for (const item of book.bookmarkNotes) parts.push([[...new Set([item.name, item.place].filter(Boolean))].join(" · "), item.note, localDate(item.createdAt)].filter(Boolean).join("\n"));
    }
    return parts.join("\n\n");
  });
  return blocks.join("\n\n" + "=".repeat(20) + "\n\n") + "\n";
}

/**
 * Colunas da importação por CSV do Readwise. A página oficial que as lista pede login; a ordem e os nomes vêm de páginas de terceiros
 * que concordam entre si. Fontes e limites em `docs/context/reader.md`. "Location" fica vazia: um grifo não tem página, e o Readwise usa
 * então a ordem do arquivo, que é a ordem de leitura.
 */
export const READWISE_COLUMNS = ["Highlight", "Title", "Author", "Note", "Location", "Date"] as const;
/** Limite por texto que o Readwise informa para a API. O do CSV não é público: o app avisa, mas nunca corta. */
export const READWISE_API_TEXT_LIMIT = 8191;

/** Data e hora em UTC, sem fuso, como as páginas descrevem. */
function readwiseDate(value: number | null): string {
  return value === null ? "" : new Date(value).toISOString().slice(0, 19).replace("T", " ");
}

/** No Readwise, uma nota que começa com ponto vira etiqueta, título ou junção de trechos. A nota da pessoa continua sendo só uma nota. */
export function readwiseNote(note: string): string {
  return /^\s*\./.test(note) ? `Nota: ${note}` : note;
}

/**
 * Campo do CSV. Um arquivo aberto numa planilha não pode executar uma fórmula vinda do livro: o hífen inicial (comum em diálogos) vira
 * travessão curto, quase igual, e os outros sinais de fórmula ganham um espaço invisível ao lado, sem mudar as palavras.
 */
export function readwiseField(value: string): string {
  const safe = value.replace(/^-/, "–").replace(/^(?=[=+@])/, "\u2060");
  return `"${safe.replace(/"/g, '""')}"`;
}

function readwiseCsv(books: ExportedBook[]): string {
  const rows = books.flatMap(book => book.highlights.map(item =>
    [item.text, heading(book), book.author, readwiseNote(item.note), "", readwiseDate(item.createdAt)].map(readwiseField).join(",")));
  return [READWISE_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

export function longReadwiseTexts(books: ExportedBook[]): number {
  return books.flatMap(book => book.highlights).filter(item => item.text.length > READWISE_API_TEXT_LIMIT || readwiseNote(item.note).length > READWISE_API_TEXT_LIMIT).length;
}

/** Nome simples, que funciona em qualquer aparelho: "aldus-grifos-dom-casmurro-2026-11-30.md". */
export function highlightExportName(title: string | null, format: HighlightExportFormat, now: number): string {
  const slug = (title ?? "todos-os-livros").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "") || "livro";
  const date = new Date(now);
  return `aldus-grifos-${slug}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.${EXPORT_FILES[format].extension}`;
}
