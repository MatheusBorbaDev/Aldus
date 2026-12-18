import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Switch, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ActionMenu, AppText, Button, EmptyState, IconButton, Screen, ScreenHeader, SearchField, radius, space } from "@/src/ui";
import { createFlashcardDeckId, createFlashcardId, flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { failureMessage } from "@/src/domain/errors/failure";
import { bookDeckFor, newBookDeck } from "@/src/domain/study/passageFlashcard";
import { VOCABULARY_LIMIT, vocabularyFlashcard, vocabularyList, wordCard } from "@/src/domain/study/vocabulary";
import { FlashcardSnapshot, isPlayableFlashcard, VocabularyEntry } from "@/src/domain/types/flashcards";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useSingleFlight } from "@/src/presentation/hooks/useSingleFlight";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { requestReaderJump } from "@/src/presentation/services/readerJump";

/** Busca sem diferenciar acento nem maiúscula. */
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** A frase com a palavra em destaque. */
function Sentence({ entry }: { entry: VocabularyEntry }) {
  if (!entry.sentence || entry.wordStart === null) return null;
  const end = entry.wordStart + entry.word.length;
  return <AppText variant="bodySmall" tone="secondary">{entry.sentence.slice(0, entry.wordStart)}<AppText variant="bodySmall" style={{ fontWeight: "700" }}>{entry.sentence.slice(entry.wordStart, end)}</AppText>{entry.sentence.slice(end)}</AppText>;
}

