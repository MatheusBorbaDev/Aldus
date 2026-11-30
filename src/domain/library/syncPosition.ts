import { LibraryEntityKind, LibrarySyncEntry, LibrarySyncState, syncKey } from "@/src/domain/types/librarySync";
import { decodeReaderLocation } from "@/src/domain/types/readerLocation";

/**
 * Posição de leitura entre aparelhos (30/11/2026, regra do dono: "a posição mais avançada não pode voltar sozinha").
 * - Uma posição recebida mais à frente entra sozinha; uma mais atrás espera a escolha da pessoa.
 * - Uma posição mais avançada recebida e ainda não vista (`unseen`) não é apagada por uma página virada no livro já aberto.
 * - Enquanto a escolha não vem, `payload` é a posição da conta e `conflict` é a deste aparelho; nada é enviado nem descartado.
 * Nos PDFs, quem decide é `pdf_position` (Original e Leitura Livre separados); `progress` muda de escala ao trocar de modo e a acompanha.
 */
type Payload = Record<string, any>;

/** Menos que uma página de texto no mesmo capítulo não vira pergunta. */
const SAME_CHAPTER_CHARS = 1500;
/** Sem âncora comparável, só a fração serve; a folga cobre arredondamentos. */
const FRACTION_TOLERANCE = 0.002;

export const isPositionKind = (kind: LibraryEntityKind): boolean => kind === "progress" || kind === "pdf_position";
const fraction = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

/** `to` fica antes de `from`? Valor desconhecido nunca conta como avanço. */
export function positionRetreats(kind: LibraryEntityKind, from: Payload, to: Payload): boolean {
  const before = (a: number | null, b: number | null) => a !== null && (b ?? 0) < a - FRACTION_TOLERANCE;
  if (kind === "pdf_position") {
    return before(fraction(from.originalProgress), fraction(to.originalProgress)) || before(fraction(from.reflowProgress), fraction(to.reflowProgress));
  }
  const origin = decodeReaderLocation(from.cfiPosition, "epub"), target = decodeReaderLocation(to.cfiPosition, "epub");
  // A mesma página tem porcentagens diferentes em telas diferentes; no mesmo capítulo, a âncora do texto é exata.
  if (origin && target && origin.chapterId === target.chapterId) return target.start < origin.start - SAME_CHAPTER_CHARS;
  return before(fraction(from.percentage), fraction(to.percentage));
}

const pdfEntry = (state: LibrarySyncState, kind: LibraryEntityKind, bookId: string): LibrarySyncEntry | undefined =>
  kind === "progress" ? state.entries[syncKey("pdf_position", bookId)] : undefined;

/** Gravação feita neste aparelho: deve esperar a escolha em vez de ser enviada? */
export function holdsLocalPosition(state: LibrarySyncState, entry: LibrarySyncEntry, next: Payload): boolean {
  const pdf = pdfEntry(state, entry.kind, entry.bookId);
  if (pdf) return !!pdf.conflict || (!!pdf.unseen && positionRetreats(entry.kind, entry.payload, next));
  if (entry.conflict) {
    // Estava atrás da conta e, lendo, alcançou a posição dela: não há mais o que escolher.
    const caughtUp = positionRetreats(entry.kind, entry.payload, entry.conflict.payload) && !positionRetreats(entry.kind, entry.payload, next);
    return !caughtUp;
  }
  return !!entry.unseen && positionRetreats(entry.kind, entry.payload, next);
}

/** Posição recebida da conta: deve esperar a escolha? `rejected`: a deste aparelho ainda não tinha sido aceita. */
export function holdsRemotePosition(state: LibrarySyncState, entry: LibrarySyncEntry, remote: Payload, rejected: boolean): boolean {
  const here = entry.conflict?.payload ?? entry.payload;
  const back = positionRetreats(entry.kind, here, remote), ahead = positionRetreats(entry.kind, remote, here);
  const pdf = pdfEntry(state, entry.kind, entry.bookId);
  if (pdf?.conflict) return true;
  if (entry.conflict || rejected) return back || ahead;
  return !pdf && back;
}

export interface PositionChoice {
  /** Posição deste aparelho; `null` = a da tela aberta, porque a outra chegou agora e nada foi gravado desde então. */
  here: number | null;
  /** Posição que está na conta (veio de outro aparelho). */
  there: number;
}

function shown(entry: LibrarySyncEntry, payload: Payload): number | null {
  if (entry.kind === "progress") return fraction(payload.percentage);
  return fraction(payload.mode === "reflow" ? payload.reflowProgress : payload.originalProgress);
}

/** Escolha pendente do livro, para o leitor perguntar. `null` = nada a perguntar. */
export function positionChoice(state: LibrarySyncState | null, bookId: string): PositionChoice | null {
  if (!state || state.entries[syncKey("book", bookId)]?.deleted) return null;
  const entries = [state.entries[syncKey("pdf_position", bookId)], state.entries[syncKey("progress", bookId)]].filter((entry): entry is LibrarySyncEntry => !!entry && !entry.deleted);
  const held = entries.find(entry => entry.conflict);
  if (held?.conflict) {
    // Nos PDFs, mostra o modo em que este aparelho está, para as duas posições usarem a mesma escala.
    return { here: shown(held, held.conflict.payload), there: shown(held, { ...held.payload, ...(held.kind === "pdf_position" ? { mode: held.conflict.payload.mode } : {}) }) ?? 0 };
  }
  const main = entries[0];
  const there = main?.unseen ? shown(main, main.payload) : null;
  return there === null ? null : { here: null, there };
}
