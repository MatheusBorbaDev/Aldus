/**
 * Regras da grade de dados (plano Bitlab, Onda 2, B2; 14/12/2026): colunas escolhidas, densidade, ordenação, seleção e páginas. Funções
 * puras; a tela está em `DataGrid.tsx`. No celular as mesmas linhas viram cartões.
 */
export type GridDensity = "comfortable" | "compact";
export interface GridSort { column: string; descending: boolean }
export interface GridState { hidden: string[]; density: GridDensity; sort: GridSort | null }
export interface GridColumnRule<R> {
  id: string;
  /** Sempre visível: sem ela a linha não se identifica. */
  required?: boolean;
  /** Começa escondida até a pessoa escolher. */
  hiddenAtFirst?: boolean;
  /** Valor para ordenar; sem a função, a coluna não ordena. `null` (sem valor) vai sempre para o fim. */
  sort?: (row: R) => string | number | null;
}

export const GRID_PAGE = 50;

export function initialGridState<R>(columns: readonly GridColumnRule<R>[]): GridState {
  return { hidden: columns.filter(column => column.hiddenAtFirst && !column.required).map(column => column.id), density: "comfortable", sort: null };
}

/** Estado guardado que não combina com as colunas de hoje perde só a parte que não existe mais; ilegível volta ao inicial. */
export function parseGridState<R>(raw: unknown, columns: readonly GridColumnRule<R>[]): GridState {
  const start = initialGridState(columns);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return start;
  const value = raw as { hidden?: unknown; density?: unknown; sort?: { column?: unknown; descending?: unknown } | null };
  const hideable = new Set(columns.filter(column => !column.required).map(column => column.id));
  const sortable = columns.some(column => column.sort && column.id === value.sort?.column);
  return {
    hidden: Array.isArray(value.hidden) ? [...new Set(value.hidden)].filter((id): id is string => typeof id === "string" && hideable.has(id)) : start.hidden,
    density: value.density === "compact" ? "compact" : "comfortable",
    sort: sortable ? { column: value.sort!.column as string, descending: value.sort!.descending === true } : null,
  };
}

export function toggleColumn<R>(state: GridState, column: GridColumnRule<R>): GridState {
  if (column.required) return state;
  return { ...state, hidden: state.hidden.includes(column.id) ? state.hidden.filter(id => id !== column.id) : [...state.hidden, column.id] };
}

/** Um toque ordena, outro inverte, o terceiro volta à ordem da tela. */
export function cycleSort(state: GridState, column: string): GridState {
  const sort = state.sort;
  if (sort?.column !== column) return { ...state, sort: { column, descending: false } };
  return { ...state, sort: sort.descending ? null : { column, descending: true } };
}

const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

/** Ordenação estável: empate mantém a ordem recebida; sem valor fica no fim nos dois sentidos. */
export function sortGridRows<R>(rows: readonly R[], columns: readonly GridColumnRule<R>[], sort: GridSort | null): R[] {
  const read = sort ? columns.find(column => column.id === sort.column)?.sort : undefined;
  if (!sort || !read) return [...rows];
  return rows.map((row, index) => ({ row, index, value: read(row) })).sort((a, b) => {
    if (a.value === null || b.value === null) return a.value === b.value ? a.index - b.index : a.value === null ? 1 : -1;
    const order = typeof a.value === "number" && typeof b.value === "number" ? a.value - b.value : collator.compare(String(a.value), String(b.value));
    return (sort.descending ? -order : order) || a.index - b.index;
  }).map(item => item.row);
}

/** Só conta o que está na lista filtrada: uma linha marcada que o filtro escondeu não entra no lote sem a pessoa ver. */
export function selectedRows<R>(rows: readonly R[], keyOf: (row: R) => string, selected: ReadonlySet<string>): R[] {
  return rows.filter(row => selected.has(keyOf(row)));
}

/** Marca todas as linhas da lista (não só as da página); se todas já estão marcadas, desmarca. */
export function toggleAll<R>(rows: readonly R[], keyOf: (row: R) => string, selected: ReadonlySet<string>): Set<string> {
  return rows.length > 0 && selectedRows(rows, keyOf, selected).length === rows.length ? new Set() : new Set(rows.map(keyOf));
}

export function toggleOne(selected: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(key)) next.add(key);
  return next;
}