/** Vocabulário (Estudo 2.0, fase 5, 14/12/2026): as palavras que você consultou em "Definir", com a frase do livro. */
export function VocabularyScreen() {
  const params = useLocalSearchParams<{ bookId?: string }>();
  const bookId = typeof params.bookId === "string" ? params.bookId : null;
  const { user } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<VocabularyEntry | "all" | null>(null);
  const run = useRef(0);
  const single = useSingleFlight();

  const load = useCallback(async () => {
    const current = ++run.current;
    try { const value = await repository.load(); if (run.current === current) { setSnapshot(value); setError(null); } }
    catch (failure) { if (run.current === current) setError(failureMessage(failure, "Não foi possível abrir o vocabulário.")); }
  }, [repository]);
  useFocusEffect(useCallback(() => { void load(); return () => { run.current++; }; }, [load]));

  const all = useMemo(() => vocabularyList(snapshot, bookId), [snapshot, bookId]);
  const shown = useMemo(() => {
    const needle = plain(query.trim());
    return needle ? all.filter(entry => plain(`${entry.word} ${entry.sentence ?? ""} ${entry.bookTitle}`).includes(needle)) : all;
  }, [all, query]);
  const paused = snapshot?.vocabularyPaused === true;

  const change = (action: () => Promise<string | null>, fallback: string) => single(async () => {
    setMessage(null); setError(null);
    try { const done = await action(); await load(); setMessage(done); }
    catch (failure) { setError(failureMessage(failure, fallback)); }
  });
  const createCard = (entry: VocabularyEntry) => change(async () => {
    const book = { id: entry.bookId, title: entry.bookTitle }, now = Date.now();
    const deck = bookDeckFor(snapshot!.decks, book) ?? newBookDeck(book, createFlashcardDeckId(), now);
    const card = vocabularyFlashcard(entry, createFlashcardId(), deck.id, now);
    await repository.createWordCard(entry.id, deck, card);
    return isPlayableFlashcard(card) ? `Flashcard de “${entry.word}” criado no deck “${deck.title}”.` : `Flashcard de “${entry.word}” criado. Abra-o para escrever a resposta.`;
  }, "Não foi possível criar o flashcard. Nada foi gravado.");
  const setPaused = (value: boolean) => change(async () => { await repository.setVocabularyPaused(value); return null; }, "Não foi possível mudar esta opção.");
  const remove = (ids: string[]) => change(async () => { await repository.forgetWords(ids); return ids.length === 1 ? "Palavra removida." : "Palavras removidas."; }, "Não foi possível remover.");
  const openBook = (entry: VocabularyEntry) => {
    if (entry.anchor) requestReaderJump(entry.bookId, entry.anchor);
    router.push({ pathname: "/reader/[bookId]", params: { bookId: entry.bookId } });
  };

  const item = (entry: VocabularyEntry) => {
    const card = snapshot ? wordCard(snapshot, entry) : null;
    return (
      <View style={[styles.item, { borderColor: palette.border, backgroundColor: palette.surface }]}>
        <View style={styles.row}>
          <AppText variant="heading" style={styles.word}>{entry.word}</AppText>
          <IconButton icon="ellipsis-horizontal" label={`Mais opções de ${entry.word}`} onPress={() => setMenu(entry)} />
        </View>
        <Sentence entry={entry} />
        <AppText variant="caption" tone="secondary">{[bookId ? null : entry.bookTitle, entry.chapterTitle, entry.lookups > 1 ? `consultada ${entry.lookups} vezes` : null].filter(Boolean).join(" · ")}</AppText>
        <View style={styles.actions}>
          {card ? <Button label="Ver flashcard" icon="albums-outline" variant="ghost" accessibilityLabel={`Ver o flashcard de ${entry.word}`} onPress={() => router.push(`/decks/${card.deckId}` as never)} />
            : <Button label="Criar flashcard" icon="add-circle-outline" variant="secondary" accessibilityLabel={`Criar flashcard de ${entry.word}`} onPress={() => void createCard(entry)} />}
        </View>
      </View>
    );
  };

  const header = (
    <View style={styles.head}>
      <View style={styles.row}>
        <View style={styles.word}>
          <AppText variant="label">Guardar o que eu consultar</AppText>
          <AppText variant="caption" tone="secondary">Ao tocar em Definir no leitor, a palavra e a frase ficam aqui e vão com a sua conta para os outros aparelhos.</AppText>
        </View>
        <Switch accessibilityLabel="Guardar as palavras que eu consultar" value={!paused} disabled={!snapshot} onValueChange={value => void setPaused(!value)} />
      </View>
      {all.length > 8 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar no vocabulário" /> : null}
      {message ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{message}</AppText> : null}
      {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
      {all.length ? <View style={styles.row}>
        <AppText variant="bodySmall" tone="secondary" style={styles.word}>{countLabel(shown.length, "palavra", "palavras")}</AppText>
        <Button label="Apagar todas" variant="ghost" accessibilityLabel={bookId ? "Apagar todas as palavras deste livro" : "Apagar todas as palavras"} onPress={() => setMenu("all")} />
      </View> : null}
      {(snapshot?.vocabulary?.length ?? 0) >= VOCABULARY_LIMIT ? <AppText variant="caption" tone="secondary">Ficam guardadas as {VOCABULARY_LIMIT.toLocaleString("pt-BR")} palavras mais recentes.</AppText> : null}
    </View>
  );
  return (
    <Screen scroll={false} header={<ScreenHeader title="Vocabulário" subtitle={bookId && all[0] ? all[0].bookTitle : "Palavras que você consultou nos livros"} back backLabel="Voltar" fallbackHref="/study" />}>
      <FlatList
        data={shown}
        keyExtractor={entry => entry.id}
        renderItem={({ item: entry }) => item(entry)}
        ListHeaderComponent={header}
        ListEmptyComponent={snapshot ? <EmptyState icon="book-outline" title={query.trim() ? "Nenhuma palavra encontrada" : "Nenhuma palavra ainda"}
          description={query.trim() ? "Tente outra busca." : paused ? "Ligue a opção acima e toque em Definir numa palavra do livro." : "No leitor, pressione uma palavra e toque em Definir. Ela aparece aqui com a frase do livro."} /> : null}
        contentContainerStyle={styles.list}
        initialNumToRender={10}
      />
      <ActionMenu visible={menu !== null} title={menu === "all" ? "Apagar todas as palavras? Os flashcards criados continuam." : menu?.word ?? ""} onClose={() => setMenu(null)} items={menu === "all"
        ? [{ key: "clear", label: `Apagar ${countLabel(all.length, "palavra", "palavras")}`, icon: "trash-outline", onPress: () => void remove(all.map(entry => entry.id)) }]
        : menu ? [
          { key: "book", label: menu.anchor ? "Ver no livro" : "Abrir o livro", icon: "book-outline", onPress: () => openBook(menu) },
          { key: "remove", label: "Remover do vocabulário", icon: "trash-outline", onPress: () => void remove([menu.id]) },
        ] : []} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.md, paddingBottom: space.xxl },
  head: { gap: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  word: { flex: 1 },
  item: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
