import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText, Button, Screen, ScreenHeader, radius, space } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { HighlightExportModal } from "@/src/presentation/components/HighlightExportModal";
import { loadHighlightExport } from "@/src/presentation/services/highlightExport";
import { exportLibraryCsv, libraryCsvCount } from "@/src/presentation/services/libraryCsvExport";
import { exportReadingTime, readingTimeCount } from "@/src/presentation/services/readingTimeExport";
import { exportCounts } from "@/src/domain/study/highlightExport";
import { exportHubItems, type ExportHubId, type ExportHubInput } from "@/src/domain/export/exportHub";
import { failureMessage } from "@/src/domain/errors/failure";

/**
 * Hub "Exportar" (plano Bitlab, Onda 2, B3; 10/12/2026): o que pode sair do Aldus, em que formato e quanto, antes de gerar.
 * Cada item usa o exportador que já existia; nada é enviado a outro serviço.
 */
export function ExportHubScreen() {
  const { palette } = useAppTheme();
  const { session, canUse } = useAuth();
  const studyUser = session && canUse("flashcards") ? session.user.id : null;
  const [counts, setCounts] = useState<Pick<ExportHubInput, "highlights" | "libraryBooks" | "reading" | "decks" | "failed">>({ highlights: null, libraryBooks: null, reading: null });
  const [exporting, setExporting] = useState(false), [busy, setBusy] = useState<ExportHubId | null>(null);
  const [message, setMessage] = useState<{ id: ExportHubId; text: string; error: boolean } | null>(null);
  const run = useRef(0);

  const load = useCallback(() => {
    const current = ++run.current;
    setCounts({ highlights: null, libraryBooks: null, reading: null, decks: studyUser ? null : undefined });
    void Promise.allSettled([loadHighlightExport(null), libraryCsvCount(), readingTimeCount(),
      studyUser ? flashcardsForUser(studyUser).load() : null]).then(([highlights, library, reading, study]) => {
      if (run.current !== current) return;
      const failed: Partial<Record<ExportHubId, string>> = {};
      if (highlights.status === "rejected") failed.highlights = failureMessage(highlights.reason, "Não foi possível contar os grifos. Tente de novo.");
      if (library.status === "rejected") failed.library = failureMessage(library.reason, "Não foi possível contar os livros. Tente de novo.");
      if (reading.status === "rejected") failed.reading = failureMessage(reading.reason, "Não foi possível ler o tempo de leitura. Tente de novo.");
      if (study.status === "rejected") failed.decks = failureMessage(study.reason, "Não foi possível contar os flashcards. Tente de novo.");
      setCounts({ decks: study.status === "rejected" ? null : study.value ? { decks: study.value.decks.length, cards: study.value.cards.length } : undefined, highlights: highlights.status === "fulfilled" ? exportCounts(highlights.value) : null,
        libraryBooks: library.status === "fulfilled" ? library.value : null, reading: reading.status === "fulfilled" ? reading.value : null, failed });
    });
  }, [studyUser]);
  useEffect(() => { load(); return () => { run.current++; }; }, [load, session?.user.id]);

  const act = async (id: ExportHubId) => {
    setMessage(null);
    if (id === "highlights") { setExporting(true); return; }
    if (id === "organization") { router.push("/legal/data" as never); return; }
    if (id === "decks") { router.push("/study" as never); return; }
    setBusy(id);
    try { const text = await (id === "reading" ? exportReadingTime() : exportLibraryCsv()); if (text) setMessage({ id, text, error: false }); }
    catch (failure) { setMessage({ id, text: failureMessage(failure, "Não foi possível exportar. Tente de novo."), error: true }); }
    finally { setBusy(null); }
  };

  const items = exportHubItems({ ...counts, signedIn: !!session });
  return (
    <Screen header={<ScreenHeader title="Exportar" subtitle="O que pode sair do Aldus, em que formato e quanto. O arquivo fica com você; nada é enviado a outro serviço." back />}>
      <View style={styles.list} {...({ role: "list", "aria-label": "Exportações" } as object)}>
        {items.map(item => (
          <View key={item.id} {...({ role: "listitem" } as object)} style={[styles.item, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <AppText variant="body" style={styles.title} accessibilityRole="header">{item.title}</AppText>
            <AppText tone="secondary">{item.description}</AppText>
            <AppText variant="caption" tone="secondary">Formatos: {item.formats.join(", ")}</AppText>
            <AppText>{item.summary ?? (item.blocked ? "" : "Contando…")}</AppText>
            {item.blocked ? <AppText tone="secondary" accessibilityRole={counts.failed?.[item.id] ? "alert" : undefined}>{item.blocked}</AppText> : null}
            {message?.id === item.id ? <AppText accessibilityRole={message.error ? "alert" : undefined} accessibilityLiveRegion="polite"
              style={message.error ? { color: palette.danger } : undefined}>{message.text}</AppText> : null}
            <View style={styles.actions}>
              <Button label={busy === item.id ? "Exportando…" : item.action} variant="secondary" accessibilityLabel={`${item.action}: ${item.title}`}
                disabled={!!item.blocked || busy !== null || (item.summary === null && item.id !== "organization")} onPress={() => void act(item.id)} />
              {counts.failed?.[item.id] ? <Button label="Tentar de novo" variant="ghost" onPress={load} /> : null}
            </View>
          </View>
        ))}
      </View>
      {exporting ? <HighlightExportModal bookId={null} onClose={() => { setExporting(false); load(); }} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  item: { gap: space.xs, padding: space.lg, borderWidth: 1, borderRadius: radius.lg },
  title: { fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
});
