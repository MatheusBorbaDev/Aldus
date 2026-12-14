import { reportReasonLabels, reportReasons, type ReportReason } from '@/src/community/domain/social';

/** Fila de denúncias da Comunidade (30/11/2026) e dos arquivos das turmas (14/12/2026). Nunca traz quem denunciou nem conversas que não foram denunciadas. */
export const REPORT_KINDS = { club_comment: 'Comentário de clube', thread: 'Tópico do fórum', post: 'Resposta do fórum', club: 'Clube', profile: 'Pessoa', school_book: 'Arquivo de turma' } as const;
export type ReportKind = keyof typeof REPORT_KINDS;
export type ReportStatus = 'open' | 'closed';
export type ReportAction = 'hide' | 'restore' | 'close';
export interface CommunityReportRow {
  kind: ReportKind; target: string; total: number;
  /** Denúncia mais nova, como o servidor enviou: volta igual na decisão, sem arredondar (uma data do JavaScript perderia os microssegundos). */
  latest: string;
  revision: number;
  reports: { reason: ReportReason; details: string; createdAt: string }[];
  /** null = a publicação foi apagada de vez. */
  content: { title: string | null; body: string; createdAt: string | null; removed: boolean; hidden: boolean } | null;
  author: { id: string; username: string | null; status: string; /** Da administração: só o proprietário decide. */ protected: boolean } | null;
}
export interface CommunityReports { version: 1; page: number; more: boolean; rows: CommunityReportRow[] }

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const textOrNull = (value: unknown) => value === null || typeof value === 'string';

/** Resposta incompleta é recusada: decidir sobre dados pela metade seria pior do que não mostrar. */
export function isCommunityReports(value: unknown): value is CommunityReports {
  return record(value) && value.version === 1 && count(value.page) && typeof value.more === 'boolean' && Array.isArray(value.rows) && value.rows.every(row =>
    record(row) && typeof row.kind === 'string' && Object.hasOwn(REPORT_KINDS, row.kind) && typeof row.target === 'string' && count(row.total) && date(row.latest) && count(row.revision)
    && Array.isArray(row.reports) && row.reports.every(item => record(item) && reportReasons.includes(item.reason as ReportReason) && typeof item.details === 'string' && date(item.createdAt))
    && (row.content === null || record(row.content) && textOrNull(row.content.title) && typeof row.content.body === 'string' && (row.content.createdAt === null || date(row.content.createdAt))
      && typeof row.content.removed === 'boolean' && typeof row.content.hidden === 'boolean')
    && (row.author === null || record(row.author) && typeof row.author.id === 'string' && textOrNull(row.author.username) && typeof row.author.status === 'string' && typeof row.author.protected === 'boolean'));
}
export const reasonLabel = (reason: ReportReason) => reportReasonLabels[reason];

export const REPORT_FAILURES = ['conflict', 'forbidden_or_mfa', 'rate_limit', 'state', 'invalid'] as const;
export type ReportFailure = typeof REPORT_FAILURES[number];
export type ReportResult = { ok: true } | { ok: false; code: ReportFailure };
export const REPORT_FAILURE_TEXT: Record<ReportFailure, string> = {
  conflict: 'Este caso mudou enquanto você decidia. Feche, confira de novo e repita.',
  forbidden_or_mfa: 'Sem permissão para esta decisão, ou o código do autenticador venceu. Feche e confirme o acesso.',
  rate_limit: 'Muitas ações em pouco tempo. Espere um minuto.',
  state: 'A publicação já está nessa situação ou foi apagada. Feche e atualize a fila.',
  invalid: 'O servidor não aceitou esta decisão. Feche e atualize a fila.',
};
export const REPORT_ACTIONS: Record<ReportAction, { label: string; detail: string; done: string }> = {
  hide: { label: 'Ocultar publicação', detail: 'A publicação deixa de aparecer para todos, inclusive para quem escreveu, e a denúncia é encerrada. Arquivo de turma deixa de aparecer só para os alunos. Nada é apagado, e você pode restaurar depois.', done: 'Publicação ocultada. A denúncia foi encerrada.' },
  restore: { label: 'Restaurar publicação', detail: 'A publicação volta a aparecer, a menos que a própria pessoa a tenha removido ou que a conta dela esteja pausada ou banida.', done: 'Publicação restaurada.' },
  close: { label: 'Encerrar sem ocultar', detail: 'A publicação continua como está. Uma nova denúncia abre o caso de novo.', done: 'Denúncia encerrada.' },
};
