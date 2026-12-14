import { Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ActionMenu, AppText, Button, radius, space, touchTarget } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { gridStateStore, type GridScreen } from "@/src/data/local/GridStateStore";
import { cycleSort, GRID_PAGE, GridColumnRule, GridState, initialGridState, parseGridState, selectedRows, sortGridRows, toggleAll, toggleColumn, toggleOne } from "@/src/domain/grid/dataGrid";

export interface GridColumn<R> extends GridColumnRule<R> {
  label: string;
  /** Fração da largura da linha. */
  flex: number;
  /** Texto da célula; `null` mostra "—". */
  text: (row: R) => string | null;
  /** Conteúdo próprio no lugar do texto. */
  render?: (row: R, compact: boolean) => ReactNode;
}

/** A tabela precisa de espaço para as colunas; abaixo disso (celular, janela estreita) as linhas viram cartões. */
export const GRID_WIDE = 720;

/** Estado da grade por tela e conta. Falha ao gravar só não guarda: a escolha vale até fechar. */
export function useGridState<R>(screen: GridScreen, columns: readonly GridColumn<R>[]): [GridState, (next: GridState) => void] {
  const owner = libraryAccountScope.userId;
  const rules = useRef(columns); rules.current = columns;
  const touched = useRef(false);
  const [state, setState] = useState<GridState>(() => initialGridState(columns));
  useEffect(() => {
    let live = true;
    touched.current = false;
    void gridStateStore.get(screen, owner).then(raw => { if (live && !touched.current) setState(parseGridState(raw, rules.current)); });
    return () => { live = false; };
  }, [screen, owner]);
  const change = useCallback((next: GridState) => { touched.current = true; setState(next); void gridStateStore.set(screen, owner, next).catch(() => undefined); }, [screen, owner]);
  return [state, change];
}

/** Setas para cima e para baixo levam o foco ao mesmo controle da linha vizinha (só Web). */
function moveFocus(event: { key: string; preventDefault(): void; target: unknown }) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const control = (event.target as HTMLElement).closest?.("[data-testid^='grid-']"), row = control?.closest("[data-testid='grid-row']");
  const next = event.key === "ArrowDown" ? row?.nextElementSibling : row?.previousElementSibling;
  const target = next?.querySelector<HTMLElement>(`[data-testid='${control!.getAttribute("data-testid")}']`);
  if (target) { event.preventDefault(); target.focus(); }
}

function Check({ checked, mixed = false, label, onPress, testID }: { checked: boolean; mixed?: boolean; label: string; onPress(): void; testID?: string }) {
  const { palette } = useAppTheme();
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={mixed ? "mixed" : checked} accessibilityState={{ checked: mixed ? "mixed" : checked }} onPress={onPress} style={styles.check}>
      <Ionicons name={mixed ? "remove-circle-outline" : checked ? "checkbox" : "square-outline"} size={22} color={checked || mixed ? palette.accent : palette.secondaryText} />
    </Pressable>
  );
}

export interface DataGridProps<R> {
  screen: GridScreen;
  columns: readonly GridColumn<R>[];
  rows: readonly R[];
  keyOf: (row: R) => string;
  /** Nome falado da linha ("Abrir Dom Casmurro: …"). */
  labelOf: (row: R) => string;
  onOpen(row: R): void;
  /** Cartão do celular; sem ele, as colunas visíveis viram linhas "Nome: valor". */
  renderCard?: (row: R) => ReactNode;
  /** Ações do lote; com elas, as linhas podem ser marcadas. Recebe exatamente as linhas contadas na barra. */
  batch?: (rows: R[], clear: () => void) => ReactNode;
  /** "anotação", "anotações". */
  noun: readonly [string, string];
  /** Quem já pagina no servidor mostra tudo o que veio. */
  pageSize?: number;
  /** Troca o texto da contagem (ex.: lista paginada no servidor). */
  countText?: string;
}

/**
 * Grade de dados (plano Bitlab, Onda 2, B2; 14/12/2026): tabela no PC, cartões no celular. Colunas, densidade e ordem ficam guardadas no
 * aparelho. "Selecionar todas" marca a lista filtrada inteira, e a contagem da barra é a mesma lista entregue às ações.
 */
