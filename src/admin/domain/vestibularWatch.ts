/**
 * Situação do robô das leituras de vestibular (15/12/2026). Até aqui uma página que o robô não conseguia ler ficava em silêncio: em 14/12
 * a Fuvest falhou no certificado e a UFRGS, que o servidor nunca conseguiu ler, passou do tempo limite. Cada vestibular ganha uma linha no
 * Admin, e os que pedem conferência à mão entram na contagem da aba Operação. Servidor sem a informação: indisponível, nunca zero.
 */
import type { AdminVestibularData } from './contracts';

const DAY = 86_400_000;
/** O robô confere uma vez por dia; três dias sem conferência indicam o agendamento parado. */
export const WATCH_STALE_DAYS = 3;

export interface WatchSummary { vestibularId: string; text: string; /** Pede conferência à mão. */ problem: boolean }

const REASONS = { certificate: 'o certificado de segurança do site não foi aceito', timeout: 'a página não respondeu a tempo', network: 'a conexão falhou', http: 'a página respondeu com erro' } as const;

export function watchSummaries(data: AdminVestibularData, now: number, date: (iso: string) => string): WatchSummary[] | null {
  if (!Array.isArray(data.watch)) return null;
  return data.vestibulares.map(v => {
    const w = data.watch?.find(item => item.vestibular_id === v.id), line = (text: string, problem: boolean) => ({ vestibularId: v.id, text, problem });
    if (!v.active) return line('oculto no app; o robô não confere.', false);
    if (!v.watch_url) return line('sem página oficial para o robô conferir.', true);
    if (!w?.checked_at) return line('ainda não conferida.', false);
    const checked = Date.parse(w.checked_at);
    if (Number.isFinite(checked) && now - checked > WATCH_STALE_DAYS * DAY) return line(`o robô não confere desde ${date(w.checked_at)}.`, true);
    if (w.status === 200) return line(`lida em ${date(w.checked_at)}.`, false);
    const reason = w.status != null ? `a página respondeu com o código ${w.status}` : w.error ? REASONS[w.error] ?? 'motivo não registrado' : 'motivo não registrado';
    return line(`não conseguiu ler em ${date(w.checked_at)} (${reason}). Confira a página à mão.${w.ok_at ? ` Última leitura certa: ${date(w.ok_at)}.` : ''}`, true);
  });
}

/** Vestibulares que pedem conferência à mão, para a aba Operação. */
export function watchProblemTally(data: AdminVestibularData, now: number): { count: number; atLeast: false } | null {
  const lines = watchSummaries(data, now, iso => iso);
  return lines ? { count: lines.filter(line => line.problem).length, atLeast: false } : null;
}
