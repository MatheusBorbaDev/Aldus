import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { AppText, elevation, layout, radius, space, touchTarget, typography } from "@/src/ui";
import {
  allowedDestinations, catalogSearchHref, isPaletteShortcut, searchDestinations,
  type PaletteAccess, type PaletteDestination,
} from "@/src/domain/navigation/commandPalette";
import { WORKSPACE_PLACES_ENABLED } from "@/src/domain/navigation/workspacePlaces";

/**
 * Paleta de comandos (A1, 09/12/2026): Ctrl/Cmd+K em qualquer tela do app (fora do leitor), o botão "Ir para…" da barra lateral
 * do PC e o da aba Descobrir abrem a mesma janela. Escolher um destino navega pela rota de sempre; Esc fecha e devolve o foco.
 */
export interface CommandPaletteDependencies {
  /** Recentes por conta (no aparelho). */
  recents: { get(userId: string): Promise<string[]>; remember(userId: string, current: readonly string[], id: string): Promise<string[]> };
  /** O servidor decide quem é Admin; sem resposta, o destino não aparece. */
  checkAdmin(signal: AbortSignal): Promise<boolean>;
  navigate(href: string | { pathname: string; params: Record<string, string> }): void;
  /** Telas fixadas na barra lateral do PC (A4), por conta, no aparelho. Sem ele, não há fixados. */
  pins?: { get(userId: string): Promise<string[]>; toggle(userId: string, current: readonly string[], id: string): Promise<string[]> };
}

interface CommandPaletteState {
  open(): void;
  available: boolean;
  /** Retomada (A4, 10/12/2026): recentes e fixados da conta atual, o lugar seguro aberto agora e fixar/desafixar. */
  recentIds: readonly string[];
  pinnedIds: readonly string[];
  currentPlace: string | null;
  togglePin(id: string): void;
  go(href: string): void;
}
const CommandPaletteContext = createContext<CommandPaletteState>({ open: () => undefined, available: false, recentIds: [], pinnedIds: [], currentPlace: null, togglePin: () => undefined, go: () => undefined });
export const useCommandPalette = () => useContext(CommandPaletteContext);

