import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText, Button, EmptyState, Screen, ScreenHeader } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useReaderSettings } from "@/src/presentation/contexts/ReaderSettingsContext";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { formatActiveTime } from "@/src/domain/reader/readingDiary";
import { MONTH_SHORT, readingStats, ReadingStats } from "@/src/domain/reader/readingStats";
import { PRO_BETA_LABEL } from "@/src/domain/saas/proFeatures";
import { historyLimitNotice } from "@/src/presentation/i18n/ptBR";
import { MAX_STORED_READING_SESSIONS } from "@/src/data/local/ReadingSessionStore";
import { failureMessage } from "@/src/domain/errors/failure";

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const days = (count: number) => count === 1 ? "1 dia" : `${count} dias`;

/**
 * Estatísticas de leitura (03/12/2026; Pro, liberado para todos no beta). Tempo medido pelo Aldus, por mês e por livro, sequências e livros
 * concluídos com data. Os minutos seguem "Ocultar porcentagem e páginas", como no Diário. Sem ranking nem comparação.
 */
export function ReadingStatsScreen() {
  const { palette } = useAppTheme();
  const settings = useReaderSettings();
  const [stats, setStats] = useState<ReadingStats | null>(null), [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const showTime = !settings.hideReadingCounts;

  // Histórico cortado pelo limite do aparelho (B21): a tela diz desde quando conta.
  const [historyStart, setHistoryStart] = useState<number | null>(null);
  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    if (!account.userId) { setStats(null); return; }
    try {
      const [sessions, books, records, start] = await Promise.all([appDependencies.readingSessions.list(account.userId), appDependencies.bookRepository.listActive(), libraryOrganization.list(),
        appDependencies.readingSessions.historyStart(account.userId).catch(() => null)]);
      account.check();
      if (run.current === current) setHistoryStart(start);
      if (run.current === current) setStats(readingStats(sessions, books, records, new Map(books.map(book => [book.id, readableBookTitle(book)])), Date.now()));
    } catch (failure) {
      if (run.current === current) setError(failureMessage(failure, "Não foi possível calcular as estatísticas."));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const time = (seconds: number) => showTime ? formatActiveTime(seconds) : "oculto";
  const card = [styles.card, { borderColor: palette.border, backgroundColor: palette.surface }];
  const top = stats ? Math.max(1, ...stats.months.map(month => month.seconds)) : 1;
  const currentMonth = new Date().getMonth();
  return (
    <Screen header={<ScreenHeader title="Estatísticas de leitura" subtitle={PRO_BETA_LABEL} back />}>
      <AppText variant="caption" tone="secondary">Só o tempo de leitura ativa que o Aldus mediu e os livros que você concluiu com data. Não é comparado com ninguém.</AppText>
      {historyStart !== null ? <AppText variant="caption" tone="secondary">{historyLimitNotice(historyStart, MAX_STORED_READING_SESSIONS)}</AppText> : null}
      {error ? <EmptyState icon="alert-circle-outline" title="Não foi possível calcular" description={error} /> : null}
      {!error && !stats ? <AppText tone="secondary">Calculando…</AppText> : null}
      {stats && stats.totalSeconds === 0 && stats.finishedThisYear === 0 ? <EmptyState icon="stats-chart-outline" title="Ainda sem leitura medida" description="As estatísticas aparecem depois que você lê um livro no Aldus." /> : null}
      {stats && (stats.totalSeconds > 0 || stats.finishedThisYear > 0) ? <>
        {!showTime ? <AppText variant="caption" tone="secondary">Os minutos estão ocultos pela opção "Ocultar porcentagem e páginas" dos ajustes de leitura.</AppText> : null}
        <View style={styles.grid}>
          {[["Esta semana", time(stats.weekSeconds)], [`Em ${MONTH_NAMES[currentMonth]}`, time(stats.monthSeconds)], [`Em ${stats.year}`, time(stats.yearSeconds)],
            ["Livros concluídos no ano", String(stats.finishedThisYear)], ["Dias com leitura no ano", String(stats.readingDaysThisYear)],
            ["Média por dia de leitura", time(stats.averagePerReadingDay)], ["Sequência atual", days(stats.currentStreak)], ["Melhor sequência", days(stats.bestStreak)],
            ["Sessão mais longa", time(stats.longestSessionSeconds)]].map(([label, value]) => (
            <View key={label} style={[card, styles.tile]} accessible accessibilityLabel={`${label}: ${value}`}>
              <AppText variant="caption" tone="secondary">{label}</AppText>
              <AppText variant="title">{value}</AppText>
            </View>
          ))}
        </View>
        <View style={card}>
          <AppText variant="title" accessibilityRole="header">Por mês em {stats.year}</AppText>
          {stats.months.slice(0, currentMonth + 1).map(month => (
            <View key={month.month} style={styles.monthRow} accessible
              accessibilityLabel={`${MONTH_NAMES[month.month]}: ${month.seconds === 0 ? "sem leitura medida" : showTime ? formatActiveTime(month.seconds) : "minutos ocultos"}${month.finished ? `, ${month.finished} ${month.finished === 1 ? "livro concluído" : "livros concluídos"}` : ""}`}>
              <AppText variant="caption" style={styles.monthLabel}>{MONTH_SHORT[month.month]}</AppText>
              <View style={[styles.track, { backgroundColor: palette.surfaceSecondary }]}>
                {showTime && month.seconds > 0 ? <View style={[styles.bar, { width: `${Math.max(2, Math.round(month.seconds / top * 100))}%`, backgroundColor: palette.accent }]} /> : null}
              </View>
              <AppText variant="caption" tone="secondary" style={styles.monthValue}>{showTime && month.seconds > 0 ? formatActiveTime(month.seconds) : month.seconds === 0 ? "—" : ""}{month.finished ? ` · ${month.finished} ✓` : ""}</AppText>
            </View>
          ))}
        </View>
        {stats.books.length ? <View style={card}>
          <AppText variant="title" accessibilityRole="header">Livros em que você mais leu</AppText>
          {stats.books.slice(0, 10).map(book => (
            <AppText key={book.bookId} tone="secondary">{book.title} · {showTime ? `${formatActiveTime(book.seconds)} em ` : ""}{days(book.days)}</AppText>
          ))}
        </View> : null}
        {stats.totalSeconds > 0 ? <Button label="Exportar tempo de leitura" variant="secondary" onPress={() => router.push("/export" as never)} /> : null}
        {stats.firstMeasuredAt ? <AppText variant="caption" tone="secondary">Medido pelo Aldus desde {new Date(stats.firstMeasuredAt).toLocaleDateString("pt-BR")}.</AppText> : null}
      </> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, flexBasis: 140, minWidth: 130, gap: 2 },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  monthLabel: { width: 32 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: "hidden" },
  bar: { height: 10, borderRadius: 5 },
  monthValue: { minWidth: 86, textAlign: "right" },
});
