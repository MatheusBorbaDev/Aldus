import { LibraryBook } from "@/src/domain/entities/LibraryBook";

export const readingStatuses = ["unread", "reading", "completed", "interrupted"] as const;
export type ReadingStatus = typeof readingStatuses[number];
export interface BookOrganization {
  bookId: string;
  title?: string;
  author?: string;
  coverImagePath?: string | null;
  favorite: boolean;
  collections: string[];
  tags: string[];
  series: string;
  volume: number | null;
  readingStatus: ReadingStatus | null;
  /** "Quero ler" (18/11/2026): campo à parte, não um quinto estado, para apps antigos não recusarem o registro. */
  wantToRead?: boolean;
  /** Nota pessoal de 1 a 5 (18/11/2026). Privada: só a conta vê; nunca aparece para outras pessoas nem em ranking. */
  rating?: number;
  /** Resenha pessoal, privada como a nota (até 20 mil caracteres). */
  review?: string;
  /**
   * Progresso informado pela pessoa num livro sem arquivo (18/11/2026): página atual e total da edição dela (audiolivro: porcentagem,
   * total 100). Só o que ela digitou; nada é estimado.
   */
  manualProgress?: ManualProgress;
  /**
   * Quando a pessoa marcou "Concluído" (03/12/2026), para a meta do ano. Sai ao trocar o estado; nunca é estimado. Ao salvar, `null`
   * diz "concluído em data que não se sabe" (importação sem data, auditoria 08/12/2026, M21): fica sem data em vez de ganhar a de hoje.
   */
  completedAt?: number | null;
  updatedAt: number;
  revision: number;
}
export type OrganizationRecords = Record<string, BookOrganization>;
export interface ManualProgress { page: number; totalPages: number | null; updatedAt: number }

