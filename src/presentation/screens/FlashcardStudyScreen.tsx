import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import {
  FLASHCARD_SELF_GRADES,
  FlashcardAnswerResult,
  FlashcardScheduler,
  FlashcardSnapshot,
  FlashcardStudySession,
  flashcardKind,
  flashcardTitle,
  isPlayableFlashcard,
  isSelfGradedKind,
} from "@/src/domain/types/flashcards";
import { FLASHCARD_SCORING_DESCRIPTION } from "@/src/domain/study/flashcardScoring";
import { flashcardSourceAnchor } from "@/src/domain/study/passageFlashcard";
import { requestReaderJump } from "@/src/presentation/services/readerJump";
import { DAILY_LIMIT_OPTIONS, MAX_SESSION_CARDS, TODAY_SESSION_DECK, bookSessionDeck, dueToday, estimateLabel, estimateMinutes, isCurrentSession, reviewReason, todayPlan } from "@/src/domain/study/todayQueue";
import { FlashcardSessionView } from "@/src/presentation/components/flashcards/FlashcardSessionView";
import { SchedulerChoice } from "@/src/presentation/components/flashcards/SchedulerChoice";
import { AppText, Button, Chip, ChipRow, radius, Screen, ScreenHeader, space } from "@/src/ui";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { useLocalDayNow } from "@/src/presentation/hooks/useLocalDayNow";
import { failureMessage } from "@/src/domain/errors/failure";

/**
 * Estudo de um deck, ou (`today`) a fila "Hoje" entre decks — com `bookId` na rota, só os flashcards daquele livro (Estudo 2.0,
 * fase 3). A sessão é gravada e retomada; cada resposta leva o tempo medido na tela, que alimenta a estimativa de tempo.
 */
