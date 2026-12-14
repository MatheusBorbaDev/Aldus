import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppText, Button, Chip, ChipRow, EmptyState, Screen, ScreenHeader, radius, space } from "@/src/ui";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { failureMessage } from "@/src/domain/errors/failure";
import { EXAM_COUNTS, EXAM_MAX, EXAM_MINUTES, clock, examCards, examCorrectOption, examExpired, examOptions, examResult } from "@/src/domain/study/mockExam";
import { flashcardSourceAnchor } from "@/src/domain/study/passageFlashcard";
import { Flashcard, FlashcardSnapshot, MockExam, flashcardExplanation, flashcardKind, flashcardStatement, flashcardTitle } from "@/src/domain/types/flashcards";
import { FlashcardVisual } from "@/src/presentation/components/flashcards/FlashcardVisual";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useSingleFlight } from "@/src/presentation/hooks/useSingleFlight";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { requestReaderJump } from "@/src/presentation/services/readerJump";

const letter = (index: number) => String.fromCharCode(65 + index);

/** Enunciado e alternativas; com `answer` corrigido, marca a certa e a escolhida. */
function Question({ card, chosen, corrected, disabled, onChoose }: { card: Flashcard; chosen?: number; corrected: boolean; disabled?: boolean; onChoose?: (option: number) => void }) {
  const { palette } = useAppTheme();
  const right = examCorrectOption(card);
  const title = flashcardKind(card) === "true-false" || card.title?.trim() ? flashcardTitle(card) : "";
  return (
    <View style={styles.question}>
      {title ? <AppText variant="label" tone="secondary">{title}</AppText> : null}
      <AppText variant={corrected ? "body" : "heading"}>{flashcardStatement(card)}</AppText>
      <FlashcardVisual imageUrl={card.imageUrl} drawing={card.drawing} />
      <View accessibilityRole={corrected ? undefined : "radiogroup"} style={styles.options}>
        {examOptions(card).map((option, index) => {
          const on = chosen === index, good = corrected && index === right, bad = corrected && on && !good;
          const note = good ? (on ? " (sua resposta, correta)" : " (correta)") : bad ? " (sua resposta)" : "";
          return (
            <Pressable key={index} disabled={corrected || disabled} accessibilityRole={corrected ? "text" : "radio"} accessibilityState={corrected ? undefined : { checked: on, disabled }}
              accessibilityLabel={`Alternativa ${letter(index)}: ${option}${note}`} onPress={() => onChoose?.(index)}
              style={[styles.option, { borderColor: good ? palette.success : bad ? palette.danger : on ? palette.accent : palette.border, backgroundColor: on && !corrected ? palette.accentSoft ?? palette.surfaceSecondary : palette.surface }]}>
              <AppText variant="label" tone={good ? "success" : bad ? "danger" : on ? "accent" : "secondary"}>{letter(index)}</AppText>
              <AppText variant="body" style={{ flex: 1, fontWeight: good || (on && !corrected) ? "700" : "400" }}>{option}{note}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Simulado (Estudo 2.0, fase 9, 14/12/2026): escolhe-se o deck, quantas questões e se há tempo; a correção só aparece no fim. Cada
 * resposta é gravada na hora, então fechar o app não perde a prova; o relógio continua correndo.
 */
export function MockExamScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const { user } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null);
  const [exam, setExam] = useState<MockExam | null>(null);
  const [setup, setSetup] = useState(false);
  const [deckId, setDeckId] = useState<string | null>(typeof params.deckId === "string" && params.deckId ? params.deckId : null);
  const [count, setCount] = useState<number>(10), [minutes, setMinutes] = useState<number>(0);
  const [index, setIndex] = useState(0);
  const [ending, setEnding] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const single = useSingleFlight();

  const load = useCallback(async () => {
    const current = ++run.current;
    try {
      const value = await repository.load();
      if (run.current !== current) return;
      setSnapshot(value); setExam(value.exam ?? null); setNow(Date.now()); setError(null);
    } catch (failure) { if (run.current === current) setError(failureMessage(failure, "Não foi possível abrir o simulado.")); }
  }, [repository]);
  useFocusEffect(useCallback(() => { void load(); return () => { run.current++; }; }, [load]));

  const act = (action: () => Promise<void>, fallback: string) => single(async () => {
    setMessage(null); setError(null);
    try { await action(); } catch (failure) { setError(failureMessage(failure, fallback)); }
  });
  const open = !!exam && exam.finishedAt === null;
  const finish = () => act(async () => { setExam(await repository.finishExam(exam!.id)); setEnding(false); }, "Não foi possível encerrar. Suas respostas estão gravadas; tente de novo.");

  // Relógio só com tempo marcado; no fim, encerra sozinho (a gravação usa o horário da prova, não o do toque).
  const deadline = open ? exam!.deadline : null;
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const expired = open && examExpired(exam!, now);
  const examId = exam?.id;
  useEffect(() => { if (expired) void finish(); }, [expired, examId]);

  const header = (subtitle?: string) => <ScreenHeader title="Simulado" subtitle={subtitle} back backLabel="Voltar" fallbackHref="/study" />;
  const notes = <>{error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}{message ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{message}</AppText> : null}</>;

  if (!snapshot) return <Screen header={header()}>{error ? <>{notes}<Button label="Tentar novamente" onPress={() => void load()} /></> : <View accessibilityLabel="Carregando simulado" style={styles.loading}><ActivityIndicator color={palette.accent} /></View>}</Screen>;

  if (open && !setup) {
    const card = exam!.cards[Math.min(index, exam!.cards.length - 1)], total = exam!.cards.length;
    const answered = Object.keys(exam!.answers).length, blank = total - answered;
    const choose = (option: number) => act(async () => { setExam(await repository.answerExam(exam!.id, card.id, option)); }, "Não foi possível gravar a resposta. Toque de novo.");
    return (
      <Screen header={header(exam!.title)}>
        {notes}
        <View style={styles.between}>
          <AppText variant="label" tone="secondary">Questão {index + 1} de {total}</AppText>
          {deadline !== null ? <AppText variant="label" accessibilityLabel={`Tempo restante: ${clock((deadline - now) / 1000)}`} tone={deadline - now < 60_000 ? "danger" : "secondary"}>{clock((deadline - now) / 1000)}</AppText> : null}
        </View>
        <Question key={card.id} card={card} chosen={exam!.answers[card.id]} corrected={false} onChoose={choose} />
        <View style={styles.actions}>
          <Button label="Anterior" icon="chevron-back" variant="ghost" disabled={index === 0} onPress={() => setIndex(index - 1)} />
          {index + 1 < total ? <Button label="Próxima" variant="primary" trailingIcon="chevron-forward" onPress={() => setIndex(index + 1)} /> : null}
        </View>
        {ending ? (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <AppText variant="body">{blank ? `${countLabel(blank, "questão está em branco", "questões estão em branco")}. Em branco conta como não acertada.` : "Todas as questões foram respondidas."}</AppText>
            <View style={styles.actions}>
              <Button label="Encerrar e corrigir" variant="primary" onPress={finish} />
              <Button label="Continuar a prova" variant="ghost" onPress={() => setEnding(false)} />
            </View>
          </View>
        ) : <Button label={`Encerrar (${answered} de ${total} respondidas)`} variant={index + 1 === total ? "primary" : "ghost"} onPress={() => setEnding(true)} />}
      </Screen>
    );
  }

  if (exam && !setup) {
    const result = examResult(exam);
    const existing = new Set(snapshot.cards.map(card => card.id)), back = result.missed.filter(id => existing.has(id));
    const bring = () => act(async () => { const moved = await repository.bringToToday(back); setMessage(`${countLabel(moved, "flashcard entrou", "flashcards entraram")} na fila de hoje.`); }, "Não foi possível mudar a fila de hoje.");
    return (
      <Screen header={header(exam.title)}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="overline" tone="secondary">Resultado</AppText>
          <AppText variant="title">{countLabel(result.correct, "acerto", "acertos")} em {result.total}</AppText>
          <AppText variant="bodySmall" tone="secondary">{[result.wrong ? countLabel(result.wrong, "erro", "erros") : null, result.blank ? `${result.blank} em branco` : null, `tempo: ${clock(result.seconds)}`].filter(Boolean).join(" · ")}</AppText>
          <AppText variant="bodySmall" tone="secondary">O simulado não muda as suas revisões. Se quiser, traga para hoje o que você não acertou.</AppText>
          {notes}
          <View style={styles.actions}>
            {back.length ? <Button label={`Revisar hoje (${back.length})`} accessibilityLabel={`Trazer ${countLabel(back.length, "flashcard não acertado", "flashcards não acertados")} para a fila de hoje`} variant="primary" onPress={bring} /> : null}
            <Button label="Novo simulado" variant={back.length ? "secondary" : "primary"} onPress={() => { setSetup(true); setMessage(null); setError(null); }} />
          </View>
        </View>
        {exam.cards.map((card, position) => {
          const chosen = exam.answers[card.id], source = flashcardSourceAnchor(card), right = chosen === examCorrectOption(card);
          const note = (card.explanation ?? "").trim() || (flashcardKind(card) === "true-false" ? flashcardExplanation(card) : "");
          return (
            <View key={card.id} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="label" tone={right ? "success" : "danger"}>Questão {position + 1}: {chosen === undefined ? "em branco" : right ? "acerto" : "erro"}</AppText>
              <Question card={card} chosen={chosen} corrected />
              {note ? <AppText variant="bodySmall" tone="secondary">{note}</AppText> : null}
              {source ? <Button label="Ver no livro" icon="book-outline" variant="ghost" onPress={() => { requestReaderJump(source.bookId, source.anchor); router.push({ pathname: "/reader/[bookId]", params: { bookId: source.bookId } }); }} /> : null}
            </View>
          );
        })}
      </Screen>
    );
  }

  const decks = snapshot.decks.map(deck => ({ deck, available: examCards(snapshot, deck.id).length })).filter(item => item.available);
  const chosenDeck = decks.some(item => item.deck.id === deckId) ? deckId : null;
  const available = examCards(snapshot, chosenDeck).length;
  const sizes = EXAM_COUNTS.filter(size => size < available);
  const size = sizes.includes(count as never) ? count : Math.min(available, EXAM_MAX);
  const start = () => act(async () => { const value = await repository.startExam({ deckId: chosenDeck, count: size, minutes }); setIndex(0); setEnding(false); setNow(Date.now()); setSetup(false); setExam(value); }, "Não foi possível montar o simulado.");
  return (
    <Screen header={header("Uma prova com os seus flashcards")}>
      {notes}
      {!available ? (
        <EmptyState icon="school-outline" title="Faltam questões com gabarito" description="O simulado usa flashcards de alternativas e de verdadeiro ou falso. Crie ou importe alguns e volte aqui.">
          <Button label="Voltar ao Estudo" variant="primary" onPress={() => (router.canGoBack() ? router.back() : router.replace("/study" as never))} />
        </EmptyState>
      ) : (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="bodySmall" tone="secondary">A correção só aparece no fim, e o resultado fica só para você. Ele não vale pontos nem muda as suas revisões.</AppText>
          <AppText variant="label">De onde vêm as questões</AppText>
          <ChipRow label="De onde vêm as questões">
            <Chip label="Todos os decks" selected={chosenDeck === null} onPress={() => setDeckId(null)} />
            {decks.map(({ deck, available: value }) => <Chip key={deck.id} label={`${deck.title} (${value})`} selected={chosenDeck === deck.id} onPress={() => setDeckId(deck.id)} />)}
          </ChipRow>
          <AppText variant="label">Quantas questões</AppText>
          <ChipRow label="Quantas questões">
            {[...sizes, Math.min(available, EXAM_MAX)].map(value => <Chip key={value} label={value === available ? `Todas (${value})` : String(value)} selected={size === value} onPress={() => setCount(value)} />)}
          </ChipRow>
          <AppText variant="label">Tempo</AppText>
          <ChipRow label="Tempo por questão">
            {EXAM_MINUTES.map(value => <Chip key={value} label={value ? `${value} min por questão` : "Sem tempo"} selected={minutes === value} onPress={() => setMinutes(value)} />)}
          </ChipRow>
          {minutes ? <AppText variant="bodySmall" tone="secondary">No total, {size * minutes} min. O relógio continua se você sair da tela, e a prova é encerrada quando ele acaba.</AppText> : null}
          <View style={styles.actions}>
            <Button label={`Começar com ${countLabel(size, "questão", "questões")}`} variant="primary" onPress={start} />
            {exam ? <Button label="Ver o último resultado" variant="ghost" onPress={() => setSetup(false)} /> : null}
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: space.section, alignItems: "center" },
  between: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  question: { gap: space.md },
  options: { gap: space.sm },
  option: { flexDirection: "row", alignItems: "flex-start", gap: space.md, borderWidth: 1, borderRadius: radius.md, padding: space.md, minHeight: 48 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
});
