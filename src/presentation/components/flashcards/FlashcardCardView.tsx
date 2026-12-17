import React from "react";
import { Pressable, StyleSheet, Text, View, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  FLASHCARD_SELF_GRADES,
  Flashcard,
  FlashcardAnswerResult,
  flashcardExplanation,
  flashcardKind,
  flashcardKindMeta,
  flashcardStatement,
  flashcardTitle,
  isSelfGradedKind,
} from "@/src/domain/types/flashcards";
import { CLOZE_BLANK, clozeFrontText, clozeSegments } from "@/src/domain/study/flashcardCloze";
import { getFlashcardFeedbackColor } from "@/src/domain/study/flashcardScoring";
import { AppThemePalette, isDarkPalette } from "@/src/theme/tokens";
import { FlashcardVisual } from "./FlashcardVisual";
import { FigureView } from "./FigureView";

/** Resposta mostrada no verso: a da sessão (qualquer tipo) ou a avaliação V/F da Batalha. */
export type FlashcardShownAnswer = Partial<FlashcardAnswerResult> & { isCorrect: boolean; points: number };

interface FlashcardCardViewProps {
  card: Flashcard;
  isFlipped: boolean;
  evaluation: FlashcardShownAnswer | null;
  palette: AppThemePalette;
  /** "Ver no livro" no verso, quando o flashcard guarda a posição do trecho (Estudo 2.0, fase 2). */
  onOpenSource?: () => void;
}

/**
 * Frente e verso de um flashcard de qualquer tipo (Estudo 2.0, fase 1). A frente nunca mostra gabarito, resposta ou trecho
 * escondido; o verso só aparece depois da resposta (V/F e alternativas) ou do toque em "Mostrar resposta" (pergunta e lacuna).
 */