export function FlashcardStudyScreen({ today = false }: { today?: boolean }) {
  const params = useLocalSearchParams<{ deckId?: string; bookId?: string }>();
  const bookId = today && typeof params.bookId === "string" && params.bookId ? params.bookId : undefined;
  const deckId = today ? (bookId ? bookSessionDeck(bookId) : TODAY_SESSION_DECK) : String(params.deckId ?? "");
  const { user, canUse } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null),
    [session, setSession] = useState<FlashcardStudySession | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const locked = useRef(false);
  // Tempo na tela do flashcard atual: de quando aparece até a resposta (inclui ler e pensar).
  const shownAt = useRef(Date.now());
  // Hoje: na virada do dia, a fila, o limite e a sessão passam para o dia novo (B39).
  const now = useLocalDayNow();
  useEffect(() => {
    let active = true;
    void repository
      .load()
      .then((s) => {
        if (active) setSnapshot(s);
      })
      .catch((e) => {
        if (active) setError(failureMessage(e, "Não foi possível carregar os flashcards."));
      });
    return () => {
      active = false;
    };
  }, [repository, deckId]);
  const operate = async (job: () => Promise<FlashcardStudySession>) => {
    if (locked.current) return;
    if (!canUse("flashcards")) {
      setError("Flashcards indisponíveis para esta conta.");
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      setSession(await job());
    } catch (e) {
      setError(
        failureMessage(e, "Não foi possível salvar. Sua resposta não foi perdida; tente novamente."),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const deck = snapshot?.decks.find((d) => d.id === deckId),
    stored = snapshot?.sessions?.find((s) => s.deckId === deckId),
    // Hoje: só a sessão montada hoje vale; a de ontem é refeita (as respostas dela já são revisões).
    saved = today ? (isCurrentSession(stored, now) ? stored : undefined) : stored;
  const card = session?.cards[session.index];
  useEffect(() => { shownAt.current = Date.now(); }, [session?.id, card?.id]);
  const answer = session?.answers.find((a) => a.cardId === card?.id) ?? null;
  const playable = snapshot?.cards.filter((c) => c.deckId === deckId && isPlayableFlashcard(c)).length ?? 0;
  const plan = useMemo(() => (today && snapshot ? todayPlan(snapshot, now) : null), [today, snapshot, now]);
  const due = useMemo(() => (today && snapshot ? (bookId ? dueToday(snapshot, now, bookId) : plan!.due) : []), [today, snapshot, bookId, plan, now]);
  // Quantos entram na próxima sessão: o que cabe no limite; num livro, todos (é um pedido explícito).
  const next = bookId ? Math.min(due.length, MAX_SESSION_CARDS) : plan ? Math.min(due.length, plan.allowance) : 0;
  const estimate = snapshot ? estimateLabel(estimateMinutes(snapshot.reviews, next || Math.min(due.length, MAX_SESSION_CARDS))) : null;
  const start = (fresh = false) => void operate(() => (today ? repository.todaySession({ restart: fresh || undefined, bookId }) : repository.studySession(deckId, fresh || undefined)));
  // Nova sessão de hoje: dentro do limite enquanto houver espaço; depois dele, só porque você pediu ("Revisar mais").
  const more = () => void operate(() => repository.todaySession(next > 0 || bookId ? { restart: true, bookId } : { more: true }));
  // Ao concluir, relê o que vence e quantas revisões já foram feitas hoje.
  useEffect(() => {
    if (!today || !session?.completed) return;
    let active = true;
    void repository.load().then((value) => { if (active) setSnapshot(value); }, () => undefined);
    return () => { active = false; };
  }, [today, session?.id, session?.completed, repository]);
  const change = (job: () => Promise<void>, fallback: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    void job().then(() => repository.load()).then(setSnapshot, (e) => setError(failureMessage(e, fallback))).finally(() => { locked.current = false; setBusy(false); });
  };
  const chooseLimit = (limit: number) => change(() => repository.setDailyLimit(limit), "Não foi possível salvar o limite.");
  const chooseScheduler = (value: FlashcardScheduler) => change(() => repository.setScheduler(value), "Não foi possível trocar o agendamento. As datas ficaram como estavam.");
  const deckTitle = (id: string) => snapshot?.decks.find((d) => d.id === id)?.title ?? null;
  const context = today && card && snapshot ? [deckTitle(card.deckId), reviewReason(card.id, snapshot.reviews, now)].filter(Boolean).join(" · ") : undefined;
  const correct = session?.answers.filter((a) => a.isCorrect).length ?? 0;
  // Pontos só existem com V/F e alternativas; uma sessão só de pergunta e lacuna não mostra placar.
  const scored = !!session?.cards.some((c) => !isSelfGradedKind(flashcardKind(c)));
  const answerLine = (a: FlashcardAnswerResult) => {
    if (a.kind === "question" || a.kind === "cloze")
      return FLASHCARD_SELF_GRADES.find((g) => g.rating === a.rating)?.label ?? "Respondido";
    const result = `${a.isCorrect ? "Acerto" : "Erro"} · ${a.points > 0 ? "+" : ""}${countLabel(a.points, "ponto", "pontos")}`;
    return a.kind === "multiple-choice" ? `${a.confidence === "HIGH" ? "Com certeza" : "Talvez"} · ${result}` : `${a.symbol} · ${result}`;
  };
  // Durante as perguntas a tela não rola: o cartão ocupa a altura e os botões de resposta ficam sempre ao alcance.
  const answering = !!session && !session.completed && !!card;
  // "Ver no livro": a sessão fica gravada; voltar do leitor retoma no mesmo flashcard.
  const source = card ? flashcardSourceAnchor(card) : null;
  const openSource = source ? () => { requestReaderJump(source.bookId, source.anchor); router.push({ pathname: "/reader/[bookId]", params: { bookId: source.bookId } }); } : undefined;
  return (
    <Screen scroll={!answering} header={<ScreenHeader title={today ? (bookId ? "Revisar este livro" : "Hoje") : deck?.title ?? "Estudo"} back backLabel="Voltar" fallbackHref="/study" />}>
      {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
      {!snapshot && !error ? (
        <View accessibilityLabel="Carregando estudo" style={styles.loading}><ActivityIndicator color={palette.accent} /></View>
      ) : today && snapshot && (!session || session.completed) ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="overline" tone="secondary">{bookId ? "Deste livro" : "Para hoje"}</AppText>
          <AppText variant="title">{due.length ? `${due.length} ${due.length === 1 ? "flashcard vence" : "flashcards vencem"} hoje` : "Tudo em dia"}</AppText>
          {session?.completed ? (
            <AppText variant="bodySmall" tone="secondary">
              Sessão concluída: {countLabel(session.answers.length, "resposta", "respostas")}
              {scored ? ` · ${countLabel(session.score, "ponto", "pontos")}` : ""}.
            </AppText>
          ) : null}
          {plan && !bookId && plan.reviewed ? (
            <AppText variant="bodySmall" tone="secondary">Você já fez {plan.reviewed} {plan.reviewed === 1 ? "revisão" : "revisões"} hoje.</AppText>
          ) : null}
          {due.length && estimate ? <AppText variant="bodySmall" tone="secondary">Tempo previsto: {estimate}, pelo seu ritmo medido.</AppText> : null}
          {due.length && !next && !bookId ? (
            <AppText variant="bodySmall" tone="secondary">
              Você chegou ao limite de hoje. {due.length === 1 ? "O que falta pode" : `Os ${due.length} que faltam podem`} ficar para amanhã, ou você revisa mais agora.
            </AppText>
          ) : null}
          {!due.length ? <AppText variant="bodySmall" tone="secondary">Nenhum flashcard pronto vence hoje. Novos flashcards entram na fila no dia em que forem criados.</AppText> : null}
          <View style={styles.actions}>
            {saved && !saved.completed ? (
              <Button label={`Continuar (${saved.index + 1} de ${saved.cards.length})`} variant="primary" disabled={busy} onPress={() => start()} />
            ) : due.length ? (
              <Button label={next ? `Revisar ${next}` : `Revisar mais ${Math.min(due.length, MAX_SESSION_CARDS)}`} variant={next ? "primary" : "secondary"} disabled={busy}
                accessibilityLabel={next ? `Revisar ${next} ${next === 1 ? "flashcard" : "flashcards"}` : `Revisar mais ${Math.min(due.length, MAX_SESSION_CARDS)} além do limite`}
                onPress={more} />
            ) : null}
            <Button label="Voltar ao Estudo" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace("/study" as never))} />
          </View>
          {plan && !bookId ? (
            <AppText variant="label" style={{ marginTop: space.sm }}>Limite por dia</AppText>
          ) : null}
          {plan && !bookId ? (
            <ChipRow label="Limite por dia">
              {DAILY_LIMIT_OPTIONS.map((limit) => (
                <Chip key={limit} label={String(limit)} selected={plan.limit === limit} disabled={busy} accessibilityHint="Quantos flashcards entram na fila de hoje" onPress={() => chooseLimit(limit)} />
              ))}
            </ChipRow>
          ) : null}
          {plan && !bookId ? <SchedulerChoice snapshot={snapshot} now={now} busy={busy} onChoose={chooseScheduler} /> : null}
        </View>
      ) : !session ? (
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="heading">Estudar flashcards</AppText>
          <AppText variant="bodySmall" tone="secondary">{FLASHCARD_SCORING_DESCRIPTION}</AppText>
          <AppText variant="bodySmall" tone="secondary">Pergunta e lacuna não valem pontos: depois de ver a resposta, você diz como foi lembrar.</AppText>
          <AppText variant="bodySmall" tone="secondary">
            {countLabel(playable, "flashcard completo", "flashcards completos")}. A explicação aparece após responder. Você decide quando avançar.
          </AppText>
          {deck ? (
            <View style={styles.actions}>
              <Button label={saved ? (saved.completed ? "Ver último resumo" : "Retomar sessão") : "Iniciar estudo"} variant="primary" disabled={busy} onPress={() => start()} />
              {saved ? <Button label="Iniciar nova sessão" disabled={busy} onPress={() => start(true)} /> : null}
            </View>
          ) : (
            <AppText variant="body">Deck não encontrado.</AppText>
          )}
        </View>
      ) : session.completed ? (
        <>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <AppText variant="overline" tone="secondary">Sessão concluída</AppText>
            {scored ? <AppText variant="display">{countLabel(session.score, "ponto", "pontos")}</AppText> : null}
            <AppText variant="bodySmall" tone="secondary">
              {countLabel(session.answers.length, "resposta", "respostas")} · {countLabel(correct, "acerto", "acertos")} · {countLabel(session.answers.length - correct, "erro", "erros")}
            </AppText>
            <View style={styles.actions}>
              <Button label="Estudar novamente" variant="primary" disabled={busy} onPress={() => start(true)} />
              <Button label="Voltar ao deck" variant="ghost" onPress={() => router.back()} />
            </View>
          </View>
          {session.answers.map((a) => {
            const answered = session.cards.find((c) => c.id === a.cardId);
            return (
              <View key={a.cardId} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="label">{answered ? flashcardTitle(answered) : ""}</AppText>
                <AppText variant="bodySmall" tone={a.isCorrect ? "success" : "danger"}>
                  {answerLine(a)}
                </AppText>
                <AppText variant="bodySmall" tone="secondary">{answered?.explanation}</AppText>
              </View>
            );
          })}
        </>
      ) : card ? (
        <FlashcardSessionView
          card={card}
          answer={answer}
          index={session.index + 1}
          total={session.cards.length}
          score={session.score}
          showScore={scored}
          context={context}
          onOpenSource={openSource}
          busy={busy}
          palette={palette}
          onAnswer={(response) =>
            void operate(() =>
              repository.answerStudy(session.id, card.id, response, Date.now() - shownAt.current),
            )
          }
          onNext={() =>
            void operate(() => repository.advanceStudy(session.id, card.id))
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: space.section, alignItems: "center" },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
});
