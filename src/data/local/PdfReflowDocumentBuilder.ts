import {
  PdfReflowBlock,
  PdfReflowChapter,
  PdfReflowDocument,
  PdfReflowDerivation,
  PdfReflowImage,
  PdfReflowPageData,
  PdfReflowTableCell,
  PdfReflowTextItem,
  PdfReflowTocEntry,
  PdfTextStyle,
} from "@/src/domain/types/pdfReader";
import { StoredChapter } from "@/src/domain/entities/LibraryBook";
import { validateReflowPagesSteps } from "./pdfReflowQuality";
import { runCooperatively } from "@/src/core/utils/cooperativeWork";
import { bodyFont, findPageFurniture, findTables, HyphenWords, inkLength, LineCell, MARGIN, median, placeImages, readPageLines, startsParagraph, styleRanges, VisualLine } from "./pdfReflowLayout";

interface FlowParagraph {
  /**
   * Pieces of the paragraph, joined only when it is flushed (18/11/2026). Joining the whole text at every line made a long
   * paragraph (footnotes run together) quadratic: about 4.5 min of "Montando documento" for a 1,144-page PDF on the Redmi.
   */
  parts: string[];
  pageNumber: number;
  last: VisualLine;
  count: number;
  /** Estilos de cada linha e quantas letras dela ficaram (o hífen da quebra pode sair). */
  styles: Array<{ codes: string; length: number }>;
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
  const columns: number[] = [];
  for (const page of pages) { pageLines.push({ page, lines: readPageLines(page, reconstructLine, columns) }); yield; }
  const furniture = findPageFurniture(pageLines);
  const words = new HyphenWords();
  // A palavra da capitular ainda pode estar junta ou separada: ela não serve de prova.
  for (const { lines } of pageLines) { for (const line of lines) words.add(line.capital ? line.text.replace(/^\S+/u, "") : line.text); yield; }
  for (const { lines } of pageLines) for (const line of lines) {
    if (!line.capital) continue;
    const rest = line.text.slice(line.capital.text.length);
    line.text = `${line.capital.text}${line.capital.spaced || words.separates(line.capital.text, rest) ? " " : ""}${rest}`;
  }
  const documentFont = bodyFont(pageLines.flatMap(({ lines }) => lines.filter((line) => !line.note)));
  const toc: PdfReflowTocEntry[] = [];
  const textPages = new Set<number>();
  const imagePages = new Set<number>();
  let characterCount = 0;
  let tocMode = false;
  let tocTitle: PdfReflowBlock | null = null;
  // Título de capítulo em maiúsculas que ainda pode continuar na linha de baixo.
  let openTitle: { line: VisualLine; block: PdfReflowBlock } | null = null;
  let paragraph: FlowParagraph | null = null;

