import { csvField } from "@/src/domain/library/goodreadsCsv";
import { clozeFrontText } from "@/src/domain/study/flashcardCloze";
import { Flashcard, FlashcardCloze, FlashcardKind, FLASHCARD_LIMITS, flashcardExplanation, flashcardKind, flashcardStatement, newFlashcardSource, validateFlashcardContent } from "@/src/domain/types/flashcards";

/**
 * Importar e exportar decks (Estudo 2.0, fase 4, 14/12/2026). Funções puras. Duas saídas: a planilha do Aldus, que volta igual
 * (tipo, gabarito, alternativas, lacunas e etiquetas), e um texto só de frente e verso, separado por tabulação, que o Anki e o
 * Quizlet leem. A entrada aceita as duas e qualquer tabela de duas colunas. Não vão nem vêm: desenhos, imagens, sons, livro de
 * origem e datas de revisão; flashcard importado começa do zero na repetição espaçada.
 */
export const DECK_CSV_MAX_BYTES = 5 * 1024 * 1024;
export const DECK_CSV_MAX_CARDS = 2000;
export const DECK_CSV_COLUMNS = ["Tipo", "Título", "Frente", "Verso", "Gabarito", "Alternativa 1", "Alternativa 2", "Alternativa 3", "Alternativa 4", "Alternativa 5", "Etiquetas"] as const;

/** A figura (15/12/2026) não vai em arquivo: a imagem fica no aparelho. Por isso ela não tem nome de tipo na planilha. */
type FileKind = Exclude<FlashcardKind, "occlusion">;
const KIND_NAMES: Record<FileKind, string> = { question: "Pergunta", cloze: "Lacuna", "true-false": "Verdadeiro ou falso", "multiple-choice": "Alternativas" };
/** Tipo que pode ir para um arquivo de deck; `null` para a figura e para tipos desconhecidos. */
export const fileKind = (card: Flashcard): FileKind | null => { const kind = flashcardKind(card); return kind && kind !== "occlusion" ? kind : null; };
const LETTERS = "ABCDE";

/** A lacuna usa a marca do Anki, `{{c1::trecho}}`, que também volta para o Aldus. */
export function clozeMarkup(text: string, clozes: FlashcardCloze[]): string {
  let out = "", cursor = 0;
  clozes.forEach((cloze, index) => { out += `${text.slice(cursor, cloze.start)}{{c${index + 1}::${text.slice(cloze.start, cloze.end)}}}`; cursor = cloze.end; });
  return out + text.slice(cursor);
}

/** Lê `{{c1::trecho}}` e `{{c1::trecho::dica}}` (a dica sai); sem marca, `null`. */
export function parseClozeMarkup(source: string): { text: string; clozes: FlashcardCloze[] } | null {
  const marker = /\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g;
  const clozes: FlashcardCloze[] = [];
  let text = "", cursor = 0;
  for (const match of source.matchAll(marker)) {
    text += source.slice(cursor, match.index);
    clozes.push({ start: text.length, end: text.length + match[1].length });
    text += match[1]; cursor = match.index! + match[0].length;
  }
  return clozes.length ? { text: text + source.slice(cursor), clozes } : null;
}

const field = (value: string) => { const safe = csvField(value); return safe.includes(";") && !safe.startsWith('"') ? `"${safe}"` : safe; };
const unguard = (value: string) => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value);

/** Planilha do Aldus: ponto e vírgula e marca UTF-8, como o Excel em português abre. Inclui os incompletos, para completar depois. */
export function deckCsv(cards: readonly Flashcard[]): string {
  const rows = cards.flatMap(card => {
    const kind = fileKind(card);
    if (!kind) return [];
    const statement = card.statement ?? card.front;
    const answer = kind === "true-false" ? (typeof card.isTrue === "boolean" ? (card.isTrue ? "Verdadeiro" : "Falso") : "")
      : kind === "multiple-choice" ? LETTERS[card.correctOption ?? -1] ?? "" : "";
    const options = kind === "multiple-choice" ? card.options ?? [] : [];
    return [[KIND_NAMES[kind], card.title ?? "", kind === "cloze" ? clozeMarkup(statement, card.clozes ?? []) : statement, card.explanation ?? (kind === "cloze" ? "" : card.back), answer,
      ...Array.from({ length: FLASHCARD_LIMITS.maxOptions }, (_, index) => options[index] ?? ""), card.tags.join(", ")].map(field).join(";")];
  });
  return "﻿" + [DECK_CSV_COLUMNS.join(";"), ...rows].join("\r\n") + "\r\n";
}