export function CommandPaletteProvider({ children, enabled, userId, access, dependencies, place = null }: {
  children: ReactNode;
  /** Falso no leitor, na abertura e sem conta pronta: o atalho não faz nada. */
  enabled: boolean;
  userId: string | null;
  access: Omit<PaletteAccess, "admin">;
  dependencies: CommandPaletteDependencies;
  /** O lugar seguro da rota atual (`placeForRoute`); a visita entra nos recentes. Null no leitor e em rotas com id. */
  place?: string | null;
}) {
  const [visible, setVisible] = useState(false);
  const [recentIds, setRecentIds] = useState<{ owner: string | null; ids: string[] }>({ owner: null, ids: [] });
  const [pins, setPins] = useState<{ owner: string | null; ids: string[] }>({ owner: null, ids: [] });
  const recentsRef = useRef(recentIds);
  recentsRef.current = recentIds;
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const [admin, setAdmin] = useState<{ owner: string | null; allowed: boolean }>({ owner: null, allowed: false });
  const returnFocus = useRef<HTMLElement | null>(null);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const deps = useRef(dependencies);
  deps.current = dependencies;

  // Troca de conta: a paleta fecha; recentes e Admin guardam o dono e só valem para ele (a conta B nunca vê os da A).
  useEffect(() => {
    let current = true;
    setVisible(false);
    if (userId) void deps.current.recents.get(userId).then(ids => { if (current) setRecentIds({ owner: userId, ids }); });
    if (userId && deps.current.pins) void deps.current.pins.get(userId).then(ids => { if (current) setPins({ owner: userId, ids }); });
    return () => { current = false; };
  }, [userId]);

  // Cada visita a um lugar seguro entra nos recentes da conta, só depois de eles terem sido lidos (nunca grava por cima da lista salva).
  const recentsLoaded = recentIds.owner !== null && recentIds.owner === userId;
  useEffect(() => {
    if (!WORKSPACE_PLACES_ENABLED || !enabled || !userId || !place || !recentsLoaded) return;
    const owner = userId;
    const latest = recentsRef.current;
    if (latest.ids[0] === place) return;
    void deps.current.recents.remember(owner, latest.owner === owner ? latest.ids : [], place)
      .then(ids => setRecentIds(previous => previous.owner === owner ? { owner, ids } : previous));
  }, [place, userId, enabled, recentsLoaded]);

  const togglePin = useCallback((id: string) => {
    const store = deps.current.pins;
    if (!userId || !store) return;
    const owner = userId;
    const latest = pinsRef.current;
    if (latest.owner !== owner) return;
    void store.toggle(owner, latest.ids, id).then(ids => setPins(previous => previous.owner === owner ? { owner, ids } : previous));
  }, [userId]);

  const go = useCallback((href: string) => { deps.current.navigate(href); }, []);

  const open = useCallback(() => {
    if (!enabled || !userId) return;
    if (Platform.OS === "web" && typeof document !== "undefined") returnFocus.current = document.activeElement as HTMLElement | null;
    setVisible(true);
  }, [enabled, userId]);

  const close = useCallback(() => {
    setVisible(false);
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target && typeof target.focus === "function") setTimeout(() => { if (target.isConnected) target.focus(); }, 0);
  }, []);

  useEffect(() => { if (!enabled) setVisible(false); }, [enabled]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      if (visibleRef.current) close(); else open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, open, close]);

  // Admin só é perguntado ao servidor quando a paleta abre; fechar cancela a pergunta.
  useEffect(() => {
    if (!visible || !userId) return;
    const controller = new AbortController();
    void deps.current.checkAdmin(controller.signal)
      .then(allowed => { if (!controller.signal.aborted) setAdmin({ owner: userId, allowed }); })
      .catch(() => { if (!controller.signal.aborted) setAdmin({ owner: userId, allowed: false }); });
    return () => controller.abort();
  }, [visible, userId]);

  const choose = useCallback((destination: PaletteDestination) => {
    close();
    deps.current.navigate(destination.href);
    if (!userId) return;
    const owner = userId;
    void deps.current.recents.remember(owner, recentIds.owner === owner ? recentIds.ids : [], destination.id)
      .then(ids => setRecentIds(previous => previous.owner === owner ? { owner, ids } : previous));
  }, [close, recentIds, userId]);

  const searchCatalog = useCallback((query: string) => {
    const href = catalogSearchHref(query);
    if (!href) return;
    close();
    deps.current.navigate(href);
  }, [close]);

  const fullAccess: PaletteAccess = { ...access, admin: admin.owner === userId && admin.allowed };
  const ownRecents = recentIds.owner === userId ? recentIds.ids : EMPTY;
  const ownPins = pins.owner === userId ? pins.ids : EMPTY;
  const state = useMemo(() => ({
    open, available: enabled && !!userId, recentIds: ownRecents, pinnedIds: ownPins, currentPlace: enabled ? place : null, togglePin, go,
  }), [open, enabled, userId, ownRecents, ownPins, place, togglePin, go]);

  return (
    <CommandPaletteContext.Provider value={state}>
      {children}
      {visible ? (
        <CommandPaletteDialog
          destinations={allowedDestinations(fullAccess)}
          recentIds={recentIds.owner === userId ? recentIds.ids : []}
          onChoose={choose}
          onSearchCatalog={searchCatalog}
          onClose={close}
        />
      ) : null}
    </CommandPaletteContext.Provider>
  );
}

const EMPTY: readonly string[] = [];

type Row = { kind: "destination"; destination: PaletteDestination } | { kind: "catalog"; query: string };

export function paletteRows(query: string, destinations: readonly PaletteDestination[], recentIds: readonly string[]): Row[] {
  const rows: Row[] = searchDestinations(query, destinations, recentIds).map(destination => ({ kind: "destination", destination }));
  // A busca de livros vem depois dos destinos: o primeiro resultado nunca troca de tela por engano.
  if (catalogSearchHref(query)) rows.push({ kind: "catalog", query: query.trim() });
  return rows;
}

const ICONS: Record<PaletteDestination["group"], React.ComponentProps<typeof Ionicons>["name"]> = {
  Ler: "book-outline", Estudar: "school-outline", Organizar: "options-outline", Conta: "person-circle-outline", Ajuda: "help-circle-outline", Administração: "shield-checkmark-outline",
};