  let note: FlowParagraph | null = null;
  // Notas e imagens que apareceram no meio de uma frase esperam o parágrafo terminar, para não cortá-lo.
  const waiting: PdfReflowBlock[] = [];
  const blockOf = (flow: FlowParagraph): PdfReflowBlock | null => {
    const text = normalizeText(flow.parts.join(""));
    if (!text) return null;
    characterCount += text.length;
    textPages.add(flow.pageNumber);
    const styles = flow.styles.some((line) => line.codes) ? styleRanges(text, flow.styles.map((line) => (line.codes || "0".repeat(line.length)).slice(0, line.length)).join("")) : undefined;
    return { type: "paragraph", text, ...(styles ? { styles } : {}), pageNumber: flow.pageNumber };
  };
  const flushNote = () => {
    const block = note && blockOf(note);
    if (block) waiting.push(block);
    note = null;
  };
  const flushParagraph = () => {
    flushNote();
    const block = paragraph && blockOf(paragraph);
    const { blocks } = chapters[chapters.length - 1];
    if (block) blocks.push(block);
    blocks.push(...waiting.splice(0));
    paragraph = null;
  };
  const isOpen = () => paragraph !== null && !/[.!?…:;]["”’»')\]]*[⁰¹²³⁴⁵⁶⁷⁸⁹]*$/u.test(paragraphEnd(paragraph.parts).trim());
  const tableOf = (rows: LineCell[][], pageNumber: number): PdfReflowBlock => {
    const bold = (cell: LineCell) => !cell.text || (/^[13]+$/u.test(cell.styles) && cell.styles.length === inkLength(cell.text));
    const header = rows[0].every(bold) && !rows[1].every(bold);
    const cells = rows.map((row, at) => row.map((cell): PdfReflowTableCell => {
      const styles = styleRanges(cell.text, cell.styles, header && at === 0 ? 2 : 3);
      return { text: cell.text, ...(styles ? { styles } : {}) };
    }));
    return { type: "table", text: tableText(cells), rows: cells, ...(header ? { header } : {}), pageNumber };
  };
  const endToc = () => {
    // Nenhuma linha do sumário foi reconhecida: o título dele volta a ser texto comum.
    if (tocTitle) { flushParagraph(); chapters[chapters.length - 1].blocks.push(tocTitle); characterCount += tocTitle.text?.length ?? 0; textPages.add(tocTitle.pageNumber); }
    tocTitle = null;
    tocMode = false;
  };

  for (const { page, lines } of pageLines) {
    yield;
    const visible = lines.filter((line) => !furniture.has(line));
    const pageText = visible.reduce((total, line) => total + line.text.length, 0);
    const bodyFontSize = pageText >= 200 ? bodyFont(visible.filter((line) => !line.note)) : documentFont;
    const dropCapImages = new Set(page.images.filter((image) => !image.formula && isDropCapImage(image, page, lines)));
    const placed = placeImages(visible, page.images);
    const tables = findTables(visible, pages.length, (line) => getChapterHeadingKey(line.text) !== null);
    const events: Array<{ kind: "line"; line: VisualLine; after?: VisualLine } | { kind: "image"; image: PdfReflowImage } | { kind: "table"; rows: LineCell[][] }> = [];
    for (let index = 0; index <= visible.length; index += 1) {
      while (placed.length && placed[0].before <= index) events.push({ kind: "image", image: placed.shift()!.image });
      const table = tables.find(({ from, to }) => index >= from && index < to);
      if (table) { if (index === table.from) events.push({ kind: "table", rows: table.rows }); continue; }
      if (index < visible.length) events.push({ kind: "line", line: visible[index], after: visible[index + 1] });
    }

    for (const event of events) {
      yield;
      if (event.kind === "image") {
        const { formula } = event.image;
        if (!formula && (event.image.width < 24 || event.image.height < 24)) continue;
        const dropCap = dropCapImages.has(event.image);
        const block: PdfReflowBlock = {
          type: "image",
          src: event.image.src,
          alt: dropCap ? "Letra capitular decorativa" : event.image.alt ?? "Ilustração",
          presentation: dropCap ? "drop-cap" : formula ? "formula" : undefined,
          width: dropCap ? undefined : Math.round(event.image.width),
          pageNumber: page.pageNumber,
        };
        // A fórmula faz parte da frase: fica entre o texto de antes e o de depois.
        if (isOpen() && !dropCap && !formula) { flushNote(); waiting.push(block); }
        else { flushParagraph(); chapters[chapters.length - 1].blocks.push(block); }
        imagePages.add(page.pageNumber);
        continue;
      }

      if (event.kind === "table") {
        flushParagraph();
        if (tocMode) endToc();
        openTitle = null;
        const block = tableOf(event.rows, page.pageNumber);
        chapters[chapters.length - 1].blocks.push(block);
        characterCount += block.text!.length;
        textPages.add(page.pageNumber);
        continue;
      }

      const line = event.line;
      const text = normalizeText(line.text);
      if (!text) continue;

      if (line.note) {
        if (note && !/^(?:\d{1,3}|[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[*†‡]+)[\s.)]/u.test(text) && !startsParagraph(note.last, line, note.count, paragraphEnd(note.parts))) continueFlow(note, line, text, words);
        else { flushNote(); note = openFlow(line, text); }
        continue;
      }

      if (/^(?:SUM[AÁ]RIO|[ÍI]NDICE|CONTENTS|TABLE OF CONTENTS)$/i.test(text)) {
        flushParagraph();
        endToc();
        tocMode = true;
        tocTitle = { type: "heading", text, ...headingStyles(text, line), level: 2, pageNumber: page.pageNumber };
        continue;
      }

      const tocEntry = tocMode ? parseTocEntry(text) : null;
      if (tocEntry) {
        flushParagraph();
        tocTitle = null;
        toc.push(tocEntry);
        continue;
      }

      if (openTitle) {
        const title: { line: VisualLine; block: PdfReflowBlock } = openTitle;
        openTitle = null;
        if (isUpper(text) && !CHAPTER.test(text) && title.line.region === line.region && !startsParagraph(title.line, line, 1, title.block.text!)) {
          const offset = title.block.text!.length + 1, more = headingStyles(text, line).styles?.map((range) => ({ ...range, start: range.start + offset, end: range.end + offset }));
          if (more) title.block.styles = [...(title.block.styles ?? []), ...more];
          title.block.text = `${title.block.text} ${text}`;
          chapters[chapters.length - 1].title = title.block.text;
          openTitle = { line, block: title.block };
          continue;
        }
      }

      if (tocMode) endToc();

      const current = paragraph as FlowParagraph | null;
      const begins = !current || startsParagraph(current.last, line, current.count, paragraphEnd(current.parts));
      // Um título todo em maiúsculas pode ocupar duas linhas; os outros precisam estar separados também da linha de baixo.
      const separate = begins && (isUpper(text) || !event.after || startsParagraph(line, event.after, 1, text));
      const chapterHeading = normalizeChapterHeading(text);
      const chapterKey = getChapterHeadingKey(chapterHeading);
      if (chapterKey && isChapterHeading(chapterHeading, line, bodyFontSize, separate)) {
        const currentChapter = chapters[chapters.length - 1];
        // Running chapter labels are repeated in this PDF's page furniture. Check
        // them before flushing: they must not split a paragraph at a page edge.
        if (getChapterHeadingKey(currentChapter.title) === chapterKey && isRunningLabel(line)) continue;
        flushParagraph();
        if (currentChapter.blocks.length > 0) {
          chapters.push({ id: `chapter-${chapters.length}`, title: chapterHeading, blocks: [] });
        } else {
          currentChapter.title = chapterHeading;
        }
        const block: PdfReflowBlock = { type: "heading", text: chapterHeading, ...headingStyles(chapterHeading, line), level: 1, pageNumber: page.pageNumber };
        chapters[chapters.length - 1].blocks.push(block);
        if (isUpper(chapterHeading)) openTitle = { line, block };
        continue;
      }

      if (isLikelyHeading(line, bodyFontSize)) {
        flushParagraph();
        chapters[chapters.length - 1].blocks.push({
          type: "heading",
          text,
          ...headingStyles(text, line),
          level: line.fontSize >= bodyFontSize * 1.5 ? 1 : 2,
          pageNumber: page.pageNumber,
        });
        characterCount += text.length;
        textPages.add(page.pageNumber);
        continue;
      }

      if (!current || begins) {
        flushParagraph();
        paragraph = openFlow(line, text);
      } else {
        continueFlow(current, line, text, words);
      }
    }
  }
  endToc();
  flushParagraph();

  // Um bilhete de uma página também é texto; em PDFs longos, pouco texto por página continua indicando páginas digitalizadas.
  const minimumText = Math.max(Math.min(500, pageCount * 60), pageCount * 20);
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

function openFlow(line: VisualLine, text: string): FlowParagraph {
  return { parts: [text], pageNumber: line.pageNumber, last: line, count: 1, styles: [{ codes: line.styles, length: inkLength(text) }] };
}

/** O título já aparece em negrito; só o itálico acrescenta algo. */
function headingStyles(text: string, line: VisualLine): { styles?: PdfTextStyle[] } {
  const styles = styleRanges(text, line.styles, 2);
  return styles ? { styles } : {};
}

function continueFlow(flow: FlowParagraph, line: VisualLine, text: string, words: HyphenWords): void {
  if (appendWrappedLine(flow.parts, text, words)) flow.styles[flow.styles.length - 1].length -= 1;
  flow.styles.push({ codes: line.styles, length: inkLength(text) });
  flow.pageNumber = line.pageNumber;
  flow.last = line;
  flow.count += 1;
}

const isUpper = (text: string): boolean => /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);

function isRunningLabel(line: VisualLine): boolean {
  return line.y <= line.pageHeight * MARGIN || line.y >= line.pageHeight * (1 - MARGIN);
}

/** Um título de capítulo fica sozinho ou tem letra maior. "Capítulo 2 da outra história…" no meio de uma frase é texto. */
function isChapterHeading(heading: string, line: VisualLine, bodyFontSize: number, separate: boolean): boolean {
  const rest = heading.match(CHAPTER)?.[3].trim() ?? "";
  // Linha de sumário: pontinhos, ou um espaço largo, antes do número da página. "UM EPISÓDIO DE 1814" é título.
  if (heading.length > 100 || /[.·…]{3,}\s*\d{1,4}$/u.test(rest) || (line.tabular && /\s\d{1,4}$/u.test(rest))) return false;
  if (/^\p{Ll}/u.test(rest) || (/[,;]$/u.test(rest) && !isUpper(rest))) return false;
  return separate || rest === "" || line.fontSize >= bodyFontSize * 1.1;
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

/** The last characters of the paragraph, across pieces: every rule here looks only at how the text ends. */
function paragraphEnd(parts: string[], length = 64): string {
  let end = "";
  for (let index = parts.length - 1; index >= 0 && end.length < length; index--) end = parts[index] + end;
  return end.slice(-length);
}

/**
 * Same result as joining the whole text with the next line (hyphenated word rejoined, soft hyphen and trailing space dropped,
 * otherwise one space), but touching only the end of the last piece: linear in the size of the book. True when a hyphen was dropped.
 */
function appendWrappedLine(parts: string[], next: string, words: HyphenWords): boolean {
  const last = parts.length - 1;
  if (/[\p{L}][\-\u00ad]$/u.test(paragraphEnd(parts, 2)) && /^\p{Ll}/u.test(next)) {
    const dropped = !words.keeps(paragraphEnd(parts), next);
    if (dropped) parts[last] = parts[last].slice(0, -1);
    parts.push(next);
    return dropped;
  }
  const soft = parts[last].endsWith("\u00ad");
  parts[last] = parts[last].replace(/[\u00ad]$/u, "").trimEnd();
  parts.push(` ${next.trimStart()}`);
  return soft;
}

function isPunctuationStart(text: string): boolean {
  return /^[,.;:!?%)\]}»”’]/u.test(text);
}

