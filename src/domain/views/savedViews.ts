/**
 * Vistas salvas (plano Bitlab, Onda 2, B1; 11/12/2026): um recorte com nome (busca + filtros) que a pessoa reaplica com um toque.
 * Regra pura; quem guarda é `data/local/SavedViewsStore.ts` (por conta, no aparelho). Filtro que deixou de existir (coleção apagada)
 * não vira lista vazia em silêncio: `applyLibraryView` tira o filtro e devolve o aviso.
 */
export const MAX_VIEWS = 12;
export const MAX_VIEW_NAME = 40;

export interface SavedView<F> { id: string; name: string; filters: F; isDefault: boolean }

const normalize = (name: string) => name.trim().replace(/\s+/g, " ");
const key = (name: string) => normalize(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

/** Motivo de não aceitar o nome, ou null. */
export function viewNameError(views: readonly SavedView<unknown>[], name: string, exceptId?: string): string | null {
  const clean = normalize(name);
  if (!clean) return "Dê um nome à vista.";
  if (clean.length > MAX_VIEW_NAME) return `Use até ${MAX_VIEW_NAME} caracteres.`;
  if (views.some(view => view.id !== exceptId && key(view.name) === key(clean))) return "Já existe uma vista com esse nome.";
  return null;
}

export type ViewChange<F> = { views: SavedView<F>[]; error: null } | { views: readonly SavedView<F>[]; error: string };

export function addView<F>(views: readonly SavedView<F>[], name: string, filters: F, id: string): ViewChange<F> {
  if (views.length >= MAX_VIEWS) return { views, error: `Cabem até ${MAX_VIEWS} vistas. Exclua uma para salvar outra.` };
  const error = viewNameError(views, name);
  return error ? { views, error } : { views: [...views, { id, name: normalize(name), filters, isDefault: false }], error: null };
}

export function renameView<F>(views: readonly SavedView<F>[], id: string, name: string): ViewChange<F> {
  const error = viewNameError(views, name, id);
  return error ? { views, error } : { views: views.map(view => view.id === id ? { ...view, name: normalize(name) } : view), error: null };
}

export function removeView<F>(views: readonly SavedView<F>[], id: string): SavedView<F>[] { return views.filter(view => view.id !== id); }

/** Uma vista padrão no máximo; `null` tira o padrão. */
export function setDefaultView<F>(views: readonly SavedView<F>[], id: string | null): SavedView<F>[] {
  return views.map(view => ({ ...view, isDefault: view.id === id }));
}

export function defaultView<F>(views: readonly SavedView<F>[]): SavedView<F> | null { return views.find(view => view.isDefault) ?? null; }

/** Lê o que veio do armazenamento: descarta o que não é vista válida, repete nome ou passa do limite. */
export function cleanViews<F>(raw: unknown, parse: (filters: unknown) => F | null): SavedView<F>[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedView<F>[] = [];
  let hasDefault = false;
  for (const item of raw) {
    if (out.length >= MAX_VIEWS || !item || typeof item !== "object") continue;
    const value = item as Record<string, unknown>;
    const filters = parse(value.filters);
    if (typeof value.id !== "string" || !value.id || typeof value.name !== "string" || filters === null || viewNameError(out, value.name)) continue;
    const isDefault: boolean = value.isDefault === true && !hasDefault;
    hasDefault ||= isDefault;
    out.push({ id: value.id, name: normalize(value.name), filters, isDefault });
  }
  return out;
}

/** A vista que corresponde exatamente ao que está na tela, se houver. */
export function activeView<F>(views: readonly SavedView<F>[], filters: F): SavedView<F> | null {
  const current = JSON.stringify(filters);
  return views.find(view => JSON.stringify(view.filters) === current) ?? null;
}

// Biblioteca.
export interface LibraryViewFilters { query: string; filter: string; sort: string; collection: string; format: "all" | "epub" | "pdf"; grouping: string }
export interface LibraryViewOptions { filters: readonly string[]; sorts: readonly string[]; groupings: readonly string[] }

export function parseLibraryFilters(raw: unknown, options: LibraryViewOptions): LibraryViewFilters | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const text = (field: unknown) => typeof field === "string" ? field : null;
  const query = text(value.query), filter = text(value.filter), sort = text(value.sort), collection = text(value.collection), grouping = text(value.grouping);
  const format = value.format === "epub" || value.format === "pdf" || value.format === "all" ? value.format : null;
  if (query === null || collection === null || format === null || !filter || !options.filters.includes(filter)
    || !sort || !options.sorts.includes(sort) || !grouping || !options.groupings.includes(grouping)) return null;
  return { query: query.slice(0, 200), filter, sort, collection, format, grouping };
}

/** Aplica a vista com as coleções que existem agora; a que sumiu sai do filtro, com aviso. */
export function applyLibraryView(filters: LibraryViewFilters, collections: readonly string[]): { filters: LibraryViewFilters; warning: string | null } {
  if (!filters.collection || collections.includes(filters.collection)) return { filters, warning: null };
  return { filters: { ...filters, collection: "" }, warning: `A coleção “${filters.collection}” não existe mais. A vista foi aplicada sem ela.` };
}

// Todas as anotações.
export type AnnotationViewFilter = "all" | "pinned" | "highlight" | "bookmark";
export interface AnnotationViewFilters { query: string; filter: AnnotationViewFilter }

export function parseAnnotationFilters(raw: unknown): AnnotationViewFilters | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.query !== "string" || !["all", "pinned", "highlight", "bookmark"].includes(value.filter as string)) return null;
  return { query: value.query.slice(0, 200), filter: value.filter as AnnotationViewFilter };
}