export function FlashcardCardView({
  card,
  isFlipped,
  evaluation,
  palette,
  onOpenSource,
}: FlashcardCardViewProps) {
  const kind = flashcardKind(card) ?? "true-false";
  // Título só quando escrito (ou no V/F, que sempre tem um); sem ele, a origem já aparece no rodapé e não se repete no topo.
  const title = kind === "true-false" || card.title?.trim() ? flashcardTitle(card) : "";
  const statement = flashcardStatement(card);
  const explanation = isFlipped ? flashcardExplanation(card) : "";
  // Lacuna e alternativas: só a nota/explicação escrita (o `back` antigo guarda o texto completo ou a alternativa correta).
  const ownExplanation = isFlipped ? (card.explanation ?? "").trim() : "";
  const isTrue = typeof card.isTrue === "boolean" ? card.isTrue : null;
  const graded = !isSelfGradedKind(kind);
  const feedback = evaluation && graded
    ? getFlashcardFeedbackColor(
        evaluation.isCorrect,
        isDarkPalette(palette),
      )
    : null;
  const rawText = card.statement ?? "";
  const clozes = card.clozes ?? [];
  const highlight = { backgroundColor: palette.accentSoft ?? palette.surfaceSecondary, color: palette.text, fontWeight: "700" as const };

  const front = (
    <View style={styles.content}>
      <View style={styles.header}>
        {title ? <Text style={[styles.title, { color: palette.text }]}>{title}</Text> : null}
        <Text style={[styles.badge, { backgroundColor: palette.surfaceSecondary, color: palette.secondaryText }]}>
          {flashcardKindMeta(kind).badge}
        </Text>
      </View>
      {kind === "cloze" ? (
        <Text accessibilityLabel={clozeFrontText(rawText, clozes).split(CLOZE_BLANK).join("lacuna")} style={[styles.statement, { color: palette.text }]}>
          {clozeSegments(rawText, clozes).map((segment, index) =>
            segment.hidden ? (
              <Text key={index} style={[highlight, { color: palette.accent }]}>{CLOZE_BLANK}</Text>
            ) : (
              <Text key={index}>{segment.text}</Text>
            ),
          )}
        </Text>
      ) : (
        <Text style={[styles.statement, { color: palette.text }]}>{statement}</Text>
      )}
      {kind === "occlusion" ? <FigureView uri={card.imageUrl} figure={card.figure} mode="cover" /> : <FlashcardVisual imageUrl={card.imageUrl} drawing={card.drawing} />}
      {card.source?.chapterTitle ? (
        <View style={styles.sourceFooter}>
          <Ionicons name="book-outline" size={13} color={palette.secondaryText} />
          <Text style={[styles.sourceText, { color: palette.secondaryText }]}>{card.source.chapterTitle}</Text>
        </View>
      ) : null}
    </View>
  );

  const feedbackBanner = feedback && evaluation ? (
    <View style={[styles.feedbackBanner, { backgroundColor: feedback.background, borderColor: feedback.primary }]}>
      <View style={styles.feedbackRow}>
        <Ionicons name={evaluation.isCorrect ? "checkmark-circle" : "close-circle"} size={24} color={feedback.primary} />
        <Text style={[styles.feedbackTitle, { color: feedback.primary }]}>{feedback.statusLabel}</Text>
        <View style={[styles.pointsBadge, { backgroundColor: evaluation.points >= 0 ? palette.success : palette.danger }]}>
          <Text style={[styles.pointsText, { color: evaluation.points >= 0 ? palette.background : palette.onDanger }]}>
            {evaluation.points > 0 ? `+${evaluation.points}` : evaluation.points} pts
          </Text>
        </View>
      </View>
      <Text style={[styles.choiceSummary, { color: palette.text }]}>
        Sua resposta:{" "}
        <Text style={{ fontWeight: "700" }}>
          {kind === "multiple-choice"
            ? `${card.options?.[evaluation.option ?? -1] ?? "—"} (${evaluation.confidence === "HIGH" ? "com certeza" : "talvez"})`
            : `${evaluation.symbol} (${evaluation.userJudgment ? "Verdadeiro" : "Falso"})`}
        </Text>
      </Text>
    </View>
  ) : null;

  const selfGrade = evaluation && !graded && evaluation.rating
    ? FLASHCARD_SELF_GRADES.find(item => item.rating === evaluation.rating)?.label
    : null;

  const quote = card.source?.quote && kind !== "cloze" ? (
    <View style={[styles.quoteBox, { backgroundColor: palette.surfaceSecondary, borderColor: palette.separator }]}>
      <Text style={[styles.quoteLabel, { color: palette.secondaryText }]}>Trecho de referência:</Text>
      <Text numberOfLines={4} style={[styles.quoteText, { color: palette.text }]}>"{card.source.quote}"</Text>
    </View>
  ) : null;

  const back = (
    <View style={styles.content}>
      {feedbackBanner}
      {selfGrade ? (
        <Text style={[styles.selfGrade, { color: palette.secondaryText, borderColor: palette.separator }]}>Você marcou: {selfGrade}</Text>
      ) : null}
      {kind === "true-false" ? (
        <>
          <View style={styles.truthRow}>
            <Text style={[styles.truthLabel, { color: palette.secondaryText }]}>Gabarito do autor:</Text>
            <View style={[styles.truthBadge, { backgroundColor: palette.surfaceSecondary }]}>
              <Text style={[styles.truthText, { color: palette.text }]}>
                {isTrue === null ? "NÃO SELECIONADO" : isTrue ? "VERDADEIRO" : "FALSO"}
              </Text>
            </View>
          </View>
          <View style={styles.explanationSection}>
            <Text style={[styles.sectionHeading, { color: palette.textSecondary }]}>Explicação:</Text>
            <Text style={[styles.explanationText, { color: palette.text }]}>{explanation || "Nenhuma explicação adicional fornecida."}</Text>
          </View>
        </>
      ) : kind === "question" ? (
        <View style={styles.explanationSection}>
          <Text style={[styles.questionEcho, { color: palette.secondaryText }]}>{statement}</Text>
          <Text style={[styles.sectionHeading, { color: palette.textSecondary }]}>Resposta:</Text>
          <Text style={[styles.answerText, { color: palette.text }]}>{explanation}</Text>
        </View>
      ) : kind === "occlusion" ? (
        <View style={styles.explanationSection}>
          <Text style={[styles.questionEcho, { color: palette.secondaryText }]}>{statement}</Text>
          <FigureView uri={card.imageUrl} figure={card.figure} mode="reveal" />
          {ownExplanation ? <Text style={[styles.explanationText, { color: palette.text }]}>{ownExplanation}</Text> : null}
        </View>
      ) : kind === "cloze" ? (
        <View style={styles.explanationSection}>
          <Text style={[styles.sectionHeading, { color: palette.textSecondary }]}>Texto completo:</Text>
          <Text style={[styles.answerText, { color: palette.text }]}>
            {clozeSegments(rawText, clozes).map((segment, index) =>
              segment.hidden ? <Text key={index} style={highlight}>{segment.text}</Text> : <Text key={index}>{segment.text}</Text>,
            )}
          </Text>
          {ownExplanation ? <Text style={[styles.explanationText, { color: palette.secondaryText }]}>{ownExplanation}</Text> : null}
        </View>
      ) : (
        <View style={styles.explanationSection}>
          <Text style={[styles.questionEcho, { color: palette.secondaryText }]}>{statement}</Text>
          {(card.options ?? []).map((option, index) => {
            const correct = index === card.correctOption;
            const chosen = evaluation?.option === index;
            return (
              <View key={index} style={[styles.optionRow, { borderColor: correct ? palette.success : palette.separator }]}>
                <Ionicons name={correct ? "checkmark-circle" : chosen ? "close-circle" : "ellipse-outline"} size={18} color={correct ? palette.success : chosen ? palette.danger : palette.secondaryText} />
                <Text style={[styles.optionText, { color: palette.text, fontWeight: correct ? "700" : "400" }]}>
                  {option}{correct ? " (correta)" : chosen ? " (sua resposta)" : ""}
                </Text>
              </View>
            );
          })}
          {ownExplanation ? (
            <>
              <Text style={[styles.sectionHeading, { color: palette.textSecondary }]}>Explicação:</Text>
              <Text style={[styles.explanationText, { color: palette.text }]}>{ownExplanation}</Text>
            </>
          ) : null}
        </View>
      )}
      {quote}
      {onOpenSource ? (
        <Pressable accessibilityRole="link" accessibilityLabel="Ver no livro" onPress={onOpenSource} style={styles.openSource}>
          <Ionicons name="book-outline" size={16} color={palette.accent} />
          <Text style={{ color: palette.accent, fontWeight: "700", fontSize: 14 }}>Ver no livro</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.cardContainer,
        {
          backgroundColor: palette.card,
          borderColor: feedback ? feedback.primary : palette.separator,
          borderWidth: feedback ? 2 : 1,
        },
      ]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {isFlipped ? back : front}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    flex: 1,
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  scrollContent: { padding: 20, flexGrow: 1 },
  content: { flex: 1, justifyContent: "space-between" },
  header: { alignItems: "center", marginBottom: 16, gap: 6 },
  title: { fontSize: 15, fontWeight: "700", textAlign: "center", letterSpacing: 0.3 },
  badge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, letterSpacing: 1 },
  statement: { fontSize: 20, lineHeight: 30, fontWeight: "600", textAlign: "center", marginVertical: 12 },
  sourceFooter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 16 },
  sourceText: { fontSize: 12, fontWeight: "500" },
  feedbackBanner: { borderWidth: 1.5, borderRadius: 12, padding: 12, marginBottom: 16, gap: 6 },
  feedbackRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  feedbackTitle: { fontSize: 16, fontWeight: "700", flex: 1, marginLeft: 8 },
  pointsBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pointsText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  choiceSummary: { fontSize: 12, marginTop: 4 },
  selfGrade: { fontSize: 13, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 14, textAlign: "center" },
  truthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(128,128,128,0.2)",
  },
  truthLabel: { fontSize: 13, fontWeight: "600" },
  truthBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  truthText: { fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  explanationSection: { gap: 8, marginBottom: 16 },
  sectionHeading: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  questionEcho: { fontSize: 14, lineHeight: 20 },
  answerText: { fontSize: 18, lineHeight: 28 },
  explanationText: { fontSize: 16, lineHeight: 24 },
  optionRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderWidth: 1, borderRadius: 10, padding: 10 },
  optionText: { flex: 1, fontSize: 15, lineHeight: 21 },
  openSource: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", marginTop: 4 },
  quoteBox: { borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 8, gap: 4 },
  quoteLabel: { fontSize: 11, fontWeight: "700" },
  quoteText: { fontSize: 13, fontStyle: "italic", lineHeight: 18 },
});
