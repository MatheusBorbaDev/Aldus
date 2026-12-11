import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { HighlightExportModal } from "@/src/presentation/components/HighlightExportModal";
import { AppText, Button, Chip, ChipRow, EmptyState, Screen, ScreenHeader, SearchField } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { organizedBookTitle } from "@/src/presentation/services/bookDisplay";
import type { OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { readHighlightLocation } from "@/src/domain/usecases/StudyHighlights";
import { readStudyLocation } from "@/src/domain/usecases/StudyBookmarks";
import { AnnotationItem, AnnotationKind, collectAnnotations, filterAnnotations } from "@/src/domain/study/allAnnotations";
import { studyColorSwatches } from "@/src/presentation/components/StudyPanelControls";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { failureMessage } from "@/src/domain/errors/failure";
import { SavedViewsBar, useSavedViews } from "@/src/presentation/components/SavedViewsBar";
import { parseAnnotationFilters, type AnnotationViewFilters } from "@/src/domain/views/savedViews";
import { countLabel } from "@/src/presentation/i18n/ptBR";

type Filter = AnnotationKind | "all" | "pinned";
const filters: Array<[Filter, string]> = [["all", "Tudo"], ["pinned", "Fixados"], ["highlight", "Grifos"], ["bookmark", "Marcadores"]];

/**
 * Todas as anotações (FASE 3, A2): grifos, notas e marcadores dos livros da conta numa lista com busca. Tocar abre o livro;
 * dentro dele o painel de grifos/marcadores leva ao trecho. Só lê: editar e excluir continuam no painel do livro.
 */
export function AllAnnotationsScreen() {
  const { palette } = useAppTheme();
  const [items, setItems] = useState<AnnotationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<Filter>("all");
  const [exporting, setExporting] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    setError(null);
    try {
      const [books, records] = await Promise.all([
        appDependencies.bookRepository.listActive(),
        libraryOrganization.list().catch((): OrganizationRecords => ({})),
      ]);
      const sources = await Promise.all(books.filter(book => !book.isDeleted).map(async book => ({
        book: { id: book.id, title: organizedBookTitle(book, records) },
        highlights: await appDependencies.highlightRepository.listByBookId(book.id),
        bookmarks: await appDependencies.bookmarkRepository.listByBookId(book.id),
      })));
      account.check();
      if (run.current === current) setItems(collectAnnotations(sources, highlight => readHighlightLocation(highlight), bookmark => {
        const location = readStudyLocation(bookmark);
        return location ? { name: location.name, chapterTitle: location.anchor.kind === "pdf-page" ? undefined : location.chapterTitle, sourcePage: location.anchor.kind === "pdf-page" ? location.anchor.sourcePage : undefined } : null;
      }));
    } catch (failure) {
      if (run.current === current) setError(failureMessage(failure, "Não foi possível carregar as anotações."));
    }
  }, []);
  // Voltar do livro reabre a tela: relê grifos e marcadores (auditoria 08/12/2026, B17).
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // Vistas salvas (Bitlab B1): busca e filtro com nome, por conta, no aparelho.
  const current = useMemo<AnnotationViewFilters>(() => ({ query, filter }), [query, filter]);
  const views = useSavedViews("annotations", parseAnnotationFilters, current, useCallback((next: AnnotationViewFilters) => { setQuery(next.query); setFilter(next.filter); return null; }, []));
  const visible = items ? filterAnnotations(items, query, filter) : [];
  return (
    <Screen header={<ScreenHeader title="Todas as anotações" subtitle="Grifos, notas e marcadores dos seus livros" back help="annotations" />}>
      {error ? <EmptyState icon="alert-circle-outline" title="Não foi possível carregar" description={error} /> : null}
      {!error && items === null ? <AppText tone="secondary">Carregando anotações…</AppText> : null}
      {items && items.length === 0 ? <EmptyState icon="bookmark-outline" title="Nenhuma anotação ainda" description="Grife um trecho ou crie um marcador dentro de um livro e ele aparece aqui." /> : null}
      {items && items.length > 0 ? <>
        <Button label="Exportar grifos e notas" icon="share-outline" accessibilityLabel="Exportar grifos e notas de todos os livros" onPress={() => setExporting(true)} style={styles.export} />
        <SearchField value={query} onChangeText={setQuery} placeholder="Buscar em trechos, notas e livros" label="Buscar nas anotações" />
        <ChipRow label="Mostrar">{filters.map(([value, label]) => <Chip key={value} label={label} selected={filter === value} onPress={() => setFilter(value)} />)}</ChipRow>
        <SavedViewsBar state={views} count={countLabel(visible.length, "anotação", "anotações")} canSave={!!query.trim() || filter !== "all"} />
        {!visible.length ? <AppText tone="secondary">Nenhuma anotação corresponde à busca.</AppText> : null}
        {visible.map(item => (
          <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`Abrir ${item.bookTitle}: ${item.text.slice(0, 80)}`}
            onPress={() => router.push({ pathname: "/reader/[bookId]", params: { bookId: item.bookId } })}
            style={[styles.card, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <View style={styles.meta}>
              {item.color ? <View style={[styles.dot, { backgroundColor: studyColorSwatches[item.color] }]} /> : null}
              <AppText variant="caption" tone="secondary" numberOfLines={2}>
                {[item.pinned ? "Fixado" : null, item.kind === "bookmark" ? "Marcador" : "Grifo", item.bookTitle, item.chapterTitle].filter(Boolean).join(" · ")}
              </AppText>
            </View>
            <AppText>{item.text}</AppText>
            {item.note ? <AppText tone="secondary">{item.note}</AppText> : null}
          </Pressable>
        ))}
      </> : null}
      {exporting ? <HighlightExportModal bookId={null} onClose={() => setExporting(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  export: { alignSelf: "flex-start" },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 6, minHeight: 44 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
