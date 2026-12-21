import { useEffect, useMemo, useState } from "react";
import type React from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { typography } from "@/src/ui/tokens";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useLibrary } from "@/src/presentation/hooks/useLibrary";
import { appDependencies } from "@/src/presentation/services/dependencies";
import {
  createFlashcardDeckId,
  flashcardsForUser,
} from "@/src/data/local/FlashcardRepository";
import {
  useAuth,
  useFeatureAccess,
} from "@/src/presentation/contexts/AuthContext";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { generateLocalFlashcardCandidates } from "@/src/domain/study/flashcardGeneration";
import { estimateLabel, estimateMinutes, todayPlan } from "@/src/domain/study/todayQueue";
import { notebookShelf } from "@/src/domain/study/bookNotebook";
import { readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { reviewHistory } from "@/src/domain/study/reviewHistory";
import { DEFAULT_REVIEW_REMINDER, readReviewReminder, REVIEW_REMINDER_HOURS, ReviewReminder, reviewRemindersSupported, setReviewReminder } from "@/src/presentation/services/reviewReminder";
import {
  Flashcard,
  FlashcardDeck,
  FlashcardGenerationCandidate,
  FlashcardSnapshot,
  isPlayableFlashcard,
} from "@/src/domain/types/flashcards";
import { FlashcardCreateModal } from "@/src/presentation/components/flashcards/FlashcardCreateModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookCover } from '@/src/presentation/components/BookCover';
import { ScreenTips } from "@/src/presentation/components/TipsCard";
import { ActionMenu, AppText, Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader } from '@/src/ui';
import { DesktopSplit } from '@/src/presentation/components/desktop/DesktopColumns';
import { useFormFactor } from '@/src/presentation/layout/useFormFactor';
import { getBookCover } from '@/src/utils/coverHelper';
import { useSingleFlight } from '@/src/presentation/hooks/useSingleFlight';
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { failureMessage } from "@/src/domain/errors/failure";

export default function Study() {
  const { allowed } = useFeatureAccess("flashcards");
  return (
    <AuthGuard>{allowed ? <StudyContent /> : <StudyWithoutFlashcards />}</AuthGuard>
  );
}

/** 25/11/2026 (dono): leituras de vestibular aparecem para todas as contas, mesmo sem flashcards. */
function VestibularEntry() {
  return (
    <ListGroup>
      <ListRow title="Leituras de vestibular" description="Fuvest, Unicamp, UFRGS, UEL e UFPR: as obras de cada prova" icon="school-outline" onPress={() => router.push("/vestibular" as never)} />
    </ListGroup>
  );
}

function StudyWithoutFlashcards() {
  return (
    <Screen inTabs header={<ScreenHeader title="Estudo" subtitle="Leituras para provas e revisão do que você leu." large help="study" />}>
      <VestibularEntry />
      <AppText variant="bodySmall" tone="secondary">Flashcards não estão disponíveis para esta conta.</AppText>
    </Screen>
  );
}

function StudyContent() {
  const insets = useSafeAreaInsets();
  const { palette } = useAppTheme();
  const { user, canUse } = useAuth();
  const localFlashcards = useMemo(
    () => flashcardsForUser(user!.id),
    [user?.id],
  );
  const { books } = useLibrary();
  const [snapshot, setSnapshot] = useState<FlashcardSnapshot | null>(null);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [modal, setModal] = useState<"deck" | "generate" | null>(null);
  const [moreTools, setMoreTools] = useState(false);
  // PC (23/11/2026): revisão e ferramentas à esquerda, decks numa coluna à direita.
  const desktop = useFormFactor() === "desktop";
  const [showCreateCardModal, setShowCreateCardModal] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Leitura");
  const [maxCards, setMaxCards] = useState("8");
  const [candidates, setCandidates] = useState<FlashcardGenerationCandidate[]>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => setSnapshot(await localFlashcards.load());
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void localFlashcards
        .load()
        .then((value) => {
          if (active) setSnapshot(value);
        })
        .catch((failure) => {
          if (active) setError(failureMessage(failure, "Não foi possível carregar os flashcards."));
        });
      return () => {
        active = false;
      };
    }, [localFlashcards]),
  );

  useEffect(() => {
    if (!selectedBookId && books[0]) setSelectedBookId(books[0].id);
  }, [books, selectedBookId]);

  const cardCount = useMemo(
    () =>
      new Map(
        (snapshot?.decks ?? []).map((deck) => [
          deck.id,
          (snapshot?.cards ?? []).filter((card) => card.deckId === deck.id)
            .length,
        ]),
      ),
    [snapshot],
  );

  // "Hoje" (Estudo 2.0, fase 3): o que vence hoje em todos os decks, contado no snapshot local; sem snapshot, nada é exibido.
  // O tempo previsto só aparece com revisões cronometradas suficientes.
  const review = useMemo(() => {
    if (!snapshot) return null;
    const plan = todayPlan(snapshot, Date.now());
    const next = Math.min(plan.due.length, plan.allowance);
    const byDeck = new Map<string, number>();
    for (const card of plan.due) byDeck.set(card.deckId, (byDeck.get(card.deckId) ?? 0) + 1);
    return { total: plan.due.length, reviewed: plan.reviewed, limit: plan.limit, next, byDeck, estimate: estimateLabel(estimateMinutes(snapshot.reviews, next)) };
  }, [snapshot]);

  // "Seus livros" (Estudo 2.0, fase 3): cadernos dos livros com grifo, flashcard ou frase de capítulo. Os grifos vêm do
  // repositório de cada livro, como em "Todas as anotações"; troca de conta no meio da leitura descarta o resultado.
  const [bookHighlights, setBookHighlights] = useState<Map<string, Array<{ createdAt: number }>> | null>(null);
  const [allBooks, setAllBooks] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const account = libraryAccountScope.capture();
      void Promise.all(books.map(async (book) => [book.id, await appDependencies.highlightRepository.listByBookId(book.id)] as const))
        .then((entries) => { account.check(); if (active) setBookHighlights(new Map(entries)); })
        .catch(() => { if (active) setBookHighlights(new Map()); });
      return () => { active = false; };
    }, [books]),
  );
  const shelf = useMemo(
    () => (snapshot && bookHighlights ? notebookShelf(books.map((book) => ({ id: book.id, highlights: bookHighlights.get(book.id) ?? [] })), snapshot, Date.now()) : []),
    [books, bookHighlights, snapshot],
  );

  // Histórico medido nos eventos de revisão gravados; null sem nenhuma revisão (nada é exibido).
  const history = useMemo(() => snapshot ? reviewHistory(snapshot.reviews ?? [], snapshot.cards) : null, [snapshot]);

  // Lembrete diário (onda C2). Só no aparelho; na Web a opção não aparece.
  const [reminder, setReminder] = useState<ReviewReminder | null>(null);
  const [reminderMenu, setReminderMenu] = useState(false);
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!reviewRemindersSupported() || !user?.id) return;
    let active = true;
    setReminder(null);
    void readReviewReminder(user.id).then(value => { if (active) setReminder(value); }).catch(() => { if (active) setReminder(DEFAULT_REVIEW_REMINDER); });
    return () => { active = false; };
  }, [user?.id]);
  const changeReminder = async (enabled: boolean, hour: number) => {
    if (!user?.id) return;
    const result = await setReviewReminder(enabled, hour, reminder ?? DEFAULT_REVIEW_REMINDER, user.id);
    if (result.ok) { setReminder(result.reminder); setReminderMessage(result.reminder.enabled ? `Lembrete diário às ${result.reminder.hour}h.` : "Lembrete desligado."); }
    else setReminderMessage(result.reason === "denied" ? "As notificações estão bloqueadas para o Aldus. Libere nos ajustes do Android para receber o lembrete." : "Não foi possível agendar o lembrete. Tente novamente.");
  };

  const createDeck = async () => {
    if (!canUse("flashcards")) {
      setError("Flashcards não estão disponíveis para esta conta.");
      return;
    }
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const now = Date.now();
      await localFlashcards.createDeck({
        id: createFlashcardDeckId(),
        title: title.trim(),
        description: "Deck local do Aldus Reader",
        category: category.trim() || "Leitura",
        bookIds: [],
        isGenerated: false,
        createdAt: now,
        updatedAt: now,
      });
      setTitle("");
      setModal(null);
      await reload();
    } catch (failure) {
      setError(
        failureMessage(failure, "Não foi possível criar o deck."),
      );
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    if (!canUse("flashcards")) {
      setError("Flashcards não estão disponíveis para esta conta.");
      return;
    }
    const book = books.find((value) => value.id === selectedBookId);
    if (!book) {
      setError("Escolha um livro importado para gerar flashcards.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const opened = await appDependencies.openBook.execute(book.id);
      if (!opened || !opened.chapters.length) {
        throw new Error("Este livro ainda não tem capítulos extraídos.");
      }
      const generated = generateLocalFlashcardCandidates(opened.chapters, {
        bookId: book.id,
        maxCards: Math.max(1, Math.min(30, Number(maxCards) || 8)),
      });
      if (!generated.length) {
        throw new Error(
          "Não encontrei trechos suficientemente longos para uma prévia.",
        );
      }
      setCandidates(generated);
      setModal(null);
    } catch (failure) {
      setError(
        failureMessage(failure, "Não foi possível gerar a prévia."),
      );
    } finally {
      setBusy(false);
    }
  };

  const saveDrafts = useSingleFlight();
  const approveCandidates = () => saveDrafts(async () => {
    if (!canUse("flashcards")) {
      setError("Flashcards não estão disponíveis para esta conta.");
      return;
    }
    const book = books.find((value) => value.id === selectedBookId);
    if (!book || !candidates.length) return;
    setBusy(true);
    try {
      const now = Date.now();
      const deck: FlashcardDeck = {
        id: createFlashcardDeckId(),
        title: title.trim() || `Estudo: ${book.title}`,
        description: "Prévia local baseada no texto extraído do livro",
        category: category.trim() || "Leitura",
        bookIds: [book.id],
        isGenerated: true,
        createdAt: now,
        updatedAt: now,
      };
      await localFlashcards.createDeck(deck);
      await localFlashcards.createCards(
        candidates.map((candidate, index) => ({
          id: `card-${now}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          deckId: deck.id,
          title: candidate.source.chapterTitle || book.title,
          statement: candidate.front,
          explanation: candidate.back,
          front: candidate.front,
          back: candidate.back,
          difficulty: candidate.difficulty,
          tags: [book.title],
          status: "draft" as const,
          interval: 1,
          repetition: 0,
          easeFactor: 2.5,
          dueAt: now,
          source: candidate.source,
          createdAt: now,
          updatedAt: now,
        })),
      );
      setCandidates([]);
      setTitle("");
      await reload();
    } catch (failure) {
      setError(
        failureMessage(failure, "Não foi possível salvar os flashcards."),
      );
    } finally {
      setBusy(false);
    }
  });

  const handleSaveCard = async (newCard: Flashcard) => {
    await localFlashcards.createCards([newCard]);
    try {
      await reload();
    } catch {
      setError(
        "Flashcard salvo. Não foi possível atualizar a lista; reabra Estudo.",
      );
    }
  };

  return (
    <Screen inTabs width={desktop ? "content" : "narrow"} header={<ScreenHeader title="Estudo" subtitle="Revise o que você leu, no seu ritmo." large help="study" />}>
      <ScreenTips screen="study" />
      <DesktopSplit desktop={desktop} main={<>
      <VestibularEntry />
      {review && snapshot?.decks.length ? (
        <View accessibilityLabel="Hoje" style={[styles.review, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="overline" tone="secondary">Hoje</AppText>
          <AppText variant="title">{review.total === 0 ? "Tudo em dia" : `${review.total} ${review.total === 1 ? "flashcard vence" : "flashcards vencem"} hoje`}</AppText>
          <AppText variant="bodySmall" tone="secondary">
            {review.total === 0
              ? "Nenhum flashcard pronto vence hoje, em nenhum deck."
              : review.next
                ? `Uma fila só, com todos os decks: ${review.next} ${review.next === 1 ? "entra" : "entram"} no limite de ${review.limit} por dia${review.estimate ? ` (${review.estimate})` : ""}.`
                : `Você já fez ${review.reviewed} ${review.reviewed === 1 ? "revisão" : "revisões"} hoje e chegou ao limite de ${review.limit}. ${review.total === 1 ? "O que falta pode" : "Os outros podem"} ficar para amanhã.`}
          </AppText>
          {review.total ? <Button label={review.next ? "Revisar" : "Ver a fila de hoje"} icon={review.next ? "play" : undefined} variant={review.next ? "primary" : "secondary"} accessibilityLabel={review.next ? `Revisar ${review.next} ${review.next === 1 ? "flashcard" : "flashcards"} de hoje` : "Ver a fila de hoje"} onPress={() => router.push("/study/today" as never)} /> : null}
        </View>
      ) : null}
      {shelf.length ? (
        <ListGroup title="Seus livros">
          {(allBooks ? shelf : shelf.slice(0, 4)).map((item) => {
            const book = books.find((value) => value.id === item.bookId);
            const parts = [
              item.highlights ? `${item.highlights} ${item.highlights === 1 ? "grifo" : "grifos"}` : null,
              item.cards ? `${item.cards} ${item.cards === 1 ? "flashcard" : "flashcards"}` : null,
              item.dueToday ? `${item.dueToday} para hoje` : null,
            ].filter(Boolean);
            return (
              <ListRow key={item.bookId} title={book ? readableBookTitle(book) : "Livro"} description={parts.length ? parts.join(" · ") : "Frases dos capítulos"} icon="book-outline"
                accessibilityHint="Abre o caderno do livro, por capítulo" onPress={() => router.push(`/notebook/${item.bookId}` as never)} />
            );
          })}
          {shelf.length > 4 ? (
            <ListRow title={allBooks ? "Mostrar menos" : `Ver todos os ${shelf.length} cadernos`} icon={allBooks ? "chevron-up" : "chevron-down"} trailing={<View />} onPress={() => setAllBooks(!allBooks)} />
          ) : null}
        </ListGroup>
      ) : null}
      <View style={styles.actions}>
        {/* Um primário por tela: havendo revisão pendente, "Revisar" é o principal e criar deck vira ação comum. */}
        <Button label="Novo deck" icon="add" variant={review?.next ? "secondary" : "primary"} onPress={() => setModal("deck")} />
        <Button
          label="Criar flashcard"
          icon="create-outline"
          onPress={() => {
            if (!snapshot?.decks.length) {
              setError("Crie um deck antes de adicionar flashcards.");
              return;
            }
            setShowCreateCardModal(true);
          }}
        />
        <Button
          label="Mais ferramentas"
          variant="ghost"
          trailingIcon={moreTools ? "chevron-up" : "chevron-down"}
          accessibilityLabel="Mais ferramentas de estudo"
          expanded={moreTools}
          onPress={() => setMoreTools(!moreTools)}
        />
      </View>
      {moreTools ? (
        <ListGroup title="Ferramentas">
          <ListRow title="Vocabulário" description="As palavras que você consultou nos livros" icon="text-outline" onPress={() => router.push("/study/vocabulary" as never)} />
          <ListRow title="Personagens e conceitos" description="Fichas suas sobre quem aparece e o que importa nos livros" icon="id-card-outline" onPress={() => router.push("/study/entities" as never)} />
          <ListRow title="Simulado" description="Uma prova com os seus flashcards, com ou sem tempo" icon="school-outline" onPress={() => router.push("/study/exam" as never)} />
          <ListRow title="Gerar do livro" description="Rascunhos editáveis a partir de capítulos, sem IA" icon="document-text-outline" onPress={() => setModal("generate")} />
          <ListRow title="Importar flashcards" description="De uma planilha, do Anki ou do Quizlet" icon="cloud-upload-outline" onPress={() => router.push("/decks/import" as never)} />
          <ListRow title="Batalha" description="Desafie outra pessoa com seus decks" icon="people-outline" onPress={() => router.push("/battle" as never)} />
        </ListGroup>
      ) : null}

      {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}

      {history ? (
        <View accessibilityLabel="Seu histórico de revisão" style={[styles.review, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="overline" tone="secondary">Últimas 4 semanas</AppText>
          <View style={styles.weeks}>
            {history.weeks.map((week, index) => {
              const max = Math.max(1, ...history.weeks.map(w => w.reviewed));
              const label = index === history.weeks.length - 1 ? "Esta semana" : `Há ${history.weeks.length - 1 - index} sem.`;
              return (
                <View key={week.start} accessibilityLabel={`${label}: ${week.reviewed} revisões${week.reviewed ? `, ${Math.round((week.correct / week.reviewed) * 100)}% de acertos` : ""}`} style={styles.week}>
                  <AppText variant="caption" tone="secondary">{week.reviewed ? `${Math.round((week.correct / week.reviewed) * 100)}%` : "—"}</AppText>
                  <View style={[styles.weekTrack, { backgroundColor: palette.surfaceSecondary }]}>
                    <View style={{ height: `${Math.round((week.reviewed / max) * 100)}%`, backgroundColor: palette.accent, borderRadius: 4 }} />
                  </View>
                  <AppText variant="label">{week.reviewed}</AppText>
                  <AppText variant="caption" tone="secondary" align="center">{label}</AppText>
                </View>
              );
            })}
          </View>
          <AppText variant="caption" tone="secondary">Número de revisões por semana e porcentagem de acertos.</AppText>
          {history.missed.length ? (
            <View style={{ gap: 6, marginTop: 6, alignSelf: "stretch" }}>
              <AppText variant="label">Os que você mais erra</AppText>
              {history.missed.map(({ card, wrong, total }) => (
                <ListRow key={card.id} title={card.title || "Flashcard sem título"} description={`${countLabel(wrong, "erro", "erros")} em ${countLabel(total, "revisão", "revisões")}`} icon="alert-circle-outline" onPress={() => router.push(`/decks/${card.deckId}` as never)} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {reminder ? (
        <View style={styles.reminderRow}>
          <Button label={reminder.enabled ? `Lembrete diário · ${reminder.hour}h` : "Lembrete diário · desligado"} icon={reminder.enabled ? "notifications-outline" : "notifications-off-outline"} variant="ghost"
            accessibilityLabel={reminder.enabled ? `Lembrete diário de revisão às ${reminder.hour} horas. Alterar` : "Lembrete diário de revisão desligado. Ativar"} onPress={() => setReminderMenu(true)} />
          {reminderMessage ? <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite">{reminderMessage}</AppText> : null}
        </View>
      ) : null}
      <ActionMenu visible={reminderMenu} title="Lembrete diário de revisão" onClose={() => setReminderMenu(false)} items={[
        ...REVIEW_REMINDER_HOURS.map(hour => ({ key: `h${hour}`, label: `Todos os dias às ${hour}h`, icon: (reminder?.enabled && reminder.hour === hour ? "checkmark-circle" : "time-outline") as "time-outline", onPress: () => void changeReminder(true, hour) })),
        ...(reminder?.enabled ? [{ key: "off", label: "Desligar lembrete", icon: "notifications-off-outline" as const, onPress: () => void changeReminder(false, reminder.hour) }] : []),
      ]} />

      {/* Prévia de candidatos gerados */}
      {candidates.length ? (
        <View style={[styles.preview, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <AppText variant="heading">Prévia para aprovação ({candidates.length})</AppText>
          <AppText variant="bodySmall" tone="secondary">
            Rascunhos locais. Revise cada flashcard e selecione o gabarito antes de estudar ou usar na batalha.
          </AppText>
          <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
            {candidates.map((candidate, index) => (
              <View key={index} style={[styles.candidate, { borderColor: palette.separator }]}>
                <AppText variant="label">{candidate.front}</AppText>
                <AppText variant="bodySmall" tone="secondary">{candidate.back}</AppText>
                <AppText variant="caption" tone="accent">{candidate.source.chapterTitle}</AppText>
              </View>
            ))}
          </ScrollView>
          <View style={styles.actions}>
            <Button label="Descartar" icon="close-outline" variant="ghost" onPress={() => setCandidates([])} />
            <Button label="Salvar rascunhos" icon="checkmark-circle-outline" variant="primary" disabled={busy} onPress={() => void approveCandidates()} />
          </View>
        </View>
      ) : null}

      </>} aside={<>
      {/* Lista de Decks */}
      {!snapshot ? (
        <ActivityIndicator color={palette.accent} />
      ) : snapshot.decks.length ? (
        <ListGroup title="Seus decks">
          {snapshot.decks.map((deck) => {
            const origin = deck.bookIds.length ? books.find((book) => book.id === deck.bookIds[0])?.title ?? "livro indisponível" : null;
            return (
              <ListRow
                key={deck.id}
                title={deck.title}
                description={`${countLabel(cardCount.get(deck.id) ?? 0, "flashcard", "flashcards")}${review?.byDeck.get(deck.id) ? ` · ${review.byDeck.get(deck.id)} para hoje` : ""} · ${deck.category}${origin ? ` · ${origin}` : ""}`}
                icon={deck.isGenerated ? "document-text-outline" : "albums-outline"}
                onPress={() => router.push(`/decks/${deck.id}` as never)}
              />
            );
          })}
        </ListGroup>
      ) : (
        <EmptyState icon="albums-outline" title="Nenhum deck local ainda" description="Crie um deck ou gere uma prévia a partir de um livro importado." />
      )}
      </>} />

      {/* Modal de Criação / Geração de Deck */}
      <Modal
        visible={modal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modal,
              {
                backgroundColor: palette.panel,
                borderColor: palette.separator,
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              {modal === "generate" ? "Gerar flashcards do livro" : "Novo deck"}
            </Text>
            {modal === "generate" ? (
              <>
                <Text style={{ color: palette.secondaryText, marginBottom: 6 }}>
                  Livro
                </Text>
                <ScrollView
                  horizontal
                  contentContainerStyle={{ gap: 8 }}
                  style={{ marginBottom: 12 }}
                >
                  {books.map((book) => (
                    <Pressable
                      key={book.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Selecionar ${book.title}`}
                      accessibilityState={{ selected: selectedBookId === book.id }}
                      onPress={() => setSelectedBookId(book.id)}
                      style={[
                        styles.chip,
                        {
                          borderColor:
                            selectedBookId === book.id
                              ? palette.accent
                              : palette.separator,
                        },
                      ]}
                    >
                      <View style={{ width: 36, height: 54, overflow: 'hidden', borderRadius: 3 }}><BookCover identity={book.id} title={book.title} author={book.author} format={book.mimeType === 'application/pdf' ? 'pdf' : 'epub'} source={getBookCover({ id: book.id, title: book.title, author: book.author, format: book.mimeType === 'application/pdf' ? 'pdf' : 'epub', coverUri: book.coverImagePath ?? undefined, fileUri: book.filePath, progress: book.progress })} compact /></View>
                      <Text
                        numberOfLines={1}
                        style={{ color: palette.text, maxWidth: 170 }}
                      >
                        {book.title}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={{ color: palette.secondaryText }}>
                  Quantidade máxima
                </Text>
                <TextInput
                  accessibilityLabel="Quantidade máxima"
                  value={maxCards}
                  onChangeText={setMaxCards}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    { color: palette.text, borderColor: palette.separator },
                  ]}
                />
              </>
            ) : null}
            <TextInput
              accessibilityLabel="Nome do deck"
              value={title}
              onChangeText={setTitle}
              placeholder={
                modal === "generate" ? "Nome opcional do deck" : "Nome do deck"
              }
              placeholderTextColor={palette.secondaryText}
              style={[
                styles.input,
                { color: palette.text, borderColor: palette.separator },
              ]}
            />
            <TextInput
              accessibilityLabel="Categoria do deck"
              value={category}
              onChangeText={setCategory}
              placeholder="Categoria"
              placeholderTextColor={palette.secondaryText}
              style={[
                styles.input,
                { color: palette.text, borderColor: palette.separator },
              ]}
            />
            <View style={styles.actions}>
              <Action
                label="Cancelar"
                icon="close-outline"
                onPress={() => setModal(null)}
                palette={palette}
              />
              <Action
                label={
                  busy
                    ? "Aguarde"
                    : modal === "generate"
                      ? "Gerar prévia"
                      : "Criar"
                }
                icon="checkmark-outline"
                onPress={() =>
                  void (modal === "generate" ? generate() : createDeck())
                }
                palette={palette}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Criação Completa de Flashcards */}
      {snapshot?.decks.length ? (
        <FlashcardCreateModal
          visible={showCreateCardModal}
          decks={snapshot.decks}
          onClose={() => setShowCreateCardModal(false)}
          onSave={handleSaveCard}
          palette={palette}
        />
      ) : null}
    </Screen>
  );
}

