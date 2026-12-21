import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { Bookmark } from "@/src/domain/repositories/BookmarkRepository";
import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import { ReadingAnchor } from "@/src/domain/types/readingAnchor";
import { readStudyLocation } from "@/src/domain/usecases/StudyBookmarks";
import { readHighlightLocation } from "@/src/domain/usecases/StudyHighlights";
import { orderHighlights } from "@/src/domain/study/pinnedHighlights";
import { studyColorNames, studyColorSwatches } from "@/src/presentation/components/StudyPanelControls";
import { appDependencies } from "@/src/presentation/services/dependencies";
import type { ReaderSideTab } from "@/src/presentation/layout/desktopSheet";
import { useReaderChromeStore } from "@/src/presentation/stores/readerChromeStore";
import { ReaderPalette } from "@/src/theme/tokens";

const LABELS: Record<ReaderSideTab, string> = { contents: "Sumário", highlights: "Grifos", bookmarks: "Marcadores" };

/**
 * Painel lateral do PC (30/11/2026): sumário, grifos e marcadores com suas notas, ao lado do livro. Não é uma janela: continua aberto
 * enquanto a pessoa lê, e clicar num item leva até ele. Criar, editar e excluir continuam em Marcações. Um trecho que não é achado,
 * ou que aparece em mais de um lugar, só mostra o aviso: o livro não se move.
 */