function isOpeningPunctuationEnd(text: string): boolean {
  return /[([{«“‘]$/u.test(text.trimEnd());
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

/** Rótulo, número e o resto da linha, que nunca é descartado. O número romano termina antes da próxima palavra ("Capítulo I Livro"). */
const CHAPTER = /^(CAP[IÍ]TULO|Cap[ií]tulo|CHAPTER|Chapter)\s+(\d+(?!\d)|(?:[IVXLCDM]\s*)+(?!\p{L})|[ivxlcdm]+(?!\p{L}))(.*)$/u;

function normalizeChapterHeading(value: string): string {
  const compact = compactSpacedLetters(normalizeText(value));
  const match = compact.match(CHAPTER);
  if (!match) return compact;
  const number = match[2].replace(/\s+/g, ""), space = /\s$/u.test(match[2]) && match[3] ? " " : "";
  return normalizeText(`${match[1]} ${number}${space}${match[3]}`);
}

const tableText = (rows: PdfReflowTableCell[][]): string => rows.flatMap((row) => row.map((cell) => cell.text).filter(Boolean)).join(" ");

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
        const className = block.presentation ? ` class="pdf-reflow-${block.presentation}"` : "";
        const src = yield* escapeHtmlSteps(block.src, true);
        const alt = yield* escapeHtmlSteps(block.alt ?? "Ilustração", true);
        // O tamanho é o do PDF (1 ponto = 4/3 de pixel), e não o número de pixels do arquivo. O leitor limita à largura da tela.
        const style = block.width && Number.isFinite(block.width) ? ` style="width:${Math.round(block.width * 4 / 3)}px"` : "";
        fragments.push(`<figure${className}><img data-pdf-reflow-image="true" src="${src}" alt="${alt}"${style} /></figure>`);
      } else if (block.type === "heading") {
        const level = Math.min(3, Math.max(1, block.level ?? 2));
        const text = yield* styledHtmlSteps(block);
        fragments.push(`<h${level}>${text}</h${level}>`);
      } else if (block.type === "table" && block.rows) {
        const rows: string[] = [];
        for (const [at, row] of block.rows.entries()) {
          const cells: string[] = [], tag = block.header && at === 0 ? ["th scope=\"col\"", "th"] : ["td", "td"];
          // O leitor aplica letra e entrelinha ao <span>; o espaço entre as células separa as palavras na cópia e na busca.
          for (const cell of row) cells.push(`<${tag[0]}><span>${yield* styledHtmlSteps(cell)}</span></${tag[1]}>`);
          rows.push(`<tr>${cells.join(" ")}</tr>`);
        }
        fragments.push(`<table class="pdf-reflow-table"><tbody>${rows.join(" ")}</tbody></table>`);
      } else {
        const text = yield* styledHtmlSteps(block);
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

/** Texto do bloco com `<strong>` e `<em>`. As letras são as mesmas, na mesma ordem: grifos e posições não mudam. */
function* styledHtmlSteps(block: Pick<PdfReflowBlock, "text" | "styles">): Generator<void, string> {
  const text = block.text ?? "", parts: string[] = [];
  let from = 0;
  for (const { start, end, bold, italic } of block.styles ?? []) {
    // Um trecho fora do lugar (registro danificado) é ignorado; o texto continua inteiro.
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < from || end <= start || end > text.length) continue;
    parts.push(yield* escapeHtmlSteps(text.slice(from, start)), bold ? "<strong>" : "", italic ? "<em>" : "");
    parts.push(yield* escapeHtmlSteps(text.slice(start, end)), italic ? "</em>" : "", bold ? "</strong>" : "");
    from = end;
  }
  parts.push(yield* escapeHtmlSteps(text.slice(from)));
  return parts.join("");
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
  const match = normalized.match(CHAPTER);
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
