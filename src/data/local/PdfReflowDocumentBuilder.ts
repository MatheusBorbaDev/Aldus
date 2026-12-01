import {
  PdfReflowBlock,
  PdfReflowChapter,
  PdfReflowDocument,
  PdfReflowDerivation,
  PdfReflowImage,
  PdfReflowPageData,
  PdfReflowTextItem,
  PdfReflowTocEntry,
} from "@/src/domain/types/pdfReader";
import { StoredChapter } from "@/src/domain/entities/LibraryBook";
import { validateReflowPagesSteps } from "./pdfReflowQuality";
import { runCooperatively } from "@/src/core/utils/cooperativeWork";

interface VisualLine {
  pageNumber: number;
  pageHeight: number;
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  pageLeft: number;
}

interface FlowParagraph {
  /**
   * Pieces of the paragraph, joined only when it is flushed (18/11/2026). Joining the whole text at every line made a long
   * paragraph (footnotes run together) quadratic: about 4.5 min of "Montando documento" for a 1,144-page PDF on the Redmi.
   */
  parts: string[];
  pageNumber: number;
  x: number;
  y: number;
  fontSize: number;
  pageLeft: number;
}

export function buildPdfReflowDocument(
  pages: PdfReflowPageData[],
  pageCount: number,
  derivation?: PdfReflowDerivation
): PdfReflowDocument {
  const steps = buildReflowSteps(pages, pageCount, derivation);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export async function buildPdfReflowDocumentAsync(pages: PdfReflowPageData[], pageCount: number, signal: AbortSignal, derivation?: PdfReflowDerivation): Promise<PdfReflowDocument> {
  return runCooperatively(buildReflowSteps(pages, pageCount, derivation), signal);
}

function* buildReflowSteps(pages: PdfReflowPageData[], pageCount: number, derivation?: PdfReflowDerivation): Generator<void, PdfReflowDocument> {
  const extractionQuality = yield* validateReflowPagesSteps(pages, pageCount);
  const chapters: PdfReflowChapter[] = [{ id: "chapter-0", title: "Início", blocks: [] }];
  const pageLines: Array<{ page: PdfReflowPageData; lines: VisualLine[] }> = [];
  for (const page of pages) { pageLines.push({ page, lines: groupTextItems(page) }); yield; }
  const repeatedHeaders = findRepeatedPageFurniture(pageLines);
  const toc: PdfReflowTocEntry[] = [];
  const textPages = new Set<number>();
  const imagePages = new Set<number>();
  let characterCount = 0;
  let tocMode = false;
  let paragraph: FlowParagraph | null = null;

  const flushParagraph = () => {
    if (!paragraph) return;
    const text = normalizeText(paragraph.parts.join(""));
    if (text) {
      characterCount += text.length;
      chapters[chapters.length - 1].blocks.push({
        type: "paragraph",
        text,
        pageNumber: paragraph.pageNumber,
      });
      textPages.add(paragraph.pageNumber);
    }
    paragraph = null;
  };

  for (const { page, lines } of pageLines) {
    yield;
    const bodyFontSize = median(lines.filter((line) => line.text.length > 35).map((line) => line.fontSize));
    const dropCapImages = new Set(
      page.images.filter((image) => isDropCapImage(image, page, lines))
    );
    const events: Array<{ kind: "line"; line: VisualLine } | { kind: "image"; image: PdfReflowImage }> = [
      ...lines.map((line) => ({ kind: "line" as const, line })),
      ...page.images.map((image) => ({ kind: "image" as const, image })),
    ].sort((first, second) => eventY(first) - eventY(second));

    for (const event of events) {
      yield;
      if (event.kind === "image") {
        flushParagraph();
        if (event.image.width < 24 || event.image.height < 24) continue;
        chapters[chapters.length - 1].blocks.push({
          type: "image",
          src: event.image.src,
          alt: dropCapImages.has(event.image) ? "Letra capitular decorativa" : "Ilustração",
          presentation: dropCapImages.has(event.image) ? "drop-cap" : undefined,
          pageNumber: page.pageNumber,
        });
        imagePages.add(page.pageNumber);
        continue;
      }

      const line = event.line;
      const text = normalizeText(line.text);
      if (!text || isRepeatedPageFurniture(text, page.pageNumber, line.y, line.pageHeight, repeatedHeaders)) continue;

      if (/^(?:SUM[AÁ]RIO|[ÍI]NDICE|CONTENTS|TABLE OF CONTENTS)$/i.test(text)) {
        flushParagraph();
        tocMode = true;
        continue;
      }

      const tocEntry = tocMode ? parseTocEntry(text) : null;
      if (tocEntry) {
        flushParagraph();
        toc.push(tocEntry);
        continue;
      }

      if (/^\d{1,4}$/.test(text) && (line.y < line.pageHeight * 0.1 || line.y > line.pageHeight * 0.9)) continue;

        const chapterHeading = normalizeChapterHeading(text);
      const chapterKey = getChapterHeadingKey(chapterHeading);
      if (chapterKey) {
        tocMode = false;
        const currentChapter = chapters[chapters.length - 1];
        // Running chapter labels are repeated in this PDF's page furniture. Check
        // them before flushing: they must not split a paragraph at a page edge.
        if (getChapterHeadingKey(currentChapter.title) === chapterKey) continue;
        flushParagraph();
        if (currentChapter.blocks.length > 0) {
          chapters.push({ id: `chapter-${chapters.length}`, title: chapterHeading, blocks: [] });
        } else {
          currentChapter.title = chapterHeading;
        }
        chapters[chapters.length - 1].blocks.push({
          type: "heading",
          text: chapterHeading,
          level: 1,
          pageNumber: page.pageNumber,
        });
        continue;
      }

      if (tocMode) {
        tocMode = false;
      }

      if (isLikelyHeading(line, bodyFontSize)) {
        flushParagraph();
        chapters[chapters.length - 1].blocks.push({
          type: "heading",
          text,
          level: line.fontSize >= bodyFontSize * 1.5 ? 1 : 2,
          pageNumber: page.pageNumber,
        });
        characterCount += text.length;
        textPages.add(page.pageNumber);
        continue;
      }

      const next: FlowParagraph = { parts: [text], pageNumber: page.pageNumber, x: line.x, y: line.y, fontSize: line.fontSize, pageLeft: line.pageLeft };
      if (!paragraph || shouldStartParagraph(paragraph, next)) {
        flushParagraph();
        paragraph = next;
      } else {
        appendWrappedLine(paragraph.parts, text);
        paragraph.pageNumber = page.pageNumber;
        paragraph.y = line.y;
        paragraph.pageLeft = line.pageLeft;
      }
    }
  }
  flushParagraph();

  const minimumText = Math.max(500, pageCount * 20);
  const classification = characterCount < minimumText
    ? "image-based"
    : imagePages.size > 0
    ? "mixed"
    : "text-based";

  return {
    extractionQuality,
    derivation: derivation ?? {
      version: 1,
      source: "text-extraction",
      validationVersion: 1,
      ocrPageCount: 0,
      ocrPages: [],
    },
    classification,
    pageCount,
    textPageCount: textPages.size,
    imagePageCount: imagePages.size,
    characterCount,
    chapters: chapters.filter((chapter) => chapter.blocks.length > 0),
    toc: deduplicateTocEntries(toc),
  };
}

function isDropCapImage(
  image: PdfReflowImage,
  page: PdfReflowPageData,
  lines: VisualLine[]
): boolean {
  if (
    image.width <= 0 ||
    image.height / image.width < 1.7 ||
    image.width > page.pageWidth * 0.22 ||
    image.height > page.pageHeight * 0.3 ||
    image.x > page.pageWidth * 0.3
  ) return false;

  return lines.some((line) => {
    const text = line.text.trim();
    if (!/^\p{Ll}/u.test(text)) return false;
    const lineTop = line.pageHeight - line.y - line.fontSize;
    const lineBottom = line.pageHeight - line.y;
    const overlapsFirstLine = image.y <= lineBottom && image.y + image.height >= lineTop;
    const startsBesideImage =
      line.x - line.pageLeft >= line.fontSize * 1.8 &&
      image.x <= line.pageLeft + line.fontSize * 2.8 &&
      image.x + image.width >= line.x - line.fontSize * 1.5 &&
      image.x + image.width <= line.x + line.fontSize * 2.5;
    return overlapsFirstLine && startsBesideImage;
  });
}

function groupTextItems(page: PdfReflowPageData): VisualLine[] {
  const items = page.textItems
    .map((item) => ({ ...item, fontSize: Math.max(6, item.height || 12) }))
    .sort((first, second) => second.y - first.y || first.x - second.x);
  const lines: Array<{ y: number; items: typeof items }> = [];

  for (const item of items) {
    let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= Math.max(2, item.fontSize * 0.16));
    if (!line) {
      line = { y: item.y, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  const pageLeft = lines.length ? Math.min(...lines.map((line) => Math.min(...line.items.map((item) => item.x)))) : 0;
  return lines.map((line) => {
    const sortedItems = line.items.sort((first, second) => first.x - second.x);
    return {
      pageNumber: page.pageNumber,
      pageHeight: page.pageHeight,
      text: reconstructLine(sortedItems),
      x: sortedItems[0]?.x ?? 0,
      y: line.y,
      width: sortedItems.reduce((right, item) => Math.max(right, item.x + item.width), 0) - (sortedItems[0]?.x ?? 0),
      fontSize: median(sortedItems.map((item) => item.fontSize)),
      pageLeft,
    };
  }).sort((first, second) => second.y - first.y || first.x - second.x);
}

function reconstructLine(items: Array<PdfReflowTextItem & { fontSize: number }>): string {
  if (isTrackedGlyphLine(items)) {
    const fragments = items.map((item) => ({
      text: compactSpacedLetters(item.text).replace(/\s+/g, "").trim(),
      x: item.x,
      right: item.x + item.width,
    })).filter((item) => item.text);
    const gaps = fragments.slice(1).map((item, index) => item.x - fragments[index].right).filter((gap) => gap > 0);
    const typicalGap = median(gaps.filter((gap) => gap <= items[0].fontSize * 1.2)) || median(gaps);
    const trackingGap = typicalGap || 0;
    const wordGap = Math.max(items[0].fontSize * 0.9, trackingGap * 1.9);
    return fragments.map((item, index) => `${index > 0 && item.x - fragments[index - 1].right > wordGap ? " " : ""}${item.text}`).join("");
  }

  let result = "";
  let previousRight = 0;
  let previousText = "";
  for (const item of items) {
    const text = compactSpacedLetters(item.text);
    if (!text) continue;
    const gap = item.x - previousRight;
    const wordGap = Math.max(1, item.fontSize * 0.2);
    const needsSpace = result.length > 0 &&
      !/\s$/.test(result) &&
      !/^\s/.test(text) &&
      gap > wordGap &&
      !isPunctuationStart(text) &&
      !isOpeningPunctuationEnd(result);
    result += `${needsSpace ? " " : ""}${text}`;
    previousRight = item.x + item.width;
    previousText = text;
  }
  return result || previousText;
}

function isTrackedGlyphLine(items: Array<PdfReflowTextItem & { fontSize: number }>): boolean {
  const letters = items.filter((item) => /\p{L}/u.test(item.text));
  if (letters.length < 5) return false;
  const shortFragments = letters.filter((item) => compactSpacedLetters(item.text).replace(/\s/g, "").length <= 2).length;
  const gaps = letters.slice(1).map((item, index) => item.x - (letters[index].x + letters[index].width));
  const largeGaps = gaps.filter((gap) => gap > Math.max(2, letters[0].fontSize * 0.22)).length;
  return shortFragments / letters.length >= 0.8 && largeGaps / Math.max(1, gaps.length) >= 0.6;
}

function shouldStartParagraph(previous: FlowParagraph, next: FlowParagraph): boolean {
  if (previous.pageNumber !== next.pageNumber) {
    const startsIndented = next.x - next.pageLeft > Math.max(18, next.fontSize * 1.1);
    return startsIndented && /[.!?]["”’')\]]*$/u.test(paragraphEnd(previous.parts).trim());
  }
  const verticalGap = previous.y - next.y;
  const lineHeight = Math.max(previous.fontSize, next.fontSize);
  const startsIndented = next.x - next.pageLeft > Math.max(18, lineHeight * 1.1);
  return verticalGap > lineHeight * 2.2 || (startsIndented && /[.!?]["”’')\]]*$/u.test(paragraphEnd(previous.parts).trim()));
}

/** The last characters of the paragraph, across pieces: every rule here looks only at how the text ends. */
function paragraphEnd(parts: string[], length = 64): string {
  let end = "";
  for (let index = parts.length - 1; index >= 0 && end.length < length; index--) end = parts[index] + end;
  return end.slice(-length);
}

/**
 * Same result as joining the whole text with the next line (hyphenated word rejoined, soft hyphen and trailing space dropped,
 * otherwise one space), but touching only the end of the last piece: linear in the size of the book.
 */
function appendWrappedLine(parts: string[], next: string): void {
  const last = parts.length - 1;
  if (/[\p{L}][\-\u00ad]$/u.test(paragraphEnd(parts, 2)) && /^\p{Ll}/u.test(next)) {
    parts[last] = parts[last].slice(0, -1);
    parts.push(next);
    return;
  }
  parts[last] = parts[last].replace(/[\u00ad]$/u, "").trimEnd();
  parts.push(` ${next.trimStart()}`);
}

function isPunctuationStart(text: string): boolean {
  return /^[,.;:!?%)\]}»”’]/u.test(text);
}

function isOpeningPunctuationEnd(text: string): boolean {
  return /[([{«“‘]$/u.test(text.trimEnd());
}

function eventY(event: { kind: "line"; line: VisualLine } | { kind: "image"; image: PdfReflowImage }): number {
  return event.kind === "line" ? event.line.pageHeight - event.line.y : event.image.y;
}

function findRepeatedPageFurniture(pages: Array<{ page: PdfReflowPageData; lines: VisualLine[] }>): Set<string> {
  const seen = new Map<string, Set<number>>();
  for (const { page, lines } of pages) {
    for (const line of lines) {
      if (line.y > page.pageHeight * 0.12 && line.y < page.pageHeight * 0.88) continue;
      const key = normalizeText(line.text).toLocaleLowerCase("pt-BR");
      if (key.length < 4 || key.length > 80) continue;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)!.add(page.pageNumber);
    }
  }
  const threshold = Math.max(4, Math.ceil(pages.length * 0.12));
  return new Set([...seen].filter(([, pageNumbers]) => pageNumbers.size >= threshold).map(([key]) => key));
}

function isRepeatedPageFurniture(
  text: string,
  pageNumber: number,
  y: number,
  pageHeight: number,
  repeatedHeaders: Set<string>
): boolean {
  if (y > pageHeight * 0.12 && y < pageHeight * 0.88) return false;
  return repeatedHeaders.has(normalizeText(text).toLocaleLowerCase("pt-BR")) || /^\d{1,4}$/.test(text);
}

function parseTocEntry(text: string): PdfReflowTocEntry | null {
  const normalized = normalizeText(text).replace(/[.…·]{2,}\s*/gu, " ");
  const match = normalized.match(/^(CAP[IÍ]TULO|CHAPTER)\s+([IVXLCDM]+|\d+)(?:\s+(.+?))?\s+(\d{1,4})$/i);
  if (!match) return null;
  const title = match[3]?.replace(/[.…·]+$/gu, "").trim();
  return {
    title: `${match[1]} ${match[2]}${title ? ` ${title}` : ""}`,
    pageNumber: Number(match[4]),
  };
}

function deduplicateTocEntries(entries: PdfReflowTocEntry[]): PdfReflowTocEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = `${getChapterHeadingKey(entry.title)}:${entry.pageNumber}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isLikelyHeading(line: VisualLine, bodyFontSize: number): boolean {
  return line.text.trim().length >= 3 && line.text.length <= 100 && bodyFontSize > 0 && line.fontSize >= bodyFontSize * 1.35;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.floor(sorted.length / 2)];
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Junta só palavras com letras espaçadas ("C A P Í T U L O"), nunca as palavras de uma letra de uma frase ("a e e a"; REFLOW 03, 01/12/2026). */
function compactSpacedLetters(value: string): string {
  const tokens = value.trim().split(/\s+/u);
  const single = (token: string | undefined) => /^\p{L}$/u.test(token ?? ""), upper = (token: string | undefined) => /^\p{Lu}$/u.test(token ?? "");
  const mostlyLetters = tokens.filter(single).length >= tokens.length * 0.6;
  const joined = new Set<number>();
  for (let start = 0; start < tokens.length;) {
    if (!single(tokens[start])) { start += 1; continue; }
    let end = start + 1;
    // "P R E F Á C I O a edição": depois de duas maiúsculas, uma minúscula começa outra palavra.
    while (single(tokens[end]) && !(end - start >= 2 && upper(tokens[end - 1]) && upper(tokens[end - 2]) && !upper(tokens[end]))) end += 1;
    const run = tokens.slice(start, end), capital = run.length >= 3 && /^\p{Lu}\p{L}{2,}$/u.test(tokens[end] ?? "");
    // Uma palavra espaçada tem consoante; "a e e a" são palavras. No meio de uma frase, só maiúsculas contam.
    if ((run.length >= 4 || capital) && run.some((letter) => /[^\P{L}aeiouyàáâãäèéêëìíîïòóôõöùúûüýÿ]/iu.test(letter)) && (mostlyLetters || run.every(upper))) {
      for (let index = start + 1; index < end; index += 1) if (!(/\p{Ll}$/u.test(tokens[index - 1]) && upper(tokens[index]))) joined.add(index);
      if (capital) joined.add(end);
      if (start > 0 && upper(run[0]) && /^\p{Lu}{2,3}$/u.test(tokens[start - 1])) joined.add(start);
    }
    start = end;
  }
  const compact = joined.size ? tokens.reduce((output, token, index) => output + (index && !joined.has(index) ? " " : "") + token, "") : value;
  return compact.replace(/^(CAP[IÍ]TULO|CHAPTER)(?=[IVXLCDM0-9])/i, "$1 ");
}

function normalizeChapterHeading(value: string): string {
  const compact = compactSpacedLetters(normalizeText(value));
  const match = compact.match(/^(CAP[IÍ]TULO|CHAPTER)\s+((?:[IVXLCDM]\s*)+|\d+)/i);
  return match ? `${match[1]} ${match[2].replace(/\s+/g, "")}` : compact;
}
export function toStoredReflowChapters(
  bookId: string,
  document: PdfReflowDocument
): StoredChapter[] {
  const steps = storedChapterSteps(bookId, document);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

export function toStoredReflowChaptersAsync(bookId: string, document: PdfReflowDocument, signal?: AbortSignal): Promise<StoredChapter[]> {
  return runCooperatively(storedChapterSteps(bookId, document), signal);
}

function* storedChapterSteps(bookId: string, document: PdfReflowDocument): Generator<void, StoredChapter[]> {
  const chapters: StoredChapter[] = [];
  for (const [chapterIndex, chapter] of document.chapters.entries()) {
    const toc = chapterIndex === 0 && document.toc.length
      ? `<nav class="reader-toc"><h1>Sumário</h1><ol>${document.toc.map((entry) => {
          const targetIndex = document.chapters.findIndex((candidate) => getChapterHeadingKey(candidate.title) === getChapterHeadingKey(entry.title));
          const target = targetIndex >= 0 ? targetIndex : 0;
          return `<li><a href="#epub-chapter-${target}">${escapeHtml(entry.title)}</a></li>`;
        }).join("")}</ol></nav>`
      : "";
    const fragments: string[] = [];
    for (const block of chapter.blocks) {
      yield;
      if (block.type === "image" && block.src) {
        const className = block.presentation === "drop-cap" ? " class=\"pdf-reflow-drop-cap\"" : "";
        const src = yield* escapeHtmlSteps(block.src, true);
        const alt = yield* escapeHtmlSteps(block.alt ?? "Ilustração", true);
        fragments.push(`<figure${className}><img data-pdf-reflow-image="true" src="${src}" alt="${alt}" /></figure>`);
      } else if (block.type === "heading") {
        const level = Math.min(3, Math.max(1, block.level ?? 2));
        const text = yield* escapeHtmlSteps(block.text ?? "");
        fragments.push(`<h${level}>${text}</h${level}>`);
      } else {
        const text = yield* escapeHtmlSteps(block.text ?? "");
        fragments.push(`<p>${text}</p>`);
      }
    }
    const blocks = fragments.join("\n");

    chapters.push({
      id: `${bookId}-reflow-${chapterIndex}`,
      bookId,
      chapterIndex,
      title: chapter.title,
      startCfi: null,
      endCfi: null,
      characterCount: chapter.blocks.reduce((total, block) => total + (block.text?.length ?? 0), 0),
      html: `<body><article>${toc}${blocks}</article></body>`,
    });
  }
  return chapters;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function* escapeHtmlSteps(value: string, attribute = false): Generator<void, string> {
  const parts: string[] = [];
  for (let start = 0; start < value.length; start += 16384) {
    const part = escapeHtml(value.slice(start, start + 16384));
    parts.push(attribute ? part.replace(/"/g, "&quot;") : part);
    yield;
  }
  return parts.join("");
}

function getChapterHeadingKey(value: string): string | null {
  const normalized = normalizeChapterHeading(value);
  const match = normalized.match(/^(CAP[IÍ]TULO|CHAPTER)\s+([IVXLCDM]+|\d+)/i);
  if (!match) return null;
  const label = match[1].toLocaleUpperCase("pt-BR").replace("Í", "I");
  const ordinal = /^\d+$/.test(match[2]) ? Number(match[2]) : romanToNumber(match[2]);
  return Number.isFinite(ordinal) ? `${label}:${ordinal}` : null;
}

function romanToNumber(roman: string): number {
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let index = 0; index < roman.length; index += 1) {
    const current = values[roman[index].toUpperCase()] ?? 0;
    const next = values[roman[index + 1]?.toUpperCase()] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}
