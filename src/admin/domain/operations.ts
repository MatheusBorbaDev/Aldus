/**
 * Aba Operação do Admin (plano Bitlab, Onda 3, C3; escolha do dono em 14/12/2026): só contadores com atalho. Usa consultas que o servidor
 * já tinha, sem ação em lote e sem mudar permissão. Número que o servidor não deu é `null` (Indisponível), nunca zero.
 */
import type { AccountsPanel, AccountSituation } from './accounts';
import type { AdminSection } from './contracts';

export interface Tally { count: number; /** O servidor devolve só uma parte: "N ou mais". */ atLeast: boolean }
export type OperationId = 'reports' | 'teachers' | 'suggestions' | 'alerts' | 'watch' | 'paused' | 'banned';
export interface OperationRow { id: OperationId; label: string; section: AdminSection; status?: AccountSituation }

export const OPERATION_ROWS: readonly OperationRow[] = [
  { id: 'reports', label: 'Denúncias para ver', section: 'reports' },
  { id: 'teachers', label: 'Pedidos de professor', section: 'teachers' },
  { id: 'suggestions', label: 'Sugestões de vestibular', section: 'vestibular' },
  { id: 'alerts', label: 'Avisos do robô de vestibular', section: 'vestibular' },
  { id: 'watch', label: 'Vestibulares sem leitura do robô', section: 'vestibular' },
  { id: 'paused', label: 'Contas pausadas', section: 'users', status: 'paused' },
  { id: 'banned', label: 'Contas banidas', section: 'users', status: 'banned' },
];
/** Limite da consulta de sugestões no servidor (`vestibular_admin_read`). */
export const SUGGESTION_LIMIT = 200;

/** O servidor só manda as situações que existem. A ausência vale zero apenas quando as outras somam o total; senão, é indisponível. */
export function situationTally(panel: AccountsPanel, status: AccountSituation): Tally | null {
  const known = Object.values(panel.summary.status).reduce((sum, value) => sum + (value ?? 0), 0);
  const count = panel.summary.status[status];
  return count !== undefined ? { count, atLeast: false } : known === panel.total ? { count: 0, atLeast: false } : null;
}

export function tallyLabel(tally: Tally | null): string {
  if (!tally) return 'Indisponível';
  return `${tally.count.toLocaleString('pt-BR')}${tally.atLeast ? ' ou mais' : ''}`;
}
