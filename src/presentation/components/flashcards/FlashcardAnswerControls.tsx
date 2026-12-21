import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { typography } from "@/src/ui/tokens";
import { FLASHCARD_SELF_GRADES, FlashcardConfidence } from "@/src/domain/types/flashcards";
import { AppThemePalette } from "@/src/theme/tokens";

/**
 * Alternativas (Estudo 2.0, fase 1): toca-se numa alternativa e confirma-se com "Tenho certeza" ou "Talvez", a mesma confiança do
 * V/F (±10 ou ±5). Nada é gravado até a confirmação; trocar de alternativa antes disso é livre.
 */
export function FlashcardOptionControls({
  options,
  disabled = false,
  onAnswer,
  palette,
}: {
  options: string[];
  disabled?: boolean;
  onAnswer: (option: number, confidence: FlashcardConfidence) => void;
  palette: AppThemePalette;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  // Em celular pequeno, muitas alternativas rolam dentro da lista e a confirmação continua à vista.
  const { height } = useWindowDimensions();
  useEffect(() => setSelected(null), [options.join("\u0000")]);
  return (
    <View style={styles.container}>
      <Text style={[styles.caption, { color: palette.secondaryText }]}>Escolha uma alternativa</Text>
      <ScrollView accessibilityRole="radiogroup" style={{ flexGrow: 0, maxHeight: Math.max(160, height * 0.4) }} contentContainerStyle={{ gap: 8 }}>
        {options.map((option, index) => {
          const on = selected === index;
          return (
            <Pressable
              key={index}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={`Alternativa ${String.fromCharCode(65 + index)}: ${option}`}
              disabled={disabled}
              onPress={() => setSelected(index)}
              style={[styles.option, { borderColor: on ? palette.accent : palette.separator, backgroundColor: on ? palette.accentSoft ?? palette.surfaceSecondary : palette.surface }]}
            >
              <Text style={[styles.letter, { color: on ? palette.accent : palette.secondaryText }]}>{String.fromCharCode(65 + index)}</Text>
              <Text style={[styles.optionText, { color: palette.text, fontWeight: on ? "700" : "400" }]}>{option}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {selected !== null ? (
        <View style={styles.row}>
          {(["LOW", "HIGH"] as FlashcardConfidence[]).map(confidence => (
            <Pressable
              key={confidence}
              accessibilityRole="button"
              accessibilityLabel={confidence === "HIGH" ? "Tenho certeza" : "Talvez"}
              disabled={disabled}
              onPress={() => onAnswer(selected, confidence)}
              style={[styles.confirm, { borderColor: palette.accent, backgroundColor: confidence === "HIGH" ? palette.accent : palette.surface, opacity: disabled ? 0.5 : 1 }]}
            >
              <Text style={{ color: confidence === "HIGH" ? palette.onAccent ?? palette.background : palette.accent, fontWeight: "700", textAlign: "center" }}>
                {confidence === "HIGH" ? "Tenho certeza" : "Talvez"}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Pergunta e lacuna: primeiro "Mostrar resposta" (nada é gravado), depois a autoavaliação em quatro botões, que vai para a revisão
 * espaçada sem somar pontos.
 */
export function FlashcardSelfGradeControls({
  revealed,
  disabled = false,
  onReveal,
  onGrade,
  palette,
}: {
  revealed: boolean;
  disabled?: boolean;
  onReveal: () => void;
  onGrade: (rating: 1 | 2 | 3 | 4) => void;
  palette: AppThemePalette;
}) {
  if (!revealed)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mostrar resposta"
        disabled={disabled}
        onPress={onReveal}
        style={[styles.reveal, { backgroundColor: palette.accent, opacity: disabled ? 0.5 : 1 }]}
      >
        <Text style={{ color: palette.onAccent ?? palette.background, fontWeight: "700", textAlign: "center" }}>Mostrar resposta</Text>
      </Pressable>
    );
  return (
    <View style={styles.container}>
      <Text style={[styles.caption, { color: palette.secondaryText }]}>Como foi lembrar?</Text>
      <View style={styles.grid}>
        {FLASHCARD_SELF_GRADES.map(grade => (
          <Pressable
            key={grade.rating}
            accessibilityRole="button"
            accessibilityLabel={grade.label}
            disabled={disabled}
            onPress={() => onGrade(grade.rating)}
            style={[styles.grade, { borderColor: palette.separator, backgroundColor: palette.surface, opacity: disabled ? 0.5 : 1 }]}
          >
            <Text style={{ color: palette.text, fontWeight: "600", textAlign: "center" }}>{grade.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", gap: 8 },
  caption: { ...typography.bodySmall, fontWeight: "500", textAlign: "center" },
  option: { flexDirection: "row", alignItems: "flex-start", gap: 10, minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 12 },
  letter: { ...typography.body, fontWeight: "800", minWidth: 16 },
  optionText: { ...typography.body, flex: 1 },
  row: { flexDirection: "row", gap: 10 },
  confirm: { flex: 1, minHeight: 52, borderWidth: 1, borderRadius: 14, padding: 14, justifyContent: "center" },
  reveal: { minHeight: 52, padding: 16, borderRadius: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  grade: { width: "48%", minHeight: 56, borderWidth: 1, borderRadius: 14, padding: 10, alignItems: "center", justifyContent: "center" },
});