function Action({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  palette?: ReturnType<typeof useAppTheme>["palette"];
}) {
  return <Button label={label} icon={icon} onPress={onPress} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16, paddingTop: 18 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: { ...typography.title, fontWeight: "700" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  action: {
    flex: 1,
    flexBasis: 145,
    minHeight: 48,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  list: { gap: 10, paddingBottom: 30 },
  deck: {
    minHeight: 78,
    borderBottomWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  deckIcon: {
    width: 42,
    height: 42,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  deckTitle: { ...typography.body, fontWeight: "700", marginBottom: 3 },
  empty: { alignItems: "center", padding: 32, gap: 8 },
  sectionTitle: { ...typography.subheading, fontWeight: "700", marginBottom: 5 },
  preview: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 10 },
  review: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 6, alignItems: "flex-start" },
  weeks: { flexDirection: "row", alignSelf: "stretch", gap: 12, marginTop: 6 },
  reminderRow: { gap: 2, alignItems: "flex-start" },
  week: { flex: 1, alignItems: "center", gap: 4 },
  weekTrack: { width: 22, height: 64, borderRadius: 4, justifyContent: "flex-end", overflow: "hidden" },
  candidate: { borderBottomWidth: 1, paddingVertical: 9, gap: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,.55)",
    justifyContent: "center",
    padding: 18,
  },
  modal: { borderWidth: 1, borderRadius: 12, padding: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 11,
    marginTop: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
});
