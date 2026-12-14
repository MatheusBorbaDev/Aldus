import { useMemo } from "react";
import { View } from "react-native";
import { AppText, Chip, ChipRow, space } from "@/src/ui";
import { compareSchedulers, schedulerOf } from "@/src/domain/study/scheduler";
import { FlashcardScheduler, FlashcardSnapshot } from "@/src/domain/types/flashcards";
import { countLabel } from "@/src/presentation/i18n/ptBR";

/** Padrão (SM-2) ou Adaptável (FSRS), com a comparação do que vence em cada um (Estudo 2.0, fase 7, 14/12/2026). */
export function SchedulerChoice({ snapshot, now, busy, onChoose }: { snapshot: FlashcardSnapshot; now: number; busy: boolean; onChoose: (value: FlashcardScheduler) => void }) {
  const current = schedulerOf(snapshot);
  const compared = useMemo(() => compareSchedulers(snapshot, now), [snapshot, now]);
  return (
    <View style={{ gap: space.sm, marginTop: space.sm }}>
      <AppText variant="label">Como marcar a próxima revisão</AppText>
      <ChipRow label="Como marcar a próxima revisão">
        <Chip label="Padrão" selected={current === "sm2"} disabled={busy} accessibilityHint="Aumenta o intervalo a cada acerto" onPress={() => onChoose("sm2")} />
        <Chip label="Adaptável" selected={current === "fsrs"} disabled={busy} accessibilityHint="Calcula o intervalo pelo histórico de cada flashcard" onPress={() => onChoose("fsrs")} />
      </ChipRow>
      <AppText variant="bodySmall" tone="secondary">
        O Adaptável (FSRS) usa o histórico de cada flashcard para marcar a revisão quando a chance de lembrar chega a cerca de 90%. Você pode trocar e voltar: nenhuma revisão se perde.
      </AppText>
      {compared.reviewed ? (
        <AppText variant="bodySmall" tone="secondary">
          Com as suas revisões até aqui, em 7 dias vencem {countLabel(compared.week.sm2, "flashcard", "flashcards")} no Padrão e {compared.week.fsrs} no Adaptável; em 30 dias, {compared.month.sm2} e {compared.month.fsrs}.
        </AppText>
      ) : null}
    </View>
  );
}
