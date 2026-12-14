import { useEffect, useMemo, useState } from "react";
import { FlatList, StyleSheet, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { AppText, Button, Chip, Screen, ScreenHeader, radius, space, touchTarget, typography } from "@/src/ui";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { createFlashcardDeckId, createFlashcardId, flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { pickDeckFile } from "@/src/presentation/services/deckTransfer";
import { deckCardIdentities, deckNameFromFile, importedFlashcard, parseDeckFile } from "@/src/domain/study/deckCsv";
import { clozeFrontText } from "@/src/domain/study/flashcardCloze";
import { FlashcardSnapshot, flashcardKindMeta } from "@/src/domain/types/flashcards";
import { useSingleFlight } from "@/src/presentation/hooks/useSingleFlight";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { failureMessage } from "@/src/domain/errors/failure";

const NEW_DECK = "";
const MAX_REJECTED = 5;

/** Importar um deck (Estudo 2.0, fase 4): escolher o arquivo, ver o que foi lido e só então gravar, num deck novo ou num que já existe. */
export function DeckImportScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const { user, canUse } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [target, setTarget] = useState(typeof params.deckId === "string" ? params.deckId : NEW_DECK);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const single = useSingleFlight();

  useEffect(() => {
    let active = true;
    void repository.load().then(value => { if (active) setSnapshot(value); }, failure => { if (active) setError(failureMessage(failure, "Não foi possível carregar os decks.")); });
    return () => { active = false; };
  }, [repository]);
  const deck = snapshot?.decks.find(item => item.id === target) ?? null;
  // Trocar o destino relê o arquivo: o que já está no deck escolhido não entra de novo.
  const parsed = useMemo(() => {
    if (!file) return null;
    return parseDeckFile(file.text, deck ? deckCardIdentities(snapshot!.cards.filter(card => card.deckId === deck.id)) : undefined);
  }, [file, deck, snapshot]);

  const pick = () => single(async () => {
    setError(null); setBusy(true);
    try {
      const chosen = await pickDeckFile();
      if (!chosen) return;
      parseDeckFile(chosen.text); // o motivo aparece aqui, antes de trocar a tela
      setTitle(deckNameFromFile(chosen.name)); setFile(chosen);
    } catch (failure) { setError(failureMessage(failure, "Não foi possível ler o arquivo.")); }
    finally { setBusy(false); }
  });

  const save = () => single(async () => {
    if (!parsed?.cards.length || !snapshot) return;
    if (!canUse("flashcards")) { setError("Flashcards não estão disponíveis para esta conta."); return; }
    if (!deck && !title.trim()) { setError("Dê um nome ao deck novo."); return; }
    setBusy(true); setError(null);
    try {
      const now = Date.now(), deckId = deck?.id ?? createFlashcardDeckId();
      const cards = parsed.cards.map(card => importedFlashcard(card, createFlashcardId(), deckId, now));
      await repository.importCards(deck ? deck.id : { id: deckId, title: title.trim(), description: "Deck importado de um arquivo", category: "Leitura", bookIds: [], isGenerated: false, createdAt: now, updatedAt: now }, cards);
      router.replace(`/decks/${deckId}` as never);
    } catch (failure) { setError(failureMessage(failure, "Não foi possível importar. Nada foi gravado.")); setBusy(false); }
  });

  const incomplete = parsed?.cards.filter(card => card.missing).length ?? 0;
  const failed = error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null;
  return (
    <Screen scroll={!parsed} header={<ScreenHeader title="Importar flashcards" subtitle="Planilha, Anki ou Quizlet, com revisão antes de entrar." back backLabel="Voltar" fallbackHref="/study" />}>
      {!parsed ? <View style={styles.intro}>
        <AppText variant="body">Escolha um arquivo de texto com uma linha por flashcard: a frente na primeira coluna e o verso na segunda.</AppText>
        <View style={styles.how}>
          <AppText variant="bodySmall" tone="secondary">Anki: Arquivo → Exportar → Notas em texto simples (.txt).</AppText>
          <AppText variant="bodySmall" tone="secondary">Quizlet: nas opções do conjunto, Exportar; copie o texto e salve num arquivo .txt.</AppText>
          <AppText variant="bodySmall" tone="secondary">Planilha: salve como CSV UTF-8. Um deck exportado pelo Aldus volta com tipos, gabaritos e lacunas.</AppText>
        </View>
        <AppText variant="bodySmall" tone="secondary">O arquivo é lido neste aparelho e não é enviado a ninguém. Imagens, sons e datas de revisão não vêm: cada flashcard começa do zero.</AppText>
        <Button label={busy ? "Lendo o arquivo…" : "Escolher arquivo"} variant="primary" icon="document-text-outline" onPress={() => void pick()} disabled={busy || !snapshot} loading={busy} />
        {failed}
      </View> : <FlatList
        data={parsed.cards}
        keyExtractor={(_, index) => String(index)}
        initialNumToRender={12}
        ListHeaderComponent={<View style={styles.head}>
          <AppText variant="heading" accessibilityLiveRegion="polite">{countLabel(parsed.cards.length, "flashcard novo", "flashcards novos")}</AppText>
          {incomplete ? <AppText variant="bodySmall" tone="secondary">{incomplete === 1 ? "1 está incompleto: entra para você completar depois." : `${incomplete} estão incompletos: entram para você completar depois.`}</AppText> : null}
          {parsed.repeated ? <AppText variant="bodySmall" tone="secondary">{parsed.repeated === 1 ? "1 linha repetida não entra de novo." : `${parsed.repeated} linhas repetidas não entram de novo.`}</AppText> : null}
          {parsed.rejected.length ? <View>
            <AppText variant="bodySmall" tone="danger">{parsed.rejected.length === 1 ? "1 linha não pode ser usada:" : `${parsed.rejected.length} linhas não podem ser usadas:`}</AppText>
            {parsed.rejected.slice(0, MAX_REJECTED).map(item => <AppText key={item.line} variant="caption" tone="secondary">Linha {item.line}: {item.reason}</AppText>)}
            {parsed.rejected.length > MAX_REJECTED ? <AppText variant="caption" tone="secondary">e mais {parsed.rejected.length - MAX_REJECTED}.</AppText> : null}
          </View> : null}
          <AppText variant="label">Onde guardar</AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            <Chip label="Deck novo" selected={!deck} disabled={busy} onPress={() => setTarget(NEW_DECK)} />
            {snapshot!.decks.map(item => <Chip key={item.id} label={item.title} selected={deck?.id === item.id} disabled={busy} onPress={() => setTarget(item.id)} />)}
          </View>
          {!deck ? <TextInput accessibilityLabel="Nome do deck novo" value={title} onChangeText={setTitle} placeholder="Nome do deck novo" placeholderTextColor={palette.secondaryText} editable={!busy} maxLength={120}
            style={[styles.input, typography.body, { color: palette.text, backgroundColor: palette.input, borderColor: palette.border }]} /> : null}
          {failed}
          <View style={styles.chips}>
            <Button label={busy ? "Importando…" : `Importar ${countLabel(parsed.cards.length, "flashcard", "flashcards")}`} variant="primary" disabled={busy || !parsed.cards.length} loading={busy} onPress={() => void save()} />
            <Button label="Escolher outro arquivo" variant="ghost" disabled={busy} onPress={() => { setError(null); setFile(null); }} />
          </View>
        </View>}
        renderItem={({ item }) => <View style={[styles.row, { borderBottomColor: palette.separator }]}>
          <AppText variant="label" numberOfLines={3}>{item.kind === "cloze" ? clozeFrontText(item.statement, item.clozes ?? []) : item.statement}</AppText>
          {item.kind !== "cloze" && item.explanation ? <AppText variant="bodySmall" tone="secondary" numberOfLines={3}>{item.explanation}</AppText> : null}
          <AppText variant="caption" tone={item.missing ? "accent" : "secondary"}>{flashcardKindMeta(item.kind).short}{item.missing ? ` · Falta completar: ${item.missing}` : ""}</AppText>
        </View>}
      />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space.md },
  how: { gap: space.xs },
  head: { gap: space.sm, paddingBottom: space.md },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  input: { minHeight: touchTarget + 4, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { gap: 2, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