/** Frente e verso de um flashcard completo, em texto, para outros aplicativos. */
function plainSides(card: Flashcard): [string, string] {
  const kind = flashcardKind(card), statement = flashcardStatement(card), note = card.explanation?.trim() ?? "";
  if (kind === "cloze") return [clozeFrontText(card.statement ?? "", card.clozes ?? []), [card.statement ?? "", note].filter(Boolean).join(" — ")];
  if (kind === "true-false") return [`Verdadeiro ou falso: ${statement}`, `${card.isTrue ? "Verdadeiro" : "Falso"}. ${flashcardExplanation(card)}`];
  if (kind === "multiple-choice") {
    const options = (card.options ?? []).map((option, index) => `${LETTERS[index]}) ${option.trim()}`);
    return [`${statement} ${options.join(" ")}`, [options[card.correctOption!], note].filter(Boolean).join(" — ")];
  }
  return [statement, flashcardExplanation(card)];
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
/** Anki e Quizlet: um por linha, frente e verso separados por tabulação. Só os completos; quebras de linha viram espaço. */
export function deckPlainText(cards: readonly Flashcard[]): string {
  return cards.filter(card => fileKind(card) && validateFlashcardContent(card) === null).map(card => plainSides(card).map(oneLine).join("\t")).join("\n") + "\n";
}

type Separator = "\t" | ";" | ",";

/** RFC 4180 com separador escolhido. `clean` é falso quando uma aspa fecha e sobra texto antes do separador, ou nunca fecha. */
function table(source: string, separator: Separator, quotes: boolean): { rows: string[][]; clean: boolean; closed: boolean } {
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false, wasQuoted = false, clean = true;
  const endField = () => { row.push(value); value = ""; wasQuoted = false; };
  const endRow = () => { endField(); if (row.some(cell => cell.trim())) rows.push(row); row = []; };
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') value += char;
      else if (source[index + 1] === '"') { value += '"'; index++; }
      else { quoted = false; wasQuoted = true; }
    } else if (quotes && char === '"' && value === "" && !wasQuoted) quoted = true;
    else if (char === separator) endField();
    else if (char === "\n" || char === "\r") { if (char === "\r" && source[index + 1] === "\n") index++; endRow(); }
    else { if (wasQuoted) clean = false; value += char; }
  }
  if (value !== "" || row.length) endRow();
  return { rows, clean: clean && !quoted, closed: !quoted };
}

/** Escolhe tabulação, ponto e vírgula ou vírgula: o separador que dá duas colunas ou mais ao maior número de linhas. */
function readTable(source: string, forced: Separator | null): string[][] {
  let best: { rows: string[][]; score: number } | null = null;
  for (const separator of forced ? [forced] : (["\t", ";", ","] as Separator[])) {
    let parsed = table(source, separator, true);
    // O Quizlet não protege aspas: com tabulação de verdade no arquivo, elas valem como texto.
    if (separator === "\t" && !parsed.clean && source.includes("\t")) parsed = table(source, separator, false);
    if (!parsed.closed) continue;
    const score = parsed.clean ? parsed.rows.filter(row => row.length > 1).length / Math.max(1, parsed.rows.length) : 0.01;
    if (!best || score > best.score) best = { rows: parsed.rows, score };
  }
  if (!best) throw new Error("O arquivo está incompleto (aspas sem fechar).");
  return best.rows;
}

const key = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const FRONT = new Set(["frente", "front", "pergunta", "question", "termo", "term", "palavra", "word", "texto", "text"]);
const BACK = new Set(["verso", "back", "resposta", "answer", "definicao", "definition", "significado", "meaning", "traducao", "translation", "back extra"]);
const TAGS = new Set(["etiquetas", "tags", "tag"]);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** Texto das exportações em HTML do Anki: quebras viram linha, o resto das marcas sai. Sons e imagens não vêm. */
function plain(value: string): string {
  return value.replace(/\[sound:[^\]]*\]/g, "").replace(/<\/?(?:br|div|p|li)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (match, decimal, hex, name) => {
      const code = decimal ? Number(decimal) : hex ? parseInt(hex, 16) : null;
      return code === null ? ENTITIES[name.toLowerCase()] ?? match : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }).replace(/[ \t]*\n\s*/g, "\n").trim();
}