export function DataGrid<R>({ screen, columns, rows, keyOf, labelOf, onOpen, renderCard, batch, noun, pageSize = GRID_PAGE, countText }: DataGridProps<R>) {
  const { palette } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [state, setState] = useGridState(screen, columns);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set()), [selecting, setSelecting] = useState(false);
  const [limit, setLimit] = useState(pageSize), [menu, setMenu] = useState<"view" | "sort" | null>(null);
  const wide = (width || windowWidth) >= GRID_WIDE, compact = state.density === "compact";
  const sorted = useMemo(() => sortGridRows(rows, columns, state.sort), [rows, columns, state.sort]);
  useEffect(() => { setLimit(pageSize); }, [rows, pageSize]);

  const shown = sorted.slice(0, limit), visible = columns.filter(column => !state.hidden.includes(column.id));
  const picked = batch ? selectedRows(sorted, keyOf, selected) : [], marking = !!batch && (wide || selecting);
  const all = picked.length > 0 && picked.length === sorted.length;
  const clear = () => { setSelected(new Set()); setSelecting(false); };
  const count = (total: number) => `${total.toLocaleString("pt-BR")} ${total === 1 ? noun[0] : noun[1]}`;
  const sortLabel = (column: GridColumn<R>) => state.sort?.column !== column.id ? "" : state.sort.descending ? ", decrescente" : ", crescente";
  const sortable = columns.filter(column => column.sort);
  const keyboard = Platform.OS === "web" ? { onKeyDown: moveFocus } as object : null;

  return (
    <View style={styles.grid} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.tools}>
        <AppText variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite" style={styles.count}>
          {countText ?? (shown.length < sorted.length ? `${shown.length} de ${count(sorted.length)}` : count(sorted.length))}
        </AppText>
        {batch && !wide && !selecting && sorted.length ? <Button label="Selecionar" icon="checkbox-outline" variant="ghost" onPress={() => setSelecting(true)} /> : null}
        {!wide && sortable.length ? <Button label="Ordenar" icon="swap-vertical" variant="ghost" onPress={() => setMenu("sort")} /> : null}
        {wide ? <Button label="Colunas" icon="options-outline" variant="ghost" accessibilityLabel="Colunas e espaçamento" onPress={() => setMenu("view")} /> : null}
      </View>

      {marking && (picked.length || selecting) ? (
        <View accessibilityLabel="Seleção" style={[styles.batch, { backgroundColor: palette.accentSoft }]}>
          <AppText variant="label" accessibilityLiveRegion="polite" style={styles.count}>{`${count(picked.length)} ${picked.length === 1 ? "marcada" : "marcadas"}`}</AppText>
          {!wide ? <Button label={all ? "Desmarcar todas" : "Marcar todas"} variant="ghost" onPress={() => setSelected(toggleAll(sorted, keyOf, selected))} /> : null}
          {picked.length ? batch!(picked, clear) : null}
          <Button label="Cancelar" variant="ghost" accessibilityLabel="Cancelar a seleção" onPress={clear} />
        </View>
      ) : null}

      {wide && sorted.length ? (
        <View {...keyboard} testID="data-grid" style={[styles.table, { borderColor: palette.border, backgroundColor: palette.surface }]}>
          <View style={[styles.row, styles.head, { backgroundColor: palette.surfaceSecondary }]}>
            {batch ? <Check checked={all} mixed={picked.length > 0 && !all} label={`Marcar ${count(sorted.length)}`} onPress={() => setSelected(toggleAll(sorted, keyOf, selected))} /> : null}
            <View style={[styles.cells, styles.head]}>
            {visible.map(column => column.sort ? (
              <Pressable key={column.id} accessibilityRole="button" accessibilityLabel={`Ordenar por ${column.label}${sortLabel(column)}`} onPress={() => setState(cycleSort(state, column.id))} style={[styles.headCell, { flex: column.flex }]}>
                <AppText variant="label" numberOfLines={1} style={styles.shrink}>{column.label}</AppText>
                {state.sort?.column === column.id ? <Ionicons name={state.sort.descending ? "arrow-down" : "arrow-up"} size={14} color={palette.accent} /> : null}
              </Pressable>
            ) : <View key={column.id} style={[styles.headCell, { flex: column.flex }]}><AppText variant="label" numberOfLines={1}>{column.label}</AppText></View>)}
            </View>
          </View>
          {shown.map(row => {
            const key = keyOf(row), checked = selected.has(key);
            return (
              <View key={key} testID="grid-row" style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.separator, backgroundColor: checked && batch ? palette.accentSoft : undefined }]}>
                {batch ? <Check testID="grid-check" checked={checked} label={`Marcar ${labelOf(row)}`} onPress={() => setSelected(toggleOne(selected, key))} /> : null}
                <Pressable testID="grid-open" accessibilityRole="button" accessibilityLabel={labelOf(row)} onPress={() => onOpen(row)} android_ripple={{ color: palette.separator }} style={[styles.cells, { paddingVertical: compact ? space.xs : space.md }]}>
                  {visible.map(column => (
                    <View key={column.id} style={{ flex: column.flex, minWidth: 0 }}>
                      {column.render ? column.render(row, compact) : <AppText variant="bodySmall" numberOfLines={compact ? 1 : 3} tone={column.text(row) === null ? "secondary" : "default"}>{column.text(row) ?? "—"}</AppText>}
                    </View>
                  ))}
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {!wide ? shown.map(row => {
        const key = keyOf(row), checked = selected.has(key);
        return (
          <Pressable key={key} accessibilityRole={selecting ? "checkbox" : "button"} accessibilityLabel={labelOf(row)} {...(selecting ? { "aria-checked": checked, accessibilityState: { checked } } : null)}
            onPress={() => selecting ? setSelected(toggleOne(selected, key)) : onOpen(row)} android_ripple={{ color: palette.separator }}
            style={[styles.card, { borderColor: selecting && checked ? palette.accent : palette.border, backgroundColor: palette.surface }]}>
            {selecting ? <Ionicons name={checked ? "checkbox" : "square-outline"} size={22} color={checked ? palette.accent : palette.secondaryText} /> : null}
            <View style={styles.cardBody}>
              {renderCard ? renderCard(row) : visible.map(column => <Fragment key={column.id}>{column.render ? column.render(row, false) : <AppText variant="bodySmall">{`${column.label}: ${column.text(row) ?? "—"}`}</AppText>}</Fragment>)}
            </View>
          </Pressable>
        );
      }) : null}

      {shown.length < sorted.length ? <Button label={`Mostrar mais ${Math.min(pageSize, sorted.length - shown.length)}`} icon="chevron-down" onPress={() => setLimit(limit + pageSize)} style={styles.more} /> : null}

      <ActionMenu visible={menu === "view"} title="Colunas e espaçamento" onClose={() => setMenu(null)} items={[
        ...columns.filter(column => !column.required).map(column => ({
          key: column.id, label: column.label, description: state.hidden.includes(column.id) ? "Escondida. Toque para mostrar." : "Visível. Toque para esconder.",
          icon: state.hidden.includes(column.id) ? "square-outline" as const : "checkbox" as const, onPress: () => setState(toggleColumn(state, column)),
        })),
        { key: "density", label: compact ? "Linhas mais altas" : "Linhas compactas", description: compact ? "Até três linhas de texto por célula" : "Uma linha de texto por célula", icon: "reorder-four-outline" as const, onPress: () => setState({ ...state, density: compact ? "comfortable" : "compact" }) },
      ]} />
      <ActionMenu visible={menu === "sort"} title="Ordenar por" onClose={() => setMenu(null)} items={sortable.map(column => ({
        key: column.id, label: column.label, description: state.sort?.column !== column.id ? undefined : state.sort.descending ? "Decrescente. Toque para voltar à ordem da tela." : "Crescente. Toque para inverter.",
        icon: state.sort?.column !== column.id ? "ellipse-outline" as const : state.sort.descending ? "arrow-down" as const : "arrow-up" as const, onPress: () => setState(cycleSort(state, column.id)),
      }))} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.md },
  tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs },
  count: { flexGrow: 1, flexShrink: 1 },
  batch: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center" },
  head: { minHeight: touchTarget },
  headCell: { minHeight: touchTarget, flexDirection: "row", alignItems: "center", gap: space.xs, minWidth: 0 },
  shrink: { flexShrink: 1 },
  check: { width: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" },
  cells: { flex: 1, minWidth: 0, minHeight: touchTarget, flexDirection: "row", alignItems: "center", gap: space.lg, paddingHorizontal: space.sm },
  card: { flexDirection: "row", alignItems: "center", gap: space.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: 14, minHeight: touchTarget },
  cardBody: { flex: 1, minWidth: 0, gap: 6 },
  more: { alignSelf: "center" },
});