export function parseManualProgress(value: unknown): ManualProgress | undefined {
  if (value === undefined || value === null) return undefined;
  const item = value as Record<string, unknown>;
  const total = item?.totalPages ?? null;
  if (typeof item !== "object" || !Number.isInteger(item.page) || (item.page as number) < 0 || (item.page as number) > 100000
    || (total !== null && (!Number.isInteger(total) || (total as number) < 1 || (total as number) > 100000 || (item.page as number) > (total as number)))
    || !Number.isSafeInteger(item.updatedAt) || (item.updatedAt as number) < 0) throw new Error("Progresso inválido: a página atual não pode passar do total.");
  return { page: item.page as number, totalPages: total as number | null, updatedAt: item.updatedAt as number };
}
export interface LibraryOrganizationRepository {
  list(): Promise<OrganizationRecords>;
  save(record: BookOrganization): Promise<void>;
  saveMany(records: BookOrganization[], beforeCommit?: (current: OrganizationRecords) => void): Promise<void>;
  merge(records: OrganizationRecords, conflicts: "keep-local" | "use-imported"): Promise<{ imported: number; conflicts: number }>;
}
export function inferredReadingStatus(book: LibraryBook, record?: BookOrganization): ReadingStatus {
  return record?.readingStatus ?? (book.progress >= 1 ? "completed" : book.progress > 0 ? "reading" : "unread");
}
export function applyBookOrganization(book: LibraryBook, record?: BookOrganization): LibraryBook {
  if (!record) return book;
  return { ...book, title: record.title ?? book.title, author: record.author ?? book.author,
    coverImagePath: record.coverImagePath === undefined ? book.coverImagePath : record.coverImagePath };
}
export function normalizeLibraryText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}
export function parseOrganizationRecord(value: unknown): BookOrganization {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Registro de organização inválido.");
  const item = value as Record<string, unknown>;
  const str = (key: string, optional = false): string | undefined => {
    if (optional && item[key] === undefined) return undefined;
    if (typeof item[key] !== "string" || (item[key] as string).length > 2000) throw new Error(`Campo inválido: ${key}.`);
    return (item[key] as string).trim();
  };
  const list = (key: string): string[] => {
    if (!Array.isArray(item[key]) || item[key].length > 100 || item[key].some((v: unknown) => typeof v !== "string" || v.length > 120)) throw new Error(`Lista inválida: ${key}.`);
    return [...new Set((item[key] as string[]).map(v => v.trim()).filter(Boolean))];
  };
  const bookId = str("bookId")!;
  const title = str("title", true), author = str("author", true);
  if (!bookId || bookId === "__proto__" || bookId === "constructor" || bookId === "prototype" || title === "" || author === "") throw new Error("Identificação ou metadados vazios.");
  if (typeof item.favorite !== "boolean" || !Number.isSafeInteger(item.updatedAt) || (item.updatedAt as number) < 0 || !Number.isSafeInteger(item.revision) || (item.revision as number) < 1) throw new Error("Versão ou preferência inválida.");
  if (item.readingStatus !== null && !readingStatuses.includes(item.readingStatus as ReadingStatus)) throw new Error("Estado de leitura inválido.");
  if (item.volume !== null && (typeof item.volume !== "number" || !Number.isFinite(item.volume) || item.volume <= 0 || item.volume > 100000)) throw new Error("O volume deve ser um número positivo.");
  if (item.wantToRead !== undefined && typeof item.wantToRead !== "boolean") throw new Error("Quero ler inválido.");
  if (item.rating !== undefined && item.rating !== null && (!Number.isInteger(item.rating) || (item.rating as number) < 1 || (item.rating as number) > 5)) throw new Error("A nota deve ser de 1 a 5.");
  if (item.review !== undefined && item.review !== null && (typeof item.review !== "string" || item.review.length > 20000)) throw new Error("A resenha passa de 20 mil caracteres.");
  if (item.completedAt !== undefined && item.completedAt !== null && (!Number.isSafeInteger(item.completedAt) || (item.completedAt as number) <= 0)) throw new Error("Data de conclusão inválida.");
  const review = typeof item.review === "string" ? item.review.trim() : "";
  const manualProgress = parseManualProgress(item.manualProgress);
  const cover = item.coverImagePath;
  if (cover !== undefined && cover !== null && (typeof cover !== "string" || cover.length > 4_000_000 || !/^(https?:\/\/|file:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(cover))) throw new Error("Capa inválida; use uma imagem local ou URL HTTP/HTTPS.");
  return { bookId, ...(title === undefined ? {} : { title }), ...(author === undefined ? {} : { author }),
    ...(cover === undefined ? {} : { coverImagePath: cover as string | null }), favorite: item.favorite,
    collections: list("collections"), tags: list("tags"), series: str("series")!, volume: item.volume as number | null,
    readingStatus: item.readingStatus as ReadingStatus | null, ...(item.wantToRead === true ? { wantToRead: true } : {}),
    ...(typeof item.rating === "number" ? { rating: item.rating } : {}), ...(review ? { review } : {}), ...(manualProgress ? { manualProgress } : {}),
    ...(typeof item.completedAt === "number" && item.readingStatus === "completed" ? { completedAt: item.completedAt } : {}),
    updatedAt: item.updatedAt as number, revision: item.revision as number };
}

/**
 * Data de conclusão (03/12/2026): grava agora quando o estado passa a "Concluído"; mantém a anterior enquanto continuar
 * concluído (registro antigo sem data continua sem data); some quando o estado muda.
 */
export function stampCompletion(next: BookOrganization, previous: BookOrganization | undefined, now: number): BookOrganization {
  const { completedAt: _drop, ...rest } = next;
  if (next.readingStatus !== "completed") return rest;
  if (next.completedAt === null) return rest;
  const kept = next.completedAt ?? (previous?.readingStatus === "completed" ? previous.completedAt : now);
  return kept ? { ...rest, completedAt: kept } : rest;
}

/**
 * Livro terminado (auditoria 08/12/2026, M18; decisão do dono em 09/12/2026): passa a "Concluído", uma vez só, para a data da meta do
 * ano não mudar nem sumir quando ele é reaberto. `completedAt`: omitida, o repositório grava a de agora (chegou ao fim agora); número, a
 * data já conhecida; `null`, concluído em data que não se sabe. Devolve o registro a gravar, ou null quando o livro já está concluído.
 */
export function finishedBookRecord(bookId: string, record: BookOrganization | undefined, completedAt: number | null | undefined, now: number): BookOrganization | null {
  if (record?.readingStatus === "completed") return null;
  const base: BookOrganization = record ?? { bookId, favorite: false, collections: [], tags: [], series: "", volume: null, readingStatus: null, revision: 0, updatedAt: 0 };
  const next = parseOrganizationRecord({ ...base, readingStatus: "completed", completedAt: typeof completedAt === "number" ? completedAt : undefined, updatedAt: now, revision: base.revision + 1 });
  return completedAt === null ? { ...next, completedAt: null } : next;
}

export function parseOrganizationBackup(text: string): OrganizationRecords {
  if (text.length > 20_000_000) throw new Error("O backup de organização excede 20 MB.");
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error("O arquivo não contém JSON válido."); }
  if (data?.format !== "kindle-library-organization" || data.version !== 1 || !Array.isArray(data.records) || data.records.length > 10000) throw new Error("Este arquivo não é um backup de organização compatível.");
  const records: OrganizationRecords = Object.create(null);
  for (const value of data.records) {
    const record = parseOrganizationRecord(value);
    if (records[record.bookId]) throw new Error("O backup contém identificadores duplicados.");
    records[record.bookId] = record;
  }
  return records;
}
export function exportOrganizationBackup(records: OrganizationRecords): string {
  return JSON.stringify({ format: "kindle-library-organization", version: 1, exportedAt: new Date().toISOString(), records: Object.values(records).map(parseOrganizationRecord) }, null, 2);
}

/**
 * Campo "separadas por vírgula" de coleções e tags (auditoria 08/12/2026, M20): um nome que o livro já tem e que contém vírgula volta
 * inteiro, em vez de virar dois ao salvar; o resto é dividido pelas vírgulas, como antes.
 */
export function splitNameList(text: string, known: readonly string[]): string[] {
  const squeeze = (value: string) => value.split(",").map(part => part.trim()).join(",");
  const withComma = new Map(known.filter(name => name.includes(",")).map(name => [squeeze(name), name.trim()]));
  const parts = text.split(","), names: string[] = [];
  for (let start = 0; start < parts.length; start++) {
    let end = parts.length;
    for (; end > start + 1; end--) {
      const name = withComma.get(squeeze(parts.slice(start, end).join(",")));
      if (name) { names.push(name); break; }
    }
    if (end > start + 1) { start = end - 1; continue; }
    const value = parts[start].trim();
    if (value) names.push(value);
  }
  return names;
}
