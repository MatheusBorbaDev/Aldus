import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, space } from "@/src/ui";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { buildHighlightExport, EXPORT_FILES, exportCounts, ExportedBook, HighlightExportFormat, highlightExportName, longReadwiseTexts } from "@/src/domain/study/highlightExport";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { canShareFile, copyText, saveTextFile, shareTextFile } from "@/src/presentation/services/exportFile";
import { loadHighlightExport } from "@/src/presentation/services/highlightExport";

const FORMATS: Array<{ value: HighlightExportFormat; label: string; description: string }> = [
  { value: "markdown", label: "Markdown", description: "Para colar no Notion ou no Obsidian (.md)" },
  { value: "readwise", label: "CSV para o Readwise", description: "Para importar no Readwise (.csv). Sem cor, capítulo e notas dos marcadores" },
  { value: "text", label: "Texto simples", description: "Para copiar em qualquer lugar (.txt)" },
];
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Exportar grifos e notas (30/11/2026): de um livro (`bookId`) ou de todos (`null`). O arquivo é feito neste aparelho e só sai dele se a
 * pessoa compartilhar ou salvar em outro lugar. Gratuito: não depende do plano.
 */
export function HighlightExportModal({ bookId, onClose }: { bookId: string | null; onClose(): void }) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [scope] = useState(() => libraryAccountScope.capture());
  const [books, setBooks] = useState<ExportedBook[] | null>(null);
  const [format, setFormat] = useState<HighlightExportFormat>("markdown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    loadHighlightExport(bookId).then(found => { if (live.current) setBooks(found); })
      .catch(failure => { if (live.current) setError(failure instanceof Error ? failure.message : "Não foi possível ler os grifos. Tente de novo."); });
    return () => { live.current = false; };
  }, [bookId]);

  const counts = exportCounts(books ?? []);
  const nothing = books !== null && !counts.highlights && !counts.bookmarkNotes;
  const onlyMarkers = format === "readwise" && !counts.highlights && counts.bookmarkNotes > 0;
  const long = format === "readwise" ? longReadwiseTexts(books ?? []) : 0;
  const ready = books !== null && !nothing && !onlyMarkers && !busy;

  const run = async (job: (text: string, name: string, mimeType: string) => Promise<string | null>) => {
    if (!books) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      // Uma troca de conta com a janela aberta nunca exporta as notas da conta anterior.
      scope.check();
      const name = highlightExportName(bookId === null ? null : books[0]?.title ?? "", format, Date.now());
      const done = await job(buildHighlightExport(books, format), name, EXPORT_FILES[format].mimeType);
      if (live.current) setMessage(done);
    } catch (failure) {
      if (live.current) setError(failure instanceof Error ? failure.message : "Não foi possível exportar. Tente de novo.");
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const save = () => run(async (text, name, mimeType) => await saveTextFile(name, mimeType, text) === "saved" ? (canShareFile ? "Arquivo salvo." : "Download iniciado.") : null);
  const share = () => run(async (text, name, mimeType) => { await shareTextFile(name, mimeType, text); return null; });
  const copy = () => run(async text => { await copyText(text); return "Texto copiado."; });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={[styles.backdrop, { backgroundColor: palette.overlay, paddingTop: Math.max(space.lg, insets.top), paddingBottom: Math.max(space.lg, insets.bottom) }]}>
        <View style={[styles.panel, { backgroundColor: palette.panel }]} accessibilityViewIsModal>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <AppText variant="heading" accessibilityRole="header">Exportar grifos e notas</AppText>
            {books === null && !error ? <View style={styles.row}><ActivityIndicator color={palette.accent} /><AppText variant="bodySmall" tone="secondary">Reunindo seus grifos…</AppText></View> : null}
            {nothing ? <AppText variant="body" tone="secondary">{bookId === null ? "Você ainda não tem grifos nem notas." : "Este livro ainda não tem grifos nem notas."}</AppText> : null}
            {books !== null && !nothing ? <>
              <AppText variant="bodySmall" tone="secondary">
                {[bookId === null ? plural(counts.books, "livro", "livros") : books[0].title, plural(counts.highlights, "grifo", "grifos"), counts.notes ? `${counts.notes} com nota` : null,
                  counts.bookmarkNotes ? plural(counts.bookmarkNotes, "nota de marcador", "notas de marcadores") : null].filter(Boolean).join(" · ")}
              </AppText>
              <View accessibilityRole="radiogroup" accessibilityLabel="Formato" style={styles.options}>
                {FORMATS.map(item => {
                  const checked = format === item.value;
                  return (
                    <Pressable key={item.value} accessibilityRole="radio" aria-checked={checked} accessibilityState={{ checked, disabled: busy }} accessibilityLabel={`${item.label}. ${item.description}`} disabled={busy}
                      onPress={() => { setFormat(item.value); setMessage(null); setError(null); }} style={[styles.option, { borderColor: checked ? palette.accent : palette.border, backgroundColor: checked ? palette.accentSoft : undefined }]}>
                      <Ionicons name={checked ? "radio-button-on" : "radio-button-off"} size={22} color={checked ? palette.accent : palette.secondaryText} />
                      <View style={styles.optionText}>
                        <AppText variant="label">{item.label}</AppText>
                        <AppText variant="caption" tone="secondary">{item.description}</AppText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              {onlyMarkers ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">O Readwise precisa de um trecho grifado, e aqui só há notas de marcadores. Use Markdown ou Texto simples.</AppText> : null}
              {long ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{plural(long, "grifo tem trecho ou nota", "grifos têm trecho ou nota")} com mais de 8.191 letras. O Aldus não corta nada, mas o Readwise pode não aceitar. Confira depois de importar.</AppText> : null}
              <AppText variant="caption" tone="secondary">Só saem os trechos que você grifou e as suas notas, nunca o livro. O arquivo é feito neste aparelho.</AppText>
            </> : null}
            {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
            {message ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{message}</AppText> : null}
          </ScrollView>
          <View style={[styles.foot, { borderTopColor: palette.separator }]}>
            {books !== null && !nothing ? <>
              {canShareFile ? <Button label="Compartilhar" icon="share-social-outline" variant="primary" disabled={!ready} onPress={() => void share()} /> : null}
              <Button label={canShareFile ? "Salvar em arquivo" : "Baixar arquivo"} icon="download-outline" variant={canShareFile ? "secondary" : "primary"} disabled={!ready} onPress={() => void save()} />
              {format !== "readwise" ? <Button label="Copiar texto" icon="copy-outline" disabled={!ready} onPress={() => void copy()} /> : null}
            </> : null}
            <Button label="Fechar" variant="ghost" disabled={busy} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space.lg },
  panel: { width: "100%", maxWidth: 520, maxHeight: "100%", flexShrink: 1, borderRadius: 16, overflow: "hidden" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: space.lg, gap: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  options: { gap: space.sm },
  option: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, borderWidth: 1, borderRadius: 12, paddingHorizontal: space.md, paddingVertical: space.sm },
  optionText: { flex: 1, minWidth: 0, gap: 2 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm, flexDirection: "row", flexWrap: "wrap" },
});
