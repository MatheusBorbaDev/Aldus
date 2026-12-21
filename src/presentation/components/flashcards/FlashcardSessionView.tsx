import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { Flashcard, FlashcardResponse, flashcardKind, isSelfGradedKind } from "@/src/domain/types/flashcards";
import { AppThemePalette } from "@/src/theme/tokens";
import { FlashcardCardView, FlashcardShownAnswer } from "./FlashcardCardView";
import { FlashcardConfidenceControls } from "./FlashcardConfidenceControls";
import { FlashcardOptionControls, FlashcardSelfGradeControls } from "./FlashcardAnswerControls";
import { FlashcardFlip } from "./FlashcardFlip";
import { countLabel } from "@/src/presentation/i18n/ptBR";

/**
 * Um flashcard da sessão (estudo ou Batalha). V/F e alternativas: a resposta é gravada antes de virar a ficha. Pergunta e lacuna:
 * "Mostrar resposta" só vira a ficha na tela (nada é gravado); a autoavaliação é a resposta gravada. `showScore` some quando a
 * sessão só tem tipos autoavaliados (não há pontos a mostrar).
 */
export function FlashcardSessionView({
  card,
  answer,
  index,
  total,
  score,
  busy,
  onAnswer,
  onNext,
  palette,
  showScore = true,
  onOpenSource,
  context,
}: {
  card: Flashcard;
  answer: FlashcardShownAnswer | null;
  index: number;
  total: number;
  score: number;
  busy: boolean;
  onAnswer: (response: FlashcardResponse) => void;
  onNext: () => void;
  palette: AppThemePalette;
  showScore?: boolean;
  onOpenSource?: () => void;
  /** Fila "Hoje": de qual deck é e por que volta hoje. */
  context?: string;
}) {
  const kind = flashcardKind(card) ?? "true-false";
  const selfGraded = isSelfGradedKind(kind);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [card.id]);
  const flipped = !!answer || (selfGraded && revealed);
  return (
    <View style={{ flex: 1, gap: 12, paddingBottom: 16 }}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: palette.secondaryText }}>
            Flashcard {index} de {total}
          </Text>
          {showScore ? (
            <Text style={{ color: palette.text, fontWeight: "700" }}>
              {countLabel(score, "ponto", "pontos")}
            </Text>
          ) : null}
        </View>
        {context ? <Text numberOfLines={2} style={{ ...typography.bodySmall, color: palette.secondaryText }}>{context}</Text> : null}
        <View accessibilityRole="progressbar" accessibilityLabel="Progresso da sessão" accessibilityValue={{ min: 0, max: total, now: index }} style={{ height: 4, borderRadius: 2, backgroundColor: palette.surfaceSecondary, overflow: "hidden" }}>
          <View style={{ height: 4, width: `${Math.round((index / Math.max(1, total)) * 100)}%`, backgroundColor: palette.accent }} />
        </View>
      </View>
      <FlashcardFlip revealed={flipped}>
        <FlashcardCardView card={card} isFlipped={flipped} evaluation={answer} palette={palette} onOpenSource={flipped ? onOpenSource : undefined} />
      </FlashcardFlip>
      {answer ? (
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          onPress={onNext}
          style={{
            minHeight: 52,
            padding: 16,
            borderRadius: 14,
            backgroundColor: palette.accent,
            opacity: busy ? 0.5 : 1,
          }}
        >
          <Text
            style={{ color: palette.onAccent ?? palette.background, fontWeight: "700", textAlign: "center" }}
          >
            {busy
              ? "Salvando…"
              : index === total
                ? "Concluir e ver resultado"
                : "Próximo flashcard"}
          </Text>
        </Pressable>
      ) : kind === "multiple-choice" ? (
        <FlashcardOptionControls
          key={card.id}
          options={card.options ?? []}
          disabled={busy}
          palette={palette}
          onAnswer={(option, confidence) => onAnswer({ kind: "multiple-choice", option, confidence })}
        />
      ) : selfGraded ? (
        <FlashcardSelfGradeControls
          revealed={revealed}
          disabled={busy}
          palette={palette}
          onReveal={() => setRevealed(true)}
          onGrade={(rating) => onAnswer({ kind: "self", rating })}
        />
      ) : (
        <FlashcardConfidenceControls
          onSelect={(choice) => onAnswer({ kind: "true-false", choice })}
          disabled={busy}
          palette={palette}
        />
      )}
    </View>
  );
}
