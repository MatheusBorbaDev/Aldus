/**
 * Contas no Admin (29/11/2026): painel com resumo e lista, visão 360 e as ações pausar, banir e excluir.
 * O servidor decide tudo (permissão, TOTP recente, confirmação digitada e estado); aqui só há contrato, rótulos e o que mostrar.
 */
import type { AdminSession } from './contracts';

export type AccountSituation = 'active' | 'paused' | 'banned' | 'disabled';
export type AccountAccess = '7d' | '30d' | 'older' | 'never';
export type AccountBooks = '0' | '1-10' | '11-50' | '51+';
export type AccountSort = 'recent' | 'oldest' | 'name' | 'access' | 'books';
export interface AccountFilters { search?: string; status?: AccountSituation | ''; plan?: string; access?: AccountAccess | ''; books?: AccountBooks | ''; sort?: AccountSort; page?: number }

export const SITUATIONS: readonly { id: AccountSituation; label: string; plural: string }[] = [
  { id: 'active', label: 'Ativa', plural: 'Ativas' }, { id: 'paused', label: 'Pausada', plural: 'Pausadas' },
  { id: 'banned', label: 'Banida', plural: 'Banidas' }, { id: 'disabled', label: 'Desativada', plural: 'Desativadas' },
];
export const ACCESS_RANGES: readonly { id: AccountAccess; label: string }[] = [
  { id: '7d', label: 'Últimos 7 dias' }, { id: '30d', label: 'De 8 a 30 dias' }, { id: 'older', label: 'Há mais de 30 dias' }, { id: 'never', label: 'Nunca entrou' },
];
export const BOOK_RANGES: readonly { id: AccountBooks; label: string }[] = [
  { id: '0', label: 'Nenhum livro' }, { id: '1-10', label: '1 a 10 livros' }, { id: '11-50', label: '11 a 50 livros' }, { id: '51+', label: '51 ou mais' },
];
export const ACCOUNT_SORTS: readonly { id: AccountSort; label: string }[] = [
  { id: 'recent', label: 'Mais novas' }, { id: 'oldest', label: 'Mais antigas' }, { id: 'name', label: 'Nome' }, { id: 'access', label: 'Último acesso' }, { id: 'books', label: 'Mais livros' },
];

/** Vista salva das contas (14/12/2026): só filtros e ordem. A busca nunca entra, porque pode ter nome ou e-mail de alguém. */
export type AccountView = Required<Pick<AccountFilters, 'status' | 'plan' | 'access' | 'books' | 'sort'>>;
export function parseAccountView(raw: unknown): AccountView | null {
  if (!raw || typeof raw !== 'object') return null;
  const { status = '', plan = '', access = '', books = '', sort = 'recent' } = raw as AccountFilters;
  const known = (options: readonly { id: string }[], value: string) => value === '' || options.some(item => item.id === value);
  if (!known(SITUATIONS, status) || !known(ACCESS_RANGES, access) || !known(BOOK_RANGES, books) || !ACCOUNT_SORTS.some(item => item.id === sort)
    || typeof plan !== 'string' || !/^[a-z_]{0,30}$/.test(plan)) return null;
  return { status, plan, access, books, sort };
}
export const isDefaultAccountView = (view: AccountView) => !view.status && !view.plan && !view.access && !view.books && view.sort === 'recent';

export const situationLabel = (value: AccountSituation) => SITUATIONS.find(item => item.id === value)?.label ?? 'Indisponível';

