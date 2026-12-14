/**
 * Turmas (03/12/2026, Escolas etapas 2 a 7; plano em `docs/context/community-estudo.md` §13.6). O app só lê e mostra: as regras valem no
 * servidor (`20261203190000_school_classes.sql`). O professor vê números, nunca trecho, nota ou e-mail.
 */
export type ClassRole = "teacher" | "student";
export type AgeGroup = "13-17" | "18+";
export interface ClassSummary { id: string; name: string; role: ClassRole; inviteCode: string | null; members: number | null; teacher: string | null }
export interface ClassBook { id: string; title: string; author: string; source: "acervo" | "upload"; filePath: string | null; linkedBookId: string | null; /** Arquivo retirado dos alunos pela moderação. */ hidden: boolean }
/** Motivos para denunciar um arquivo, com as chaves da fila de denúncias que o Admin já usa. */
export const FILE_REPORT_REASONS = [["illegal_content", "Ilegal ou enviado sem direito"], ["harassment", "Ofensivo ou impróprio"], ["spam", "Propaganda"], ["other", "Outro motivo"]] as const;
export type FileReportReason = (typeof FILE_REPORT_REASONS)[number][0];
export interface DeckCard { statement: string; isTrue: boolean; explanation: string }
export interface ClassDeck { id: string; title: string; size: number; cards: DeckCard[] | null }
export interface ClassChampionship { id: string; deckId: string; mode: "period" | "live"; status: "open" | "live" | "finished"; endsAt: string | null }
export interface ClassDetail { id: string; name: string; role: ClassRole; teacher: string; inviteCode: string | null; books: ClassBook[]; decks: ClassDeck[]; championships: ClassChampionship[] }
export interface StudentBookReport { classBookId: string; linked: boolean; progress: number | null; seconds: number | null; highlights: number | null }
export interface StudentReport { userId: string; name: string; joinedAt: string; books: StudentBookReport[];
  decks: Array<{ deckId: string; best: number | null; total: number | null; attempts: number }>; championships: Array<{ championshipId: string; correct: number; answered: number }> }
export interface RankingRow { name: string; mine: boolean; correct: number; answered: number }
export interface ChampionshipState { id: string; mode: "period" | "live"; status: "open" | "live" | "finished"; endsAt: string | null; deckTitle: string; total: number;
  currentIndex: number | null; role: ClassRole; mine: Record<string, { answer: boolean; correct: boolean }>; questions: string[]; ranking: RankingRow[] | null }

const isString = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function list<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const out: T[] = [];
  for (const item of value) { const parsed = parse(item); if (parsed === null) return null; out.push(parsed); }
  return out;
}

/** Entrar numa turma: 13 anos ou mais; menor de 18 confirma que o responsável sabe; e aceita o que o professor verá. */
export function joinProblem(code: string, ageGroup: AgeGroup | null, guardianAware: boolean, consent: boolean): string | null {
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code.trim().toUpperCase())) return "O código da turma tem 8 letras e números.";
  if (!ageGroup) return "Diga sua idade.";
  if (ageGroup === "13-17" && !guardianAware) return "Quem tem menos de 18 anos precisa que o responsável saiba que entrou na turma.";
  if (!consent) return "Para entrar, aceite o que o professor vai ver.";
  return null;
}
export const STUDENT_SHARE_TEXT = "O professor verá onde você está nos livros da turma, quanto tempo leu cada um, se grifou e quantas vezes (nunca o trecho nem as notas), seus acertos nos decks e sua posição nos campeonatos. Ao sair da turma, o professor deixa de ver tudo isso.";

export function parseClassSummaries(raw: unknown): ClassSummary[] | null {
  return list(raw, item => record(item) && isString(item.id) && isString(item.name) && (item.role === "teacher" || item.role === "student")
    ? { id: item.id, name: item.name, role: item.role, inviteCode: isString(item.inviteCode) ? item.inviteCode : null, members: isCount(item.members) ? item.members : null, teacher: isString(item.teacher) ? item.teacher : null } : null);
}

const parseCards = (raw: unknown): DeckCard[] | null => list(raw, item => record(item) && isString(item.statement) && typeof item.isTrue === "boolean"
  ? { statement: item.statement, isTrue: item.isTrue, explanation: isString(item.explanation) ? item.explanation : "" } : null);

