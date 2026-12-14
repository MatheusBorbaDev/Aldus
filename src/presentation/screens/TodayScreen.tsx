import { useCallback, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { AppText, Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader } from "@/src/ui";
import { useAuth, useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { useHideReadingCounts } from "@/src/presentation/contexts/ReaderSettingsContext";
import { useLocalDayNow } from "@/src/presentation/hooks/useLocalDayNow";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { catalogBookFor, readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { applyBookOrganization } from "@/src/domain/types/libraryOrganization";
import { isRecordBook } from "@/src/domain/entities/LibraryBook";
import { todayPanel, TodayInput, todayRows } from "@/src/domain/reader/todayPanel";
import { failureMessage } from "@/src/domain/errors/failure";

const ICONS = { time: "time-outline", streak: "calendar-outline", reviews: "school-outline" } as const;
const SHOWN = 5;

/**
 * "Hoje" (plano Bitlab, Onda 3, B4; 14/12/2026): leitura e revisões do dia num lugar só, tudo lido do aparelho (funciona sem internet).
 * Sessões ou flashcards ilegíveis não derrubam o resto: aquela linha diz que está indisponível.
 */
export function TodayScreen() {
  const { user } = useAuth();
  const { allowed, loading } = useFeatureAccess("flashcards");
  const hideCounts = useHideReadingCounts();
  const now = useLocalDayNow();
  const userId = user?.id ?? null;
  const [data, setData] = useState<Omit<TodayInput, "now"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    if (!userId || loading) { setData(null); return; }
    try {
      const [sessions, flashcards, books, organization] = await Promise.all([
        appDependencies.readingSessions.list(userId).catch(() => undefined),
        allowed ? flashcardsForUser(userId).load().catch(() => undefined) : null,
        appDependencies.bookRepository.listActive(), libraryOrganization.list(),
      ]);
      account.check();
      if (run.current === current) { setData({ sessions, flashcards, books, organization }); setError(null); }
    } catch (failure) {
      if (run.current === current) setError(failureMessage(failure, "Não foi possível abrir o dia de hoje."));
    }
  }, [userId, allowed, loading]);
  useFocusEffect(useCallback(() => { void load(); return () => { run.current++; }; }, [load]));

  // A hora exata importa na contagem de revisões; `now` só vira à meia-noite, e cada volta à tela relê os dados.
  const panel = useMemo(() => data ? todayPanel({ ...data, now }) : null, [data, now]);
  const reading = panel?.reading ?? [];
  return (
    <Screen header={<ScreenHeader title="Hoje" subtitle="Sua leitura e suas revisões deste dia." back />}>
      {error ? <EmptyState icon="alert-circle-outline" title="Não foi possível abrir o dia de hoje" description={error}><Button label="Tentar novamente" onPress={() => void load()} /></EmptyState> : null}
      {!error && !panel ? <AppText tone="secondary">Carregando…</AppText> : null}
      {!error && panel ? <>
        <ListGroup title={reading.length ? `Livros em andamento: ${reading.length}` : "Livros em andamento"}>
          {reading.slice(0, SHOWN).map(book => {
            const record = data!.organization[book.id], shown = applyBookOrganization(book, record);
            // Mesmo autor da Biblioteca: o organizado; sem ele, o do acervo embutido.
            const author = record ? shown.author : catalogBookFor(book)?.author ?? book.author;
            const progress = book.progress > 0 && !hideCounts ? `${Math.round(book.progress * 100)}%` : null;
            const noFile = isRecordBook(book);
            return <ListRow key={book.id} title={readableBookTitle(shown)} icon="book-outline"
              description={[author, progress, noFile ? "sem arquivo no Aldus" : null].filter(Boolean).join(" · ") || undefined}
              accessibilityHint={noFile ? "Sem arquivo para abrir; fica na Biblioteca" : "Continua a leitura"}
              onPress={() => router.push((noFile ? "/library" : { pathname: "/reader/[bookId]", params: { bookId: book.id } }) as never)} />;
          })}
          {reading.length > SHOWN || !reading.length ? <ListRow title={reading.length ? "Ver os outros na Biblioteca" : "Nenhum livro em andamento"} icon="library-outline"
            description={reading.length ? undefined : "Escolha um na Biblioteca para começar."} onPress={() => router.push("/library" as never)} /> : null}
        </ListGroup>
        <ListGroup title="Seu dia" footer="Números guardados neste aparelho. O Aldus não mede páginas por dia, por isso elas não aparecem.">
          {todayRows(panel, hideCounts).map(row => <ListRow key={row.id} title={row.title} description={row.description} icon={ICONS[row.id]} onPress={() => router.push(row.href as never)} />)}
        </ListGroup>
      </> : null}
    </Screen>
  );
}