export interface AccountRow {
  id: string; display_name: string; username: string | null; email: string | null; created_at: string; last_sign_in_at: string | null;
  effective_plan: string | null; situation: AccountSituation; until: string | null; deleting: boolean; is_admin: boolean; books: number;
}
export interface AccountsPanel {
  total: number; page: number; pageSize: number; observedAt: string; rows: AccountRow[];
  summary: {
    status: Partial<Record<AccountSituation, number>>; plan: Record<string, number>; access: Partial<Record<AccountAccess, number>>;
    books: Partial<Record<AccountBooks, number>>; months: { month: string; count: number }[]; topBooks: { id: string; name: string; books: number }[];
  };
}
export interface AccountOverview {
  id: string; handle: string; situation: AccountSituation; until: string | null; message: string; restrictedAt: string | null;
  deleting: boolean; protected: boolean; library: Record<string, number>;
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const counts = (value: unknown) => record(value) && Object.values(value).every(count);
const situation = (value: unknown): value is AccountSituation => SITUATIONS.some(item => item.id === value);

/** Resposta incompleta é recusada inteira: contagem ausente nunca vira zero na tela. */
export function isAccountsPanel(value: unknown): value is AccountsPanel {
  if (!record(value) || !count(value.total) || !count(value.page) || !count(value.pageSize) || !Array.isArray(value.rows) || !record(value.summary)) return false;
  const summary = value.summary;
  return ['status', 'plan', 'access', 'books'].every(key => counts(summary[key]))
    && Array.isArray(summary.months) && summary.months.every(item => record(item) && /^\d{4}-\d{2}$/.test(String(item.month)) && count(item.count))
    && Array.isArray(summary.topBooks) && summary.topBooks.every(item => record(item) && typeof item.id === 'string' && typeof item.name === 'string' && count(item.books))
    && value.rows.every(row => record(row) && typeof row.id === 'string' && situation(row.situation) && count(row.books) && typeof row.deleting === 'boolean' && typeof row.is_admin === 'boolean');
}
export function isAccountOverview(value: unknown): value is AccountOverview {
  return record(value) && typeof value.id === 'string' && typeof value.handle === 'string' && !!value.handle && situation(value.situation)
    && typeof value.message === 'string' && typeof value.deleting === 'boolean' && typeof value.protected === 'boolean' && counts(value.library);
}

export type AccountAction = 'pause' | 'ban' | 'reactivate' | 'unban' | 'delete';
export type AccountFailure = 'conflict' | 'forbidden_or_mfa' | 'invalid' | 'rate_limit' | 'deleting' | 'state' | 'confirmation' | 'incomplete';
export const ACCOUNT_FAILURES: readonly AccountFailure[] = ['conflict', 'forbidden_or_mfa', 'invalid', 'rate_limit', 'deleting', 'state', 'confirmation', 'incomplete'];
export type AccountActionResult = { ok: true } | { ok: false; code: AccountFailure };
export const ACCOUNT_FAILURE_TEXT: Record<AccountFailure, string> = {
  conflict: 'A conta mudou desde que você abriu. Feche, confira a situação atual e tente de novo.',
  forbidden_or_mfa: 'Sem permissão para esta ação, ou o código de segurança venceu. Confirme o código de novo.',
  invalid: 'O servidor não aceitou os dados. Revise o motivo, o prazo e a mensagem.',
  rate_limit: 'Muitas operações em pouco tempo. Aguarde um minuto.',
  deleting: 'A exclusão desta conta já começou. Só é possível concluí-la.',
  state: 'Esta ação não vale para a situação atual da conta.',
  confirmation: 'O texto de confirmação não confere com a conta.',
  incomplete: 'A exclusão começou, mas não terminou. A conta continua bloqueada. Tente concluir de novo.',
};

/** Ações que fazem sentido para a conta e para quem está no painel. O servidor confere tudo de novo. */
export function accountActions(session: AdminSession, account: Pick<AccountOverview, 'situation' | 'deleting' | 'protected'>): AccountAction[] {
  const owner = session.role === 'OWNER';
  if (account.protected || !(owner || session.permissions.includes('users.write'))) return [];
  if (account.deleting) return owner ? ['delete'] : [];
  switch (account.situation) {
    case 'active': return owner ? ['pause', 'ban'] : ['pause'];
    case 'paused': return owner ? ['reactivate', 'pause', 'ban', 'delete'] : ['reactivate', 'pause'];
    case 'banned': return owner ? ['unban', 'delete'] : [];
    // Desativada pela ação antiga: para excluir, primeiro pausar ou banir.
    case 'disabled': return owner ? ['reactivate', 'pause', 'ban'] : ['reactivate', 'pause'];
  }
}
/** Texto que precisa ser digitado; vazio quando a ação tem volta simples. */
export function accountConfirmation(action: AccountAction, handle: string): string {
  return action === 'ban' ? `BANIR ${handle}` : action === 'delete' ? `EXCLUIR ${handle}` : '';
}

export type PauseLength = '7' | '30' | 'date' | 'none';
/** Fim da pausa em ISO; null = sem prazo; undefined = data inválida ou no passado. `day` no formato DD/MM/AAAA, até o fim do dia local. */
export function pauseUntil(length: PauseLength, day: string, now = Date.now()): string | null | undefined {
  if (length === 'none') return null;
  if (length !== 'date') return new Date(now + Number(length) * 86400000).toISOString();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(day.trim());
  if (!match) return undefined;
  const end = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 23, 59, 59);
  if (end.getDate() !== Number(match[1]) || end.getMonth() !== Number(match[2]) - 1) return undefined;
  return end.getTime() > now && end.getTime() < now + 5 * 365 * 86400000 ? end.toISOString() : undefined;
}
