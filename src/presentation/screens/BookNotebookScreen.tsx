import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { organizedBookTitle } from "@/src/presentation/services/bookDisplay";
import type { OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { requestReaderJump } from "@/src/presentation/services/readerJump";
import { HighlightExportModal } from "@/src/presentation/components/HighlightExportModal";
import { studyColorSwatches } from "@/src/presentation/components/StudyPanelControls";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { BookNotebook, buildNotebook, CHAPTER_SENTENCE_LIMIT, NotebookChapterInfo, NotebookHighlight, NotebookSection } from "@/src/domain/study/bookNotebook";
import { notebookHighlights } from "@/src/domain/study/notebookHighlights";
import { entityList } from "@/src/domain/study/bookEntities";
import { FlashcardSnapshot, flashcardKindMeta, flashcardKind } from "@/src/domain/types/flashcards";
import { vocabularyList } from "@/src/domain/study/vocabulary";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { clozeFrontText } from "@/src/domain/study/flashcardCloze";
import { AppText, Button, EmptyState, radius, Screen, ScreenHeader, space } from "@/src/ui";
import { failureMessage } from "@/src/domain/errors/failure";

interface NotebookData {
  title: string;
  chapters: NotebookChapterInfo[];
  highlights: NotebookHighlight[];
  snapshot: FlashcardSnapshot | null;
}

/** O que a frente do flashcard pergunta, numa linha (a lacuna aparece escondida). */
function cardPrompt(card: NotebookSection["cards"][number]): string {
  const kind = flashcardKind(card);
  const text = kind === "cloze" ? clozeFrontText(card.statement ?? card.front, card.clozes ?? []) : card.statement || card.front || card.title || "";
  return text.replace(/\s+/g, " ").trim() || "Flashcard sem texto";
}

/**
 * Caderno do livro (Estudo 2.0, fase 3, 07/12/2026): por capítulo, na ordem do livro, o que você grifou e anotou, os flashcards
 * e "o capítulo em uma frase". Lê os grifos do repositório do livro e o estudo da conta; a única coisa gravada aqui é a frase.
 * Tocar num grifo vai ao trecho no leitor (mesmo caminho do "Ver no livro").
 */
export function BookNotebookScreen() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { user, canUse } = useAuth();
  const { palette } = useAppTheme();
  const cards = canUse("flashcards");
  const repository = useMemo(() => (user ? flashcardsForUser(user.id) : null), [user?.id]);
  const [data, setData] = useState<NotebookData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [allChapters, setAllChapters] = useState(false);
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = useRef(0);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    setError(null);
    try {
      const book = await appDependencies.bookRepository.findById(String(bookId));
      if (!book || book.isDeleted) throw new Error("Este livro não está na sua biblioteca.");
      // Sem capítulos guardados (livro só na nuvem), o caderno segue pela ordem dos grifos.
      const chapters = await appDependencies.chapterRepository.listByBookId(book.id).catch(() => []);
      const stored = await appDependencies.highlightRepository.listByBookId(book.id);
      const snapshot = repository ? await repository.load() : null;
      const records = await libraryOrganization.list().catch((): OrganizationRecords => ({}));
      account.check();
      const highlights = notebookHighlights(stored);
      if (run.current === current)
        setData({ title: organizedBookTitle(book, records), chapters: chapters.map((chapter) => ({ id: chapter.id, title: chapter.title, index: chapter.chapterIndex })), highlights, snapshot });
    } catch (failure) {
      if (run.current === current) setError(failureMessage(failure, "Não foi possível abrir o caderno."));
    }
  }, [bookId, repository]);
  // Voltar da revisão ou do leitor reabre a tela: relê grifos e flashcards (auditoria 08/12/2026, B38).
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const notebook: BookNotebook | null = useMemo(
    () => (data ? buildNotebook({ bookId: String(bookId), chapters: data.chapters, highlights: data.highlights, snapshot: cards ? data.snapshot : data.snapshot && { decks: [], cards: [], chapterSentences: data.snapshot.chapterSentences }, now }) : null),
    [data, bookId, cards, now],
  );

  const saveSentence = async () => {
    if (!editing || !repository || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      await repository.setChapterSentence(String(bookId), editing.key, editing.text);
      const snapshot = await repository.load();
      setData((value) => (value ? { ...value, snapshot } : value));
      setEditing(null);
      setMessage(editing.text.trim() ? "Frase do capítulo salva." : "Frase do capítulo apagada.");
    } catch (failure) {
      // O texto continua no campo para tentar de novo.
      setMessage(failureMessage(failure, "Não foi possível salvar a frase. Tente de novo."));
    } finally {
      setSaving(false);
    }
  };

  const openHighlight = (highlight: NotebookHighlight) => {
    requestReaderJump(String(bookId), highlight.anchor);
    router.push({ pathname: "/reader/[bookId]", params: { bookId: String(bookId) } });
  };

  const renderSection = (section: NotebookSection) => {
    const writing = editing?.key === section.key;
    return (
      <View key={section.key || "sem-capitulo"} style={[styles.section, { borderColor: palette.border, backgroundColor: palette.surface }]}>
        <AppText variant="heading" accessibilityRole="header">{section.title}</AppText>
        {section.key ? (
          writing ? (
            <View style={{ gap: space.sm }}>
              <TextInput
                accessibilityLabel={`O capítulo em uma frase: ${section.title}`}
                value={editing!.text}
                onChangeText={(text) => setEditing({ key: section.key, text })}
                maxLength={CHAPTER_SENTENCE_LIMIT}
                multiline
                autoFocus
                placeholder="Do que trata este capítulo, nas suas palavras?"
                placeholderTextColor={palette.secondaryText}
                style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.background }]}
              />
              <AppText variant="caption" tone="secondary">{editing!.text.length}/{CHAPTER_SENTENCE_LIMIT}</AppText>
              <View style={styles.row}>
                <Button label={saving ? "Salvando…" : "Salvar frase"} variant="primary" disabled={saving} onPress={() => void saveSentence()} />
                <Button label="Cancelar" variant="ghost" disabled={saving} onPress={() => setEditing(null)} />
              </View>
            </View>
          ) : section.sentence ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Editar a frase do capítulo: ${section.sentence}`} onPress={() => setEditing({ key: section.key, text: section.sentence ?? "" })}
              style={[styles.sentence, { borderLeftColor: palette.accent }]}>
              <AppText style={{ fontStyle: "italic" }}>{section.sentence}</AppText>
              <AppText variant="caption" tone="accent">Editar</AppText>
            </Pressable>
          ) : (
            <Button label="O capítulo em uma frase" icon="create-outline" variant="ghost" accessibilityLabel={`Escrever o capítulo em uma frase: ${section.title}`}
              onPress={() => setEditing({ key: section.key, text: "" })} style={styles.left} />
          )
        ) : null}
        {section.highlights.map((highlight) => (
          <Pressable key={highlight.id} accessibilityRole="link" accessibilityLabel={`Ver no livro: ${highlight.text.slice(0, 80)}`} onPress={() => openHighlight(highlight)}
            style={[styles.item, { borderColor: palette.separator }]}>
            <View style={styles.meta}>
              <View style={[styles.dot, { backgroundColor: studyColorSwatches[highlight.color] }]} />
              <AppText variant="caption" tone="secondary">{highlight.pinned ? "Grifo fixado" : "Grifo"}</AppText>
            </View>
            <AppText>{highlight.text}</AppText>
            {highlight.note ? <AppText tone="secondary">{highlight.note}</AppText> : null}
          </Pressable>
        ))}
        {section.cards.map((card) => (
          <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={`Abrir o deck do flashcard: ${cardPrompt(card).slice(0, 80)}`} onPress={() => router.push(`/decks/${card.deckId}` as never)}
            style={[styles.item, { borderColor: palette.separator }]}>
            <AppText variant="caption" tone="secondary">Flashcard · {flashcardKindMeta(flashcardKind(card) ?? "true-false").label}{card.status === "draft" ? " · rascunho" : ""}</AppText>
            <AppText numberOfLines={3}>{cardPrompt(card)}</AppText>
          </Pressable>
        ))}
      </View>
    );
  };

  const sentences = (notebook?.sections ?? []).flatMap((section) => (section.sentence ? [{ chapter: section.title, text: section.sentence }] : []));
  const words = cards && data ? vocabularyList(data.snapshot, String(bookId)).length : 0;
  const entities = cards && data ? entityList(data.snapshot, String(bookId)).length : 0;
  const empty = notebook && !notebook.sections.length;
  return (
    <Screen header={<ScreenHeader title="Caderno" subtitle={data?.title} back backLabel="Voltar" fallbackHref="/study" />}>
      {error ? <EmptyState icon="alert-circle-outline" title="Não foi possível abrir o caderno" description={error} /> : null}
      {!error && !notebook ? <AppText tone="secondary">Abrindo o caderno…</AppText> : null}
      {notebook ? (
        <>
          <AppText tone="secondary">
            {[`${notebook.highlightCount} ${notebook.highlightCount === 1 ? "grifo" : "grifos"}`, `${notebook.noteCount} ${notebook.noteCount === 1 ? "nota" : "notas"}`,
              cards ? `${notebook.cardCount} ${notebook.cardCount === 1 ? "flashcard" : "flashcards"}` : null].filter(Boolean).join(" · ")}
          </AppText>
          <View style={styles.row}>
            {cards && notebook.dueToday ? (
              <Button label={`Revisar ${notebook.dueToday} de hoje`} icon="play" variant="primary" accessibilityLabel={`Revisar ${notebook.dueToday} ${notebook.dueToday === 1 ? "flashcard" : "flashcards"} deste livro que vencem hoje`}
                onPress={() => router.push({ pathname: "/study/today", params: { bookId: String(bookId) } } as never)} />
            ) : null}
            <Button label="Abrir o livro" icon="book-outline" variant={cards && notebook.dueToday ? "secondary" : "primary"} onPress={() => router.push({ pathname: "/reader/[bookId]", params: { bookId: String(bookId) } })} />
            {cards ? <Button label={entities ? `Personagens e conceitos (${entities})` : "Personagens e conceitos"} icon="id-card-outline" variant="ghost"
              accessibilityLabel={entities ? `Personagens e conceitos deste livro: ${countLabel(entities, "ficha", "fichas")}` : "Personagens e conceitos deste livro"}
              onPress={() => router.push({ pathname: "/study/entities", params: { bookId: String(bookId) } } as never)} /> : null}
            {words ? <Button label={`Vocabulário (${words})`} icon="text-outline" variant="ghost" accessibilityLabel={`Vocabulário deste livro: ${countLabel(words, "palavra", "palavras")}`} onPress={() => router.push({ pathname: "/study/vocabulary", params: { bookId: String(bookId) } } as never)} /> : null}
            {notebook.highlightCount || sentences.length ? <Button label="Exportar" icon="share-outline" variant="ghost" accessibilityLabel="Exportar grifos e notas deste livro" onPress={() => setExporting(true)} /> : null}
          </View>
          {message ? <AppText variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite">{message}</AppText> : null}
          {empty ? (
            <EmptyState icon="book-outline" title="Caderno vazio por enquanto" description="Grife um trecho no livro, crie um flashcard dele ou escreva cada capítulo em uma frase: tudo aparece aqui, por capítulo." />
          ) : null}
          {notebook.sections.map(renderSection)}
          {notebook.emptyChapters.length ? (
            <>
              <Button label={allChapters ? "Esconder capítulos sem anotações" : `Mostrar capítulos sem anotações (${notebook.emptyChapters.length})`} variant="ghost"
                trailingIcon={allChapters ? "chevron-up" : "chevron-down"} expanded={allChapters} onPress={() => setAllChapters(!allChapters)} style={styles.left} />
              {allChapters ? notebook.emptyChapters.map(renderSection) : null}
            </>
          ) : null}
        </>
      ) : null}
      {exporting ? <HighlightExportModal bookId={String(bookId)} sentences={sentences} onClose={() => setExporting(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  left: { alignSelf: "flex-start" },
  sentence: { borderLeftWidth: 3, paddingLeft: space.md, paddingVertical: space.xs, gap: 2, minHeight: 44, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.md, minHeight: 72, textAlignVertical: "top", fontSize: typography.body.fontSize },
  item: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: 4, minHeight: 44 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