export function parseClassDetail(raw: unknown): ClassDetail | null {
  if (!record(raw) || !isString(raw.id) || !isString(raw.name) || (raw.role !== "teacher" && raw.role !== "student") || !isString(raw.teacher)) return null;
  const books = list<ClassBook>(raw.books, item => record(item) && isString(item.id) && isString(item.title) && (item.source === "acervo" || item.source === "upload")
    ? { id: item.id, title: item.title, author: isString(item.author) ? item.author : "", source: item.source as ClassBook["source"], filePath: isString(item.filePath) ? item.filePath : null, linkedBookId: isString(item.linkedBookId) ? item.linkedBookId : null, hidden: item.hidden === true } : null);
  const decks = list<ClassDeck>(raw.decks, item => {
    if (!record(item) || !isString(item.id) || !isString(item.title) || !isCount(item.size)) return null;
    const cards = item.cards === null || item.cards === undefined ? null : parseCards(item.cards);
    return item.cards !== null && item.cards !== undefined && cards === null ? null : { id: item.id, title: item.title, size: item.size, cards };
  });
  const championships = list<ClassChampionship>(raw.championships, item => record(item) && isString(item.id) && isString(item.deckId) && (item.mode === "period" || item.mode === "live")
    && (item.status === "open" || item.status === "live" || item.status === "finished") ? { id: item.id, deckId: item.deckId, mode: item.mode as ClassChampionship["mode"], status: item.status as ClassChampionship["status"], endsAt: isString(item.endsAt) ? item.endsAt : null } : null);
  if (!books || !decks || !championships) return null;
  return { id: raw.id, name: raw.name, role: raw.role, teacher: raw.teacher, inviteCode: isString(raw.inviteCode) ? raw.inviteCode : null, books, decks, championships };
}

const nullableNumber = (value: unknown): number | null | undefined => value === null ? null : typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? Number(value) : undefined;
export function parseClassReport(raw: unknown): StudentReport[] | null {
  return list(raw, item => {
    if (!record(item) || !isString(item.userId) || !isString(item.name) || !isString(item.joinedAt)) return null;
    const books = list(item.books, b => {
      if (!record(b) || !isString(b.classBookId) || typeof b.linked !== "boolean") return null;
      const progress = nullableNumber(b.progress), seconds = nullableNumber(b.seconds), highlights = nullableNumber(b.highlights);
      return progress === undefined || seconds === undefined || highlights === undefined || (progress !== null && progress > 1) ? null
        : { classBookId: b.classBookId, linked: b.linked, progress, seconds, highlights };
    });
    const decks = list(item.decks, d => record(d) && isString(d.deckId) && isCount(d.attempts)
      ? { deckId: d.deckId, best: isCount(d.best) ? d.best : null, total: isCount(d.total) ? d.total : null, attempts: d.attempts } : null);
    const championships = list(item.championships, c => record(c) && isString(c.championshipId) && isCount(c.correct) && isCount(c.answered)
      ? { championshipId: c.championshipId, correct: c.correct, answered: c.answered } : null);
    return books && decks && championships ? { userId: item.userId, name: item.name, joinedAt: item.joinedAt, books, decks, championships } : null;
  });
}

export function parseChampionshipState(raw: unknown): ChampionshipState | null {
  if (!record(raw) || !isString(raw.id) || (raw.mode !== "period" && raw.mode !== "live") || (raw.status !== "open" && raw.status !== "live" && raw.status !== "finished")
    || !isString(raw.deckTitle) || !isCount(raw.total) || (raw.role !== "teacher" && raw.role !== "student") || !record(raw.mine) || !Array.isArray(raw.questions)) return null;
  const questions = raw.questions.filter(isString);
  if (questions.length !== raw.questions.length) return null;
  const ranking = raw.ranking === null || raw.ranking === undefined ? null : list(raw.ranking, r => record(r) && isString(r.name) && typeof r.mine === "boolean" && isCount(r.correct) && isCount(r.answered)
    ? { name: r.name, mine: r.mine, correct: r.correct, answered: r.answered } : null);
  if (raw.ranking && !ranking) return null;
  const mine: ChampionshipState["mine"] = {};
  for (const [key, value] of Object.entries(raw.mine)) if (record(value) && typeof value.answer === "boolean" && typeof value.correct === "boolean") mine[key] = { answer: value.answer, correct: value.correct };
  return { id: raw.id, mode: raw.mode, status: raw.status, endsAt: isString(raw.endsAt) ? raw.endsAt : null, deckTitle: raw.deckTitle, total: raw.total,
    currentIndex: isCount(raw.currentIndex) ? raw.currentIndex : null, role: raw.role, mine, questions, ranking };
}

/** Texto do painel para um livro do aluno: o que foi medido, ou que não há medida. Nada estimado. */
export function bookReportText(book: StudentBookReport, formatTime: (seconds: number) => string): string {
  if (!book.linked) return "ainda não pôs o livro na biblioteca";
  const parts = [book.progress === null ? "posição sem medida" : `${Math.round(book.progress * 100)}%`,
    book.seconds === null ? "sem leitura medida" : formatTime(book.seconds),
    book.highlights === null ? null : book.highlights === 0 ? "nenhum grifo" : book.highlights === 1 ? "1 grifo" : `${book.highlights} grifos`];
  return parts.filter(Boolean).join(" · ");
}

/** Deck novo do professor: afirmações de verdadeiro ou falso (as mesmas regras do servidor). */
export function deckProblem(title: string, cards: DeckCard[]): string | null {
  if (title.trim().length < 3 || title.trim().length > 80) return "Dê um título ao deck (3 a 80 letras).";
  if (cards.length < 1 || cards.length > 100) return "O deck precisa de 1 a 100 afirmações.";
  const bad = cards.findIndex(card => card.statement.trim().length < 3 || card.statement.trim().length > 300 || card.explanation.length > 500);
  return bad >= 0 ? `Confira a afirmação ${bad + 1} (3 a 300 letras; explicação até 500).` : null;
}
