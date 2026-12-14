import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { AppText, Button, Chip, ChipRow, radius, space, typography } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { savedViewsStore, type SavedViewsScreen } from "@/src/data/local/SavedViewsStore";
import { activeView, addView, defaultView, removeView, renameView, setDefaultView, MAX_VIEW_NAME, type SavedView } from "@/src/domain/views/savedViews";

/**
 * Vistas salvas (plano Bitlab, Onda 2, B1; 11/12/2026). O hook guarda e reaplica; a barra mostra as vistas, a contagem da vista
 * aberta e as ações. `apply` devolve um aviso quando parte da vista não existe mais (ex.: coleção apagada).
 */
const WORDS: Record<SavedViewsScreen, { example: string; save: string; kept: string }> = {
  library: { example: "Ex.: Lendo em PDF", save: "Salvar esta busca e estes filtros como vista", kept: "Os livros e anotações continuam iguais." },
  annotations: { example: "Ex.: Fixadas", save: "Salvar esta busca e estes filtros como vista", kept: "Os livros e anotações continuam iguais." },
  "admin-accounts": { example: "Ex.: Pausadas", save: "Salvar estes filtros como vista", kept: "As contas continuam iguais." },
};

export interface SavedViewsState<F> {
  screen: SavedViewsScreen;
  views: SavedView<F>[] | null;
  active: SavedView<F> | null;
  notice: { text: string; error: boolean } | null;
  apply(view: SavedView<F>): void;
  save(name: string): Promise<string | null>;
  rename(id: string, name: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  toggleDefault(id: string): Promise<void>;
}

const newId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** `current` null: o que está na tela não pode virar vista (ex.: busca por uma pessoa no Admin). `ready`: a tela já sabe o que existe (ex.: coleções lidas); só então a vista padrão é aplicada, uma vez por conta. */
export function useSavedViews<F>(screen: SavedViewsScreen, parse: (raw: unknown) => F | null, current: F | null, applyFilters: (filters: F) => string | null, ready = true): SavedViewsState<F> {
  const owner = libraryAccountScope.userId;
  const [views, setViews] = useState<SavedView<F>[] | null>(null);
  const [notice, setNotice] = useState<SavedViewsState<F>["notice"]>(null);
  const latest = useRef({ applyFilters, views }); latest.current = { applyFilters, views };
  const started = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    setViews(null);
    void savedViewsStore.get(screen, owner, parse).then(found => {
      if (!live) return;
      setViews(found);
    });
    return () => { live = false; };
  }, [screen, owner, parse]);
  useEffect(() => {
    const startKey = `${screen}:${owner ?? "local"}`;
    if (!views || !ready || started.current === startKey) return;
    started.current = startKey;
    const start = defaultView(views);
    if (start) { const warning = latest.current.applyFilters(start.filters); if (warning) setNotice({ text: warning, error: false }); }
  }, [views, ready, screen, owner]);

  const persist = useCallback(async (next: SavedView<F>[], done: string) => {
    setViews(next);
    try { await savedViewsStore.set(screen, owner, next); setNotice({ text: done, error: false }); }
    catch { setNotice({ text: "Não foi possível guardar neste aparelho. A mudança vale até fechar o Aldus.", error: true }); }
  }, [screen, owner]);

  const apply = useCallback((view: SavedView<F>) => {
    const warning = latest.current.applyFilters(view.filters);
    setNotice(warning ? { text: warning, error: false } : null);
  }, []);
  const save = useCallback(async (name: string) => {
    if (current === null) return "Limpe a busca para salvar a vista.";
    const change = addView(latest.current.views ?? [], name, current, newId());
    if (change.error !== null) return change.error;
    await persist(change.views, "Vista salva."); return null;
  }, [current, persist]);
  const rename = useCallback(async (id: string, name: string) => {
    const change = renameView(latest.current.views ?? [], id, name);
    if (change.error !== null) return change.error;
    await persist(change.views, "Vista renomeada."); return null;
  }, [persist]);
  const remove = useCallback((id: string) => persist(removeView(latest.current.views ?? [], id), `Vista excluída. ${WORDS[screen].kept}`), [persist, screen]);
  const toggleDefault = useCallback((id: string) => {
    const list = latest.current.views ?? [], isDefault = list.find(view => view.id === id)?.isDefault;
    return persist(setDefaultView(list, isDefault ? null : id), isDefault ? "A tela volta a abrir sem vista." : "A tela passa a abrir nesta vista.");
  }, [persist]);

  return { screen, views, active: views && current !== null ? activeView(views, current) : null, notice, apply, save, rename, remove, toggleDefault };
}