export interface DeckImportCard {
  kind: FlashcardKind;
  title: string;
  statement: string;
  explanation: string;
  isTrue?: boolean;
  clozes?: FlashcardCloze[];
  options?: string[];
  correctOption?: number;
  tags: string[];
  /** O que falta completar depois; `null` quando já dá para estudar. */
  missing: string | null;
}
export interface DeckImport {
  cards: DeckImportCard[];
  /** Linhas que não entram, com o número da linha da tabela e o motivo. */
  rejected: { line: number; reason: string }[];
  /** Linhas iguais a outra do arquivo ou a um flashcard que já está no deck escolhido. */
  repeated: number;
}

const identity = (card: { kind: FlashcardKind | null; statement: string; explanation: string; clozes?: FlashcardCloze[] }) =>
  JSON.stringify([card.kind, key(card.statement), card.kind === "cloze" ? card.clozes : key(card.explanation)]);

/** Chave para reconhecer, no deck de destino, o que o arquivo repetiria. */
export function deckCardIdentities(cards: readonly Flashcard[]): Set<string> {
  return new Set(cards.map(card => identity({ kind: flashcardKind(card), statement: card.statement ?? card.front, explanation: card.explanation ?? card.back, clozes: card.clozes })));
}

/** Lê o arquivo inteiro sem gravar nada. Falha só quando não há nada para importar ou o arquivo passa dos limites. */
export function parseDeckFile(content: string, existing: ReadonlySet<string> = new Set()): DeckImport {
  if (content.length > DECK_CSV_MAX_BYTES) throw new Error("O arquivo passa de 5 MB.");
  if (content.startsWith("PK\u0003") || content.includes("\u0000")) throw new Error("Este arquivo não é uma tabela de texto. No Anki, exporte como “Notas em texto simples (.txt)”; pacotes .apkg ainda não são aceitos.");
  if (content.includes("\ufffd")) throw new Error("As letras com acento deste arquivo não puderam ser lidas. Salve a planilha como “CSV UTF-8” e tente de novo.");
  let source = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  // O Anki abre o arquivo com linhas "#chave:valor".
  const directives = new Map<string, string>();
  for (let match = /^#([a-z ]+):([^\r\n]*)(?:\r\n|\r|\n|$)/i.exec(source); match; match = /^#([a-z ]+):([^\r\n]*)(?:\r\n|\r|\n|$)/i.exec(source)) {
    directives.set(match[1].toLowerCase(), match[2].trim()); source = source.slice(match[0].length);
  }
  const named: Record<string, Separator> = { tab: "\t", "\t": "\t", semicolon: ";", ";": ";", comma: ",", ",": "," };
  const rows = readTable(source, named[(directives.get("separator") ?? "").toLowerCase()] ?? null);
  const html = directives.get("html") === "true";
  const clean = html ? plain : (value: string) => value.trim();

  const header = (rows[0] ?? []).map(key), own = DECK_CSV_COLUMNS.slice(0, 4).every(name => header.includes(key(name)));
  let front = header.findIndex(name => FRONT.has(name)), back = header.findIndex(name => BACK.has(name)), tags = header.findIndex(name => TAGS.has(name));
  const hasHeader = own || (front >= 0 && back >= 0 && front !== back);
  if (!hasHeader) {
    const column = (name: string) => Number(directives.get(`${name} column`) ?? 0) - 1;
    const reserved = new Set([column("guid"), column("notetype"), column("deck"), column("tags")]);
    const free = Array.from({ length: reserved.size + 2 }, (_, index) => index).filter(index => !reserved.has(index));
    front = free[0]; back = free[1]; tags = column("tags");
  }
  const at = (name: (typeof DECK_CSV_COLUMNS)[number]) => header.indexOf(key(name));

  const result: DeckImport = { cards: [], rejected: [], repeated: 0 }, seen = new Set(existing);
  rows.slice(hasHeader ? 1 : 0).forEach((row, index) => {
    const line = index + (hasHeader ? 2 : 1), cell = (column: number) => (column >= 0 ? row[column] ?? "" : "");
    const read = own ? (column: number) => unguard(cell(column)).trim() : (column: number) => clean(cell(column));
    const list = read(tags).split(own ? "," : /[\s,]+/).map(tag => tag.trim()).filter(Boolean).slice(0, 20);
    const marked = parseClozeMarkup(read(front)), statement = marked?.text ?? read(front), explanation = read(back);
    let card: Omit<DeckImportCard, "missing">;
    if (own) {
      const kind = (Object.keys(KIND_NAMES) as FileKind[]).find(value => key(KIND_NAMES[value]) === key(read(at("Tipo"))));
      if (!kind) { result.rejected.push({ line, reason: `Tipo desconhecido: ${read(at("Tipo")).slice(0, 40) || "vazio"}.` }); return; }
      const answer = key(read(at("Gabarito")));
      card = { kind, title: read(at("Título")), statement: kind === "cloze" ? statement : read(front), explanation, tags: list };
      if (kind === "cloze") card.clozes = marked?.clozes ?? [];
      if (kind === "true-false" && /^(verdadeiro|v|falso|f)$/.test(answer)) card.isTrue = answer.startsWith("v");
      if (kind === "multiple-choice") {
        card.options = Array.from({ length: FLASHCARD_LIMITS.maxOptions }, (_, option) => read(at(`Alternativa ${option + 1}` as "Alternativa 1")));
        while (card.options.length && !card.options[card.options.length - 1]) card.options.pop();
        // A letra (B) ou o número da coluna (2).
        const correct = /^[1-5]$/.test(answer) ? Number(answer) - 1 : answer.length === 1 ? LETTERS.toLowerCase().indexOf(answer) : -1;
        if (correct >= 0 && correct < card.options.length) card.correctOption = correct;
      }
    } else {
      card = marked ? { kind: "cloze", title: "", statement, explanation, clozes: marked.clozes, tags: list } : { kind: "question", title: "", statement, explanation, tags: list };
      if (!statement) { result.rejected.push({ line, reason: "Falta a frente." }); return; }
      if (!marked && !explanation) { result.rejected.push({ line, reason: "Falta o verso." }); return; }
    }
    if (!card.statement) { result.rejected.push({ line, reason: "Falta a frente." }); return; }
    const missing = validateFlashcardContent(card);
    // Da planilha do Aldus, o incompleto volta incompleto; o que passa dos limites não entra em nenhum caso.
    if (missing && (!own || /^Use /.test(missing) && !/alternativas/.test(missing))) { result.rejected.push({ line, reason: missing }); return; }
    const id = identity(card);
    if (seen.has(id)) { result.repeated++; return; }
    seen.add(id);
    if (result.cards.length >= DECK_CSV_MAX_CARDS) throw new Error(`O arquivo tem mais de ${DECK_CSV_MAX_CARDS.toLocaleString("pt-BR")} flashcards. Divida em arquivos menores.`);
    result.cards.push({ ...card, missing });
  });
  if (!result.cards.length && !result.repeated && !result.rejected.length) throw new Error("Nenhum flashcard encontrado neste arquivo.");
  return result;
}

/** Flashcard novo a partir da linha lida; começa do zero na repetição espaçada. */
export function importedFlashcard(card: DeckImportCard, id: string, deckId: string, now: number): Flashcard {
  const { missing: _missing, ...content } = card;
  return { ...content, title: card.kind === "true-false" ? card.title : card.title || undefined, id, deckId, front: card.kind === "cloze" ? clozeFrontText(card.statement, card.clozes ?? []) : card.statement, back: card.explanation || card.statement,
    difficulty: "MEDIUM", status: "approved", interval: 1, repetition: 0, easeFactor: 2.5, dueAt: now, source: newFlashcardSource(), createdAt: now, updatedAt: now };
}

/** Nome do deck novo sugerido pelo arquivo, sem extensão. */
export const deckNameFromFile = (name: string) => name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/^aldus-deck-/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
export const deckFileName = (title: string, extension: "csv" | "txt") => `aldus-deck-${key(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "flashcards"}.${extension}`;