export function CommandPaletteDialog({ destinations, recentIds, onChoose, onSearchCatalog, onClose }: {
  destinations: readonly PaletteDestination[];
  recentIds: readonly string[];
  onChoose(destination: PaletteDestination): void;
  onSearchCatalog(query: string): void;
  onClose(): void;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= layout.sidebarBreakpoint;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rows = useMemo(() => paletteRows(query, destinations, recentIds), [query, destinations, recentIds]);
  const recentSet = useMemo(() => new Set(recentIds), [recentIds]);
  const selected = Math.min(active, Math.max(rows.length - 1, 0));

  const run = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === "destination") onChoose(row.destination); else onSearchCatalog(row.query);
  };
  const onKeyPress = (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    const key = event.nativeEvent.key;
    const prevent = () => (event as unknown as { preventDefault?: () => void }).preventDefault?.();
    if (key === "ArrowDown") { prevent(); setActive(index => (rows.length ? (Math.min(index, rows.length - 1) + 1) % rows.length : 0)); }
    else if (key === "ArrowUp") { prevent(); setActive(index => (rows.length ? (Math.min(index, rows.length - 1) - 1 + rows.length) % rows.length : 0)); }
    else if (key === "Escape") { prevent(); onClose(); }
  };
  const activeId = rows[selected] ? `palette-option-${selected}` : undefined;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.root, wide ? styles.rootWide : { paddingTop: Math.max(insets.top, space.lg) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar a paleta de comandos" style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }]} onPress={onClose} />
        <View
          accessibilityViewIsModal
          {...({ role: "dialog", "aria-modal": true, "aria-label": "Ir para" } as object)}
          style={[styles.panel, wide ? styles.panelWide : styles.panelNarrow, { backgroundColor: palette.panel, borderColor: palette.border, maxHeight: Math.max(320, height - (wide ? 160 : insets.top + space.xxxl)) }, elevation.floating]}
        >
          <View style={[styles.field, { borderBottomColor: palette.border }]}>
            <Ionicons name="search" size={18} color={palette.secondaryText} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={text => { setQuery(text); setActive(0); }}
              onKeyPress={onKeyPress}
              onSubmitEditing={() => run(rows[selected])}
              placeholder="Ir para uma tela ou buscar livros"
              placeholderTextColor={palette.secondaryText}
              accessibilityLabel="Ir para uma tela ou buscar livros"
              accessibilityHint="Setas escolhem, Enter abre, Esc fecha"
              {...({ role: "combobox", "aria-expanded": true, "aria-controls": "palette-results", "aria-activedescendant": activeId, "aria-autocomplete": "list" } as object)}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="go"
              blurOnSubmit={false}
              style={[typography.body, styles.input, { color: palette.text }]}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} style={styles.close} hitSlop={6}>
              <Ionicons name="close" size={20} color={palette.secondaryText} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list} {...({ id: "palette-results", role: "listbox", "aria-label": "Resultados" } as object)}>
            {rows.length ? rows.map((row, index) => {
              const focused = index === selected;
              const title = row.kind === "destination" ? row.destination.title : `Buscar livros: “${row.query}”`;
              const description = row.kind === "destination" ? row.destination.description : "Abre o catálogo com esta busca";
              const icon = row.kind === "destination" ? ICONS[row.destination.group] : "search-outline";
              const recent = row.kind === "destination" && !query.trim() && recentSet.has(row.destination.id);
              return (
                <Pressable
                  key={row.kind === "destination" ? row.destination.id : "catalog"}
                  {...({ id: `palette-option-${index}`, role: "option", "aria-selected": focused } as object)}
                  accessibilityLabel={`${title}. ${description}`}
                  onPress={() => run(row)}
                  onHoverIn={() => setActive(index)}
                  style={[styles.row, focused ? { backgroundColor: palette.accentSoft } : null]}
                >
                  <Ionicons name={icon} size={20} color={focused ? palette.accent : palette.secondaryText} />
                  <View style={styles.rowText}>
                    <AppText variant="body" style={styles.rowTitle} numberOfLines={2}>{title}</AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={2}>{description}</AppText>
                  </View>
                  {recent ? <AppText variant="caption" tone="secondary">Recente</AppText> : null}
                </Pressable>
              );
            }) : (
              <View style={styles.empty}>
                <AppText variant="body" tone="secondary">Nada encontrado. Digite duas letras ou mais para buscar livros no catálogo.</AppText>
              </View>
            )}
          </ScrollView>
          {wide ? <AppText variant="caption" tone="secondary" style={[styles.footer, { borderTopColor: palette.border }]}>↑ ↓ escolhem · Enter abre · Esc fecha</AppText> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Composição padrão: recentes no aparelho, Admin pelo servidor, navegação pelo expo-router. */
export function defaultCommandPaletteDependencies(checkAdmin: (signal: AbortSignal) => Promise<boolean>, recents: CommandPaletteDependencies["recents"], pins?: CommandPaletteDependencies["pins"]): CommandPaletteDependencies {
  return { recents, checkAdmin, pins, navigate: href => router.navigate(href as never) };
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", paddingHorizontal: space.md },
  rootWide: { paddingTop: 96 },
  panel: { width: "100%", borderWidth: 1, borderRadius: radius.lg, overflow: "hidden" },
  panelWide: { maxWidth: 560 },
  panelNarrow: { maxWidth: layout.narrow },
  field: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, borderBottomWidth: 1, minHeight: 56 },
  input: { flex: 1, minWidth: 0, paddingVertical: space.md },
  close: { minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" },
  list: { paddingVertical: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.sm, marginHorizontal: space.sm, borderRadius: radius.md },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontWeight: "600" },
  empty: { padding: space.xl },
  footer: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderTopWidth: 1 },
});
