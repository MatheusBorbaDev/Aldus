import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  useAuth,
  useFeatureAccess,
} from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import {
  Flashcard,
  FlashcardSnapshot,
  flashcardKind,
  flashcardKindMeta,
  isPlayableFlashcard,
} from "@/src/domain/types/flashcards";
import { clozeFrontText } from "@/src/domain/study/flashcardCloze";
import { dueCards } from "@/src/domain/study/flashcardSrs";
import { startOfNextLocalDay } from "@/src/domain/study/todayQueue";
import { isExamCard } from "@/src/domain/study/mockExam";
import { FlashcardCreateModal } from "@/src/presentation/components/flashcards/FlashcardCreateModal";
import { exportDeck } from "@/src/presentation/services/deckTransfer";
import { ActionMenu, AppText, Button, EmptyState, radius, Screen, ScreenHeader, space, touchTarget, typography } from "@/src/ui";
import { failureMessage } from "@/src/domain/errors/failure";

export default function Deck() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <DeckContent /> : <FeatureDenied />}</AuthGuard>;
}

/** Um deck (redesenho, etapa 5): "Estudar" é a ação principal; a lista mostra o que falta completar em cada flashcard. */
function DeckContent() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { user, canUse } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [card, setCard] = useState<Flashcard | null>(null),
    [name, setName] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [removing, setRemoving] = useState(false),
    [exporting, setExporting] = useState(false),
    [notice, setNotice] = useState("");
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void repository
        .load()
        .then((s) => {
          if (active) setSnapshot(s);
        })
        .catch((e) => {
          if (active) setError(failureMessage(e, "Não foi possível carregar o deck."));
        });
      return () => {
        active = false;
      };
    }, [repository]),
  );
  const deck = snapshot?.decks.find((d) => d.id === deckId),
    cards = snapshot?.cards.filter((c) => c.deckId === deckId) ?? [];
  const playable = cards.filter(isPlayableFlashcard), due = dueCards(playable, startOfNextLocalDay(Date.now()) - 1).length;
  const save = async (value: Flashcard) => {
    if (!canUse("flashcards")) throw new Error("Flashcards indisponíveis.");
    if (card) await repository.updateCard(value);
    else await repository.createCards([value]);
    try {
      setSnapshot(await repository.load());
    } catch {
      setError("Flashcard salvo. Reabra o deck para atualizar a lista.");
    }
  };
  const saveName = () => {
    if (!deck || !name?.trim() || busy) return;
    setBusy(true);
    void repository
      .updateDeck({ ...deck, title: name.trim(), updatedAt: Date.now() })
      .then(() => repository.load())
      .then((s) => {
        setSnapshot(s);
        setName(null);
      })
      .catch((e) => setError(failureMessage(e, "Não foi possível salvar o nome do deck.")))
      .finally(() => setBusy(false));
  };
  const openCard = (value: Flashcard | null) => { setCard(value); setEditing(true); };
  // Excluir (auditoria 08/12/2026, M29): o deck pela tela dele e o flashcard pela edição, sempre depois de um "Sim".
  const removeDeck = () => {
    if (!deck || busy) return;
    setBusy(true);
    void repository
      .removeDeck(deck.id)
      .then(() => router.replace("/study" as never))
      .catch((e) => {
        setError(failureMessage(e, "Não foi possível excluir o deck."));
        setBusy(false);
      });
  };
  const removeCard = async () => {
    if (!card) return;
    await repository.removeCard(card.id);
    try {
      setSnapshot(await repository.load());
    } catch {
      setError("Flashcard excluído. Reabra o deck para atualizar a lista.");
    }
  };
  // Exportar (Estudo 2.0, fase 4, 14/12/2026): a planilha volta para o Aldus; o texto de frente e verso serve ao Anki e ao Quizlet.
  const exportAs = (format: "csv" | "txt") => {
    if (!deck || busy) return;
    setBusy(true); setError(""); setNotice("");
    void exportDeck(deck, cards, format)
      .then((text) => { if (text) setNotice(text); })
      .catch((e) => setError(failureMessage(e, "Não foi possível exportar o deck.")))
      .finally(() => setBusy(false));
  };
  const removeWarning = (title: string, count: number) =>
    `Excluir o deck ${title}? ${count === 0 ? "Ele não tem flashcards." : count === 1 ? "O flashcard dele também é apagado." : `Os ${count} flashcards dele também são apagados.`} Não dá para desfazer.`;
  const subtitle = deck
    ? `${cards.length} ${cards.length === 1 ? "flashcard" : "flashcards"} · ${playable.length} ${playable.length === 1 ? "pronto" : "prontos"}${due ? ` · ${due} para hoje` : ""}`
    : undefined;
  return (
    <Screen header={<ScreenHeader title={deck?.title ?? "Deck"} subtitle={subtitle} back backLabel="Voltar aos decks" fallbackHref="/study" />}>
      {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
      {!snapshot && !error ? (
        <View accessibilityLabel="Carregando deck" style={styles.loading}><ActivityIndicator color={palette.accent} /></View>
      ) : snapshot && !deck ? (
        <EmptyState icon="albums-outline" title="Deck não encontrado." description="Ele pode ter sido removido neste dispositivo.">
          <Button label="Voltar aos decks" onPress={() => router.replace("/study" as never)} />
        </EmptyState>
      ) : deck ? (
        <>
          <View style={styles.actions}>
            <Button label="Estudar" icon="play" variant="primary" disabled={!playable.length} accessibilityHint={playable.length ? undefined : "Complete ao menos um flashcard para estudar"} onPress={() => router.push(`/study/${deck.id}` as never)} />
            <Button label="Criar flashcard" icon="add" onPress={() => openCard(null)} />
            {cards.some(isExamCard) ? <Button label="Simulado" icon="school-outline" variant="ghost" onPress={() => router.push({ pathname: "/study/exam", params: { deckId: deck.id } } as never)} /> : null}
            <Button label="Usar na batalha" icon="people-outline" variant="ghost" onPress={() => router.push({ pathname: "/battle", params: { deckId: deck.id } } as never)} />
            {cards.length ? <Button label="Exportar" icon="download-outline" accessibilityLabel="Exportar deck" variant="ghost" disabled={busy} onPress={() => setExporting(true)} /> : null}
            <Button label="Importar" icon="cloud-upload-outline" accessibilityLabel="Importar flashcards para este deck" variant="ghost" onPress={() => router.push({ pathname: "/decks/import", params: { deckId: deck.id } } as never)} />
            {name === null ? <Button label="Editar deck" icon="create-outline" variant="ghost" onPress={() => setName(deck.title)} /> : null}
            {name === null && !removing ? <Button label="Excluir deck" icon="trash-outline" variant="ghost" onPress={() => setRemoving(true)} /> : null}
          </View>
          {notice ? <AppText variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite">{notice}</AppText> : null}
          <ActionMenu visible={exporting} title="Exportar deck" onClose={() => setExporting(false)} items={[
            { key: "csv", label: "Planilha (CSV)", description: "Guarda tudo e volta para o Aldus; abre no Excel e no Planilhas Google", icon: "grid-outline", onPress: () => exportAs("csv") },
            { key: "txt", label: "Anki e Quizlet (texto)", description: "Só frente e verso dos completos, uma linha por flashcard", icon: "document-text-outline", onPress: () => exportAs("txt") },
          ]} />
          {name !== null ? (
            <View style={[styles.rename, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="label">Nome do deck</AppText>
              <TextInput
                accessibilityLabel="Nome do deck"
                value={name}
                onChangeText={setName}
                onSubmitEditing={saveName}
                autoFocus
                style={[styles.input, typography.body, { color: palette.text, backgroundColor: palette.input, borderColor: palette.border }]}
              />
              <View style={styles.actions}>
                <Button label="Salvar nome" variant="primary" disabled={busy || !name.trim()} loading={busy} onPress={saveName} />
                <Button label="Cancelar" accessibilityLabel="Cancelar edição do deck" variant="ghost" disabled={busy} onPress={() => setName(null)} />
              </View>
            </View>
          ) : null}
          {removing ? (
            <View style={[styles.rename, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="body" accessibilityRole="alert">{removeWarning(deck.title, cards.length)}</AppText>
              <View style={styles.actions}>
                <Button label="Sim, excluir o deck" variant="danger" disabled={busy} loading={busy} onPress={removeDeck} />
                <Button label="Manter o deck" variant="ghost" disabled={busy} onPress={() => setRemoving(false)} />
              </View>
            </View>
          ) : null}
          {!playable.length && cards.length ? <AppText variant="bodySmall" tone="secondary">Nenhum flashcard está pronto para estudar. Abra um deles e complete o que falta.</AppText> : null}
          {cards.length ? (
            <View style={styles.cards}>
              {cards.map((c) => {
                const ready = isPlayableFlashcard(c);
                const kind = flashcardKind(c);
                const kindLabel = kind ? flashcardKindMeta(kind).short : "Tipo desconhecido";
                const preview = kind === "cloze" ? clozeFrontText(c.statement ?? "", c.clozes ?? []) : c.statement || c.front;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.title || "Flashcard sem título"}. ${kindLabel}. ${ready ? "Pronto. Toque para editar" : "Incompleto. Toque para completar"}`}
                    onPress={() => openCard(c)}
                    android_ripple={{ color: palette.separator }}
                    style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
                  >
                    <View style={styles.cardHead}>
                      <AppText variant="label" numberOfLines={2} style={styles.cardTitle}>{c.title || "Flashcard sem título"}</AppText>
                      <AppText variant="caption" tone={ready ? "success" : "accent"}>{ready ? "✓ Pronto" : "Completar"}</AppText>
                    </View>
                    <AppText variant="caption" tone="secondary">{kindLabel}</AppText>
                    <AppText variant="bodySmall" tone="secondary" numberOfLines={3}>{preview}</AppText>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <EmptyState icon="create-outline" title="Este deck ainda não tem flashcards" description="Crie o primeiro para começar a estudar.">
              <Button label="Criar flashcard" icon="add" variant="primary" onPress={() => openCard(null)} />
            </EmptyState>
          )}
          <FlashcardCreateModal
            visible={editing}
            decks={snapshot!.decks}
            initialDeckId={deck.id}
            initialCard={card}
            onClose={() => setEditing(false)}
            onSave={save}
            onDelete={card ? removeCard : undefined}
            palette={palette}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: space.section, alignItems: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  rename: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  input: { minHeight: touchTarget + 4, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  cards: { gap: space.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  cardTitle: { flex: 1, minWidth: 0 },
});