export function ReaderSidePanel({ bookId, width, menusVisible, tabs, tab, onTab, onClose, chapters, chapterIndex, onChapter, highlights, reloadKey, feedback, onNavigate, onOpenMarkings, palette }: {
  bookId: string;
  width: number;
  /** Os menus do livro passam por cima do painel: o conteúdo abre espaço para eles. */
  menusVisible: boolean;
  tabs: ReaderSideTab[];
  tab: ReaderSideTab;
  onTab: (tab: ReaderSideTab) => void;
  onClose: () => void;
  chapters: { index: number; title: string }[];
  chapterIndex: number;
  onChapter: (index: number) => void;
  highlights: Highlight[];
  /** Muda quando Marcações fecha: os marcadores podem ter mudado. */
  reloadKey: unknown;
  feedback: string | null;
  onNavigate: (anchor: ReadingAnchor) => void;
  onOpenMarkings: () => void;
  palette: ReaderPalette;
}) {
  const menus = useReaderChromeStore();
  const [bookmarks, setBookmarks] = useState<Bookmark[] | null>(null), [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => {
    if (tab !== "bookmarks") return;
    let active = true;
    setBookmarks(null); setFailed(false);
    appDependencies.bookmarkRepository.listByBookId(bookId).then(values => { if (active) setBookmarks(values); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [tab, bookId, reloadKey, again]);

  const item = (key: string, label: string, onPress: (() => void) | null, children: React.ReactNode, selected = false) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !onPress, selected }} aria-current={selected ? "true" : undefined} disabled={!onPress} onPress={onPress ?? undefined}
      style={[styles.item, { borderColor: selected ? palette.accent : palette.separator, borderLeftWidth: selected ? 4 : 1 }]}>{children}</Pressable>
  );
  const note = (value: string | undefined | null) => value?.trim() ? <Text style={[styles.note, { color: palette.secondaryText }]}>{value.trim()}</Text> : null;
  const empty = (value: string) => <Text style={[styles.empty, { color: palette.secondaryText }]}>{value}</Text>;

  return (
    <View role="complementary" aria-label="Painel do livro" testID="reader-side-panel" style={[styles.panel, { width, paddingTop: menusVisible ? menus.header : 0, paddingBottom: menusVisible ? menus.footer : 0, backgroundColor: palette.panel, borderRightColor: palette.separator }]}>
      <View style={styles.header}>
        <View role="tablist" style={styles.tabs}>
          {tabs.map(value => {
            const selected = value === tab;
            return <Pressable key={value} accessibilityRole="tab" accessibilityLabel={LABELS[value]} accessibilityState={{ selected }} aria-selected={selected} onPress={() => onTab(value)}
              style={[styles.tab, { borderBottomColor: selected ? palette.accent : "transparent" }]}>
              <Text style={[typography.bodySmall, { color: selected ? palette.text : palette.secondaryText, fontWeight: selected ? "700" : "500" }]}>{LABELS[value]}</Text>
            </Pressable>;
          })}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar o painel" onPress={onClose} style={styles.close}><Ionicons name="close" size={20} color={palette.text} /></Pressable>
      </View>
      {feedback ? <Text accessibilityRole="alert" style={[styles.feedback, { color: palette.text, borderColor: palette.accent }]}>{feedback}</Text> : null}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
        {tab === "contents" ? chapters.map(chapter => item(`c${chapter.index}`, `Ir para: ${chapter.title}`, () => onChapter(chapter.index),
          <Text style={[typography.body, { color: palette.text, fontWeight: chapter.index === chapterIndex ? "700" : "400" }]}>{chapter.title}</Text>, chapter.index === chapterIndex)) : null}
        {tab === "highlights" ? <>
          {orderHighlights(highlights).map(highlight => {
            const location = readHighlightLocation(highlight), quote = highlight.highlightedText.replace(/\s+/g, " ").trim();
            return item(highlight.id, `Ir ao grifo em ${studyColorNames[highlight.colorLabel]?.toLowerCase() ?? "amarelo"}: ${quote.slice(0, 70)}`, location ? () => onNavigate(location.anchor) : null, <>
              <View style={[styles.mark, { backgroundColor: studyColorSwatches[highlight.colorLabel] ?? studyColorSwatches.yellow, borderColor: palette.secondaryText }]} />
              <Text numberOfLines={4} style={[styles.quote, { color: palette.text }]}>{quote}</Text>
              {note(location?.note)}
              {location ? null : note("A posição deste grifo não foi reconhecida.")}
            </>);
          })}
          {!highlights.length ? empty("Seus grifos aparecem aqui. Arraste sobre o texto para criar um.") : null}
        </> : null}
        {tab === "bookmarks" ? failed ? <>
          <Text accessibilityRole="alert" style={[styles.empty, { color: palette.text }]}>Não foi possível abrir os marcadores.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente" onPress={() => setAgain(value => value + 1)} style={[styles.button, { borderColor: palette.separator }]}><Text style={{ color: palette.text, fontWeight: "600" }}>Tentar novamente</Text></Pressable>
        </> : !bookmarks ? empty("Abrindo…") : <>
          {bookmarks.map(bookmark => {
            const location = readStudyLocation(bookmark), name = location?.name ?? "Marcador antigo";
            return item(bookmark.id, `Ir ao marcador: ${name}`, location ? () => onNavigate(location.anchor) : null, <>
              <Text style={[typography.body, { color: palette.text, fontWeight: "600" }]}>{name}</Text>
              {location?.anchor.kind === "pdf-page" && name !== `Página ${location.anchor.sourcePage}` ? note(`Página ${location.anchor.sourcePage}`) : location && location.chapterTitle !== name ? note(location.chapterTitle) : null}
              {note(bookmark.note)}
              {location ? null : note("A posição deste marcador não foi reconhecida.")}
            </>);
          })}
          {!bookmarks.length ? empty("Seus marcadores aparecem aqui.") : null}
        </> : null}
        {tab !== "contents" ? <Pressable accessibilityRole="button" accessibilityLabel="Criar e editar em Marcações" onPress={onOpenMarkings} style={[styles.button, { borderColor: palette.separator }]}>
          <Text style={{ color: palette.text, fontWeight: "600" }}>Criar e editar em Marcações</Text>
        </Pressable> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { position: "absolute", top: 0, bottom: 0, left: 0, zIndex: 15, borderRightWidth: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 6, paddingTop: 8 },
  tabs: { flex: 1, flexDirection: "row" },
  tab: { minHeight: 44, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderBottomWidth: 3 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  feedback: { ...typography.bodySmall, marginHorizontal: 16, marginTop: 10, padding: 10, borderWidth: 1, borderRadius: 8 },
  scroll: { flex: 1 },
  list: { padding: 16, gap: 8 },
  item: { minHeight: 44, justifyContent: "center", borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  mark: { width: 28, height: 8, borderRadius: 4, borderWidth: 1 },
  quote: { ...typography.body },
  note: { ...typography.bodySmall },
  empty: { ...typography.bodySmall },
  button: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