export function SavedViewsBar<F>({ state, count, canSave }: { state: SavedViewsState<F>; count: string | null; canSave: boolean }) {
  const { palette } = useAppTheme();
  const [editing, setEditing] = useState<{ id: string | null; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { views, active, notice } = state, words = WORDS[state.screen];
  // Nada salvo e nada a salvar: sem bloco vazio abrindo um vão na tela.
  if (!views || (!views.length && !editing && !canSave && !notice)) return null;

  const submit = async () => {
    if (!editing) return;
    const failure = editing.id ? await state.rename(editing.id, editing.name) : await state.save(editing.name);
    setError(failure); if (!failure) setEditing(null);
  };

  return (
    <View style={styles.box}>
      {views.length ? (
        <ChipRow label="Vistas salvas">
          {views.map(view => <Chip key={view.id} label={view.isDefault ? `${view.name} · padrão` : view.name} icon="bookmark-outline"
            selected={active?.id === view.id} onPress={() => { setEditing(null); state.apply(view); }} />)}
        </ChipRow>
      ) : null}
      {editing ? (
        <View style={styles.form}>
          <TextInput accessibilityLabel={editing.id ? "Novo nome da vista" : "Nome da vista"} value={editing.name} maxLength={MAX_VIEW_NAME} autoFocus
            onChangeText={name => { setEditing({ ...editing, name }); setError(null); }} onSubmitEditing={() => void submit()} placeholder={words.example}
            placeholderTextColor={palette.secondaryText} style={[styles.input, typography.body, { color: palette.text, borderColor: palette.border, backgroundColor: palette.input }]} />
          <View style={styles.row}>
            <Button label={editing.id ? "Renomear" : "Salvar"} onPress={() => void submit()} />
            <Button label="Cancelar" variant="ghost" onPress={() => { setEditing(null); setError(null); }} />
          </View>
          {error ? <AppText accessibilityRole="alert" style={{ color: palette.danger }}>{error}</AppText> : null}
        </View>
      ) : active ? (
        <View style={styles.row}>
          <AppText tone="secondary" style={styles.grow}>{`Vista “${active.name}”${count ? ` · ${count}` : ""}`}</AppText>
          <Button label="Renomear" variant="ghost" accessibilityLabel={`Renomear a vista ${active.name}`} onPress={() => setEditing({ id: active.id, name: active.name })} />
          <Button label={active.isDefault ? "Tirar padrão" : "Abrir sempre nela"} variant="ghost" accessibilityLabel={active.isDefault ? `Deixar de abrir a tela na vista ${active.name}` : `Abrir a tela sempre na vista ${active.name}`} onPress={() => void state.toggleDefault(active.id)} />
          <Button label="Excluir" variant="ghost" accessibilityLabel={`Excluir a vista ${active.name}`} onPress={() => void state.remove(active.id)} />
        </View>
      ) : canSave ? (
        <View style={styles.row}>
          {count ? <AppText tone="secondary" style={styles.grow}>{count}</AppText> : null}
          <Button label="Salvar vista" icon="bookmark-outline" variant="ghost" accessibilityLabel={words.save} onPress={() => setEditing({ id: null, name: "" })} />
        </View>
      ) : null}
      {notice ? <AppText accessibilityRole={notice.error ? "alert" : undefined} accessibilityLiveRegion="polite" tone={notice.error ? undefined : "secondary"}
        style={notice.error ? { color: palette.danger } : undefined}>{notice.text}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.xs },
  form: { gap: space.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  grow: { flexGrow: 1, flexShrink: 1 },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 44 },
});
