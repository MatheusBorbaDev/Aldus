import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, SearchField, space } from "@/src/ui";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { MAX_COLLECTION_NAME } from "@/src/domain/library/collections";
import { normalizeLibraryText } from "@/src/domain/types/libraryOrganization";
import { editCollection } from "@/src/domain/usecases/EditCollection";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { emptyCollections, libraryOrganization } from "@/src/presentation/services/dependencies";
import { failureMessage } from "@/src/domain/errors/failure";

export interface CollectionBookOption { id: string; title: string; author: string; member: boolean }

/** Criar uma coleção ou escolher os livros dela (30/11/2026). `name` nulo = nova. Um livro pode estar em várias coleções. */
export function CollectionBooksModal({ name, books, onClose, onSaved }: {
  name: string | null; books: CollectionBookOption[]; onClose(): void; onSaved(name: string, count: number): Promise<void>;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [scope] = useState(() => libraryAccountScope.capture());
  // A lista é a de quando a janela abriu: uma sincronização no meio não muda o que está marcado.
  const [options] = useState(() => [...books].sort((a, b) => Number(b.member) - Number(a.member) || a.title.localeCompare(b.title, "pt-BR")));
  const [label, setLabel] = useState("");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(() => new Set(options.filter(book => book.member).map(book => book.id)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const visible = useMemo(() => {
    const wanted = normalizeLibraryText(query);
    return wanted ? options.filter(book => normalizeLibraryText(`${book.title} ${book.author}`).includes(wanted)) : options;
  }, [options, query]);
  const toggle = (id: string) => setChosen(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const save = async () => {
    setSaving(true); setError(null);
    try {
      const saved = await editCollection(libraryOrganization, emptyCollections, {
        name: name ?? label,
        create: name === null,
        add: options.filter(book => !book.member && chosen.has(book.id)).map(book => book.id),
        remove: options.filter(book => book.member && !chosen.has(book.id)).map(book => book.id),
      }, scope.check);
      scope.check();
      if (!live.current) return;
      // A coleção já está gravada: uma falha só ao atualizar a lista não pode parecer que ela se perdeu.
      await onSaved(saved, chosen.size).catch(() => undefined);
      if (live.current) onClose();
    } catch (failure) {
      try { scope.check(); } catch { return; }
      if (live.current) setError(failureMessage(failure, "Não foi possível salvar a coleção. Tente de novo."));
    } finally { if (live.current) setSaving(false); }
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!saving) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.backdrop, { backgroundColor: palette.overlay, paddingTop: Math.max(space.lg, insets.top), paddingBottom: Math.max(space.lg, insets.bottom) }]}>
        <View style={[styles.panel, { backgroundColor: palette.panel }]} accessibilityViewIsModal>
          <FlatList
            data={visible}
            keyExtractor={book => book.id}
            extraData={chosen}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            contentContainerStyle={styles.content}
            ListHeaderComponent={
              <View style={styles.head}>
                <AppText variant="heading" accessibilityRole="header">{name === null ? "Nova coleção" : name}</AppText>
                {name === null ? (
                  <TextInput accessibilityLabel="Nome da coleção" placeholder="Nome da coleção" placeholderTextColor={palette.secondaryText} autoFocus value={label} maxLength={MAX_COLLECTION_NAME}
                    editable={!saving} onChangeText={setLabel} style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.input }]} />
                ) : null}
                <AppText variant="bodySmall" tone="secondary">
                  {options.length ? "Marque os livros. Cada um pode estar em várias coleções." : "Você pode adicionar livros depois."}
                </AppText>
                {options.length > 8 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar livro" /> : null}
              </View>
            }
            ListEmptyComponent={query ? <AppText variant="bodySmall" tone="secondary">Nenhum livro encontrado.</AppText> : null}
            renderItem={({ item }) => {
              const checked = chosen.has(item.id);
              return (
                <Pressable accessibilityRole="checkbox" aria-checked={checked} accessibilityState={{ checked, disabled: saving }} accessibilityLabel={item.author ? `${item.title}, ${item.author}` : item.title}
                  disabled={saving} onPress={() => toggle(item.id)} style={[styles.row, { borderBottomColor: palette.separator }]}>
                  <Ionicons name={checked ? "checkbox" : "square-outline"} size={24} color={checked ? palette.accent : palette.secondaryText} />
                  <View style={styles.rowText}>
                    <AppText variant="label" numberOfLines={2}>{item.title}</AppText>
                    {item.author ? <AppText variant="caption" tone="secondary" numberOfLines={1}>{item.author}</AppText> : null}
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={[styles.foot, { borderTopColor: palette.separator }]}>
            {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
            {!chosen.size ? <AppText variant="caption" tone="secondary">Sem livros, a coleção fica só neste aparelho até receber o primeiro.</AppText> : null}
            <View style={styles.actions}>
              <AppText variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite" style={styles.count}>{chosen.size} {chosen.size === 1 ? "livro" : "livros"}</AppText>
              <Button label="Cancelar" variant="ghost" disabled={saving} onPress={onClose} />
              <Button label={name === null ? "Criar coleção" : "Salvar"} variant="primary" loading={saving} disabled={saving || (name === null && !label.trim())} onPress={() => void save()} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space.lg },
  panel: { width: "100%", maxWidth: 600, maxHeight: "100%", flexShrink: 1, borderRadius: 16, overflow: "hidden" },
  list: { flexShrink: 1 },
  content: { padding: space.lg },
  head: { gap: space.md, paddingBottom: space.sm },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: space.md, fontSize: typography.body.fontSize },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  count: { flexGrow: 1 },
});
