import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AuthGuard } from '@/src/presentation/components/AuthGuard';
import { SettingsLayout } from '@/src/presentation/components/SettingsLayout';
import { SchoolBox, SchoolButton, SchoolText } from '@/src/presentation/components/schools/SchoolUi';
import { schoolClasses } from '@/src/data/schools/SchoolClassRepository';
import { ChampionshipState } from '@/src/domain/schools/classes';
import { SCHOOL_CLASSES_ENABLED } from '@/src/domain/schools/schoolsFeature';
import { failureMessage } from '@/src/domain/errors/failure';

/** Ao vivo, a tela consulta o servidor a cada 2 s (sem conexão em tempo real); por período, só ao abrir e depois de responder. */
export const LIVE_POLL_MS = 2000;

/** Campeonato (03/12/2026, Escolas etapas 6 e 7): respostas corrigidas no servidor; ranking no fim (ou durante, ao vivo e para o professor). */
export function ChampionshipScreen({ id }: { id: string }) {
  const [state, setState] = useState<ChampionshipState | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Record<number, { correct: boolean; explanation: string }>>({});
  const load = useCallback(async () => {
    try { setState(await schoolClasses.championship(id)); setError(''); } catch (failure) { setError(failureMessage(failure, 'Não foi possível abrir.')); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (state?.mode !== 'live' || state.status === 'finished') return;
    const timer = setInterval(() => { void load(); }, LIVE_POLL_MS);
    return () => clearInterval(timer);
  }, [state?.mode, state?.status, load]);
  const answer = async (index: number, value: boolean) => {
    setBusy(true); setError('');
    try { const result = await schoolClasses.answer(id, index, value); setFeedback(current => ({ ...current, [index]: result })); await load(); }
    catch (failure) { setError(failureMessage(failure, 'Não foi possível responder.')); }
    finally { setBusy(false); }
  };
  const control = async (action: 'start' | 'next' | 'finish') => {
    setBusy(true); setError('');
    try { await schoolClasses.liveControl(id, action); await load(); } catch (failure) { setError(failureMessage(failure, 'Não foi possível.')); }
    finally { setBusy(false); }
  };
  if (!state) return <SettingsLayout title="Campeonato">{error ? <SchoolText role="alert">{error}</SchoolText> : <SchoolText muted>Carregando…</SchoolText>}</SettingsLayout>;
  const student = state.role === 'student', live = state.mode === 'live';
  const statusText = state.status === 'finished' ? 'Encerrado.' : live ? (state.status === 'live' ? `Ao vivo: pergunta ${(state.currentIndex ?? 0) + 1} de ${state.total}.` : 'Aguardando o professor começar.')
    : `Aberto até ${state.endsAt ? new Date(state.endsAt).toLocaleString('pt-BR') : '—'}. Responda quando puder.`;
  return <SettingsLayout title={state.deckTitle}>
    <SchoolText>{statusText}</SchoolText>
    {error ? <SchoolText role="alert">{error}</SchoolText> : null}
    {student && state.questions.map((question, offset) => {
      const index = live ? state.currentIndex ?? 0 : offset, mine = state.mine[String(index)], result = feedback[index];
      return <SchoolBox key={index} title={`Pergunta ${index + 1}`}>
        <SchoolText>{question}</SchoolText>
        {mine ? <SchoolText muted>{`Respondida: ${mine.answer ? 'verdadeira' : 'falsa'} — ${mine.correct ? 'certo' : 'errado'}.${result?.explanation ? ` ${result.explanation}` : ''}`}</SchoolText>
          : <View style={{ flexDirection: 'row', gap: 8 }}>
            <SchoolButton label={`Verdadeira, pergunta ${index + 1}`} disabled={busy} onPress={() => void answer(index, true)} />
            <SchoolButton label={`Falsa, pergunta ${index + 1}`} disabled={busy} onPress={() => void answer(index, false)} />
          </View>}
      </SchoolBox>;
    })}
    {!student && live && state.status !== 'finished' ? <SchoolBox title="Controle">
      {state.status === 'open' ? <SchoolButton label="Começar" disabled={busy} onPress={() => void control('start')} />
        : <>{state.questions[0] ? <SchoolText>{state.questions[0]}</SchoolText> : null}
          <SchoolButton label={(state.currentIndex ?? 0) + 1 >= state.total ? 'Encerrar (última pergunta)' : 'Próxima pergunta'} disabled={busy} onPress={() => void control('next')} />
          <SchoolButton label="Encerrar agora" kind="danger" disabled={busy} onPress={() => void control('finish')} /></>}
    </SchoolBox> : null}
    {state.ranking ? <SchoolBox title={state.status === 'finished' ? 'Resultado' : 'Ranking parcial'}>
      {state.ranking.length === 0 ? <SchoolText muted>Ninguém respondeu ainda.</SchoolText> : state.ranking.map((row, index) =>
        <SchoolText key={index}>{`${index + 1}º ${row.name}${row.mine ? ' (você)' : ''} — ${row.correct} de ${row.answered}`}</SchoolText>)}
      <SchoolText muted>Mais acertos primeiro; no empate, quem respondeu mais rápido.</SchoolText>
    </SchoolBox> : null}
  </SettingsLayout>;
}

export default function ChampionshipRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AuthGuard>{SCHOOL_CLASSES_ENABLED && typeof id === 'string' ? <ChampionshipScreen id={id} /> : <SettingsLayout title="Campeonato"><SchoolText>As turmas estão chegando ao Aldus.</SchoolText></SettingsLayout>}</AuthGuard>;
}
