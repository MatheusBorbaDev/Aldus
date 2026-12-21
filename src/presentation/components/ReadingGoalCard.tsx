import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { AppText, Button } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { goalPace, goalPaceText, goalProgress, GoalProgress, MAX_GOAL_BOOKS, ReadingGoal, readingStreak } from "@/src/domain/reader/readingGoal";
import { failureMessage } from "@/src/domain/errors/failure";

/** Sequência de dias e meta do ano (03/12/2026, grátis). Fica no Diário; os números vêm do que o Aldus mediu ou você marcou. */
export function ReadingGoalCard() {
  const { palette } = useAppTheme();
  const year = new Date().getFullYear();
  const [streak, setStreak] = useState<number | null>(null), [goal, setGoal] = useState<ReadingGoal | null>(null);
  const [progress, setProgress] = useState<GoalProgress | null>(null), [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(""), [message, setMessage] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    if (!account.userId) return;
    try {
      const [sessions, books, records, saved] = await Promise.all([appDependencies.readingSessions.list(account.userId), appDependencies.bookRepository.listActive(),
        libraryOrganization.list(), appDependencies.readingGoals.get(account.userId)]);
      account.check();
      if (run.current !== current) return;
      setStreak(readingStreak(sessions, Date.now()));
      setGoal(saved && saved.year === year ? saved : null);
      setProgress(goalProgress(books, records, sessions, year));
      setFailed(false);
    } catch { if (run.current === current) setFailed(true); }
  }, [year]);
  useEffect(() => { void load(); }, [load]);

  const save = async (books: number | null) => {
    const account = libraryAccountScope.capture();
    if (!account.userId) return;
    setMessage(null);
    try {
      await appDependencies.readingGoals.set(account.userId, books === null ? null : { year, books });
      account.check();
      setEditing(false); setDraft("");
      await load();
    } catch (error) { setMessage(failureMessage(error, "Não foi possível salvar a meta.")); }
  };
  const typed = Number(draft), valid = /^\d{1,4}$/.test(draft) && typed >= 1 && typed <= MAX_GOAL_BOOKS;

  if (failed) return <AppText tone="secondary">Não foi possível calcular a sequência e a meta agora.</AppText>;
  const pace = goal && progress ? goalPace(goal, progress.done, Date.now()) : null;
  return (
    <View style={[styles.card, { borderColor: palette.border, backgroundColor: palette.surface }]}>
      <AppText variant="title">{streak === null ? "Sequência…" : streak === 1 ? "1 dia seguido de leitura" : `${streak} dias seguidos de leitura`}</AppText>
      <AppText variant="caption" tone="secondary">Conta os dias em que o Aldus mediu leitura. Ler hoje mantém a sequência de ontem.</AppText>
      {goal && progress && pace && !editing ? <>
        <AppText variant="title">Meta de {year}: {progress.done} de {goal.books} {goal.books === 1 ? "livro" : "livros"}</AppText>
        <AppText tone="secondary">{goalPaceText(goal, progress.done, Date.now())}</AppText>
      </> : null}
      {!goal && !editing ? <AppText tone="secondary">Defina quantos livros quer ler em {year} e veja se está no ritmo.</AppText> : null}
      {progress && progress.undated > 0 ? <AppText variant="caption" tone="secondary">{progress.undated === 1 ? "1 livro concluído não tem data e fica fora da meta." : `${progress.undated} livros concluídos não têm data e ficam fora da meta.`} A data passa a ser guardada quando você marca um livro como concluído.</AppText> : null}
      {editing ? <>
        <TextInput accessibilityLabel={`Meta de livros para ${year}`} value={draft} onChangeText={value => setDraft(value.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad"
          placeholder="Por exemplo, 12" placeholderTextColor={palette.secondaryText} style={[styles.input, { color: palette.text, borderColor: palette.border }]} />
        <View style={styles.row}>
          <Button label="Salvar meta" disabled={!valid} onPress={() => void save(typed)} />
          <Button label="Cancelar" variant="ghost" onPress={() => { setEditing(false); setDraft(""); setMessage(null); }} />
        </View>
      </> : <View style={styles.row}>
        <Button label={goal ? "Alterar meta" : "Definir meta do ano"} variant="secondary" onPress={() => { setEditing(true); setDraft(goal ? String(goal.books) : ""); }} />
        {goal ? <Button label="Remover meta" variant="ghost" onPress={() => void save(null)} /> : null}
      </View>}
      {message ? <AppText accessibilityLiveRegion="polite">{message}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, minHeight: 44, fontSize: typography.body.fontSize },
});
