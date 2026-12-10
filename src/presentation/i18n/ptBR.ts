import { featureLabels } from '@/src/domain/saas/planPresentation';

/** Presentation only. Never translate IDs, persisted values or authorization decisions. */
export const numberLabel = (value: number) => value.toLocaleString('pt-BR');
/** "1 flashcard", "0 flashcards", "-1 ponto", "2 pontos" (auditoria 08/12/2026, B41): singular só para 1 e -1. */
export const countLabel = (count: number, one: string, many: string) => `${numberLabel(count)} ${Math.abs(count) === 1 ? one : many}`;

/**
 * Resultado da importação de uma cópia (auditoria 08/12/2026, B18): plural certo. É uma confirmação, não um erro; quem mostra usa
 * a mensagem educada, não o alerta.
 */
export function backupImportResult(imported: number, skipped: number, one: string, many: string): string {
  return `${countLabel(imported, `${one} recuperado`, `${many} recuperados`)}; ${countLabel(skipped, "já existia e foi preservado", "já existiam e foram preservados")}.`;
}

/** Aviso do histórico de sessões cortado pelo limite do aparelho (auditoria 08/12/2026, B21). */
export function historyLimitNotice(since: number, limit: number): string {
  return `O aparelho guarda as ${numberLabel(limit)} sessões mais recentes: as contas começam em ${new Date(since).toLocaleDateString("pt-BR")}.`;
}

/** Aviso dos grifos que o leitor não conseguiu pôr no texto (auditoria 08/12/2026, B1): plural certo e só as partes que existem. */
export function highlightPlacementNotice(missing: number, ambiguous: number): string | null {
  const parts = [missing > 0 ? countLabel(missing, "grifo sem trecho", "grifos sem trecho") : null,
    ambiguous > 0 ? (missing > 0 ? countLabel(ambiguous, "ambíguo", "ambíguos") : countLabel(ambiguous, "grifo ambíguo", "grifos ambíguos")) : null].filter(Boolean);
  return parts.length ? `${parts.join(" e ")}. As notas continuam disponíveis; não foram reposicionadas.` : null;
}
export function planLabel(id: string, name?: string): string {
  return id === 'free' && (!name || name.toLowerCase() === 'free') ? 'Gratuito' : id === 'pro' && (!name || name.toLowerCase() === 'pro') ? 'Pro' : name || 'Plano adicional';
}
const terms: Record<string, string> = {
  OWNER: 'Proprietário', ADMIN: 'Administrador', active: 'Ativa', disabled: 'Desativada',
  trialing: 'Em avaliação concedida', expired: 'Expirada', revoked: 'Revogada',
  success: 'Concluída', denied: 'Negada', trusted_backend: 'Administração do Aldus',
  server_default: 'Atribuição automática', server_database: 'Servidor verificado',
  community_hide: 'Publicação ocultada', community_restore: 'Publicação restaurada', community_close: 'Denúncia encerrada',
  account_status: 'Situação da conta', account_pause: 'Conta pausada', account_ban: 'Conta banida',
  account_reactivate: 'Conta reativada', account_unban: 'Banimento desfeito', account_pause_ended: 'Fim automático da pausa',
  account_delete: 'Exclusão de conta autorizada', account_deleted: 'Conta excluída', benefit: 'Benefício Pro', entitlement: 'Permissão adicional',
  member: 'Associação administrativa', plan: 'Catálogo de planos', plan_proposal: 'Proposta de plano',
  setting: 'Configuração', setting_rollback: 'Restauração de configuração', bootstrap: 'Provisionamento inicial',
  'users.read': 'Consultar usuários', 'users.write': 'Gerenciar contas',
  'subscriptions.manage': 'Gerenciar benefícios e assinaturas', 'metrics.read': 'Consultar métricas',
  'audit.read': 'Consultar auditoria',
  'app.notice': 'Aviso do aplicativo', 'premium_future': 'Permissão premium futura',
  'app.public_name': 'Nome público do aplicativo', 'app.institutional_url': 'Endereço institucional',
  'app.policy_notice': 'Aviso de políticas', 'operation.maintenance_notice': 'Aviso de manutenção',
  'operation.supported_version': 'Versão mínima do APK', 'features.community_enabled': 'Disponibilidade da comunidade',
  'features.battle_enabled': 'Disponibilidade das batalhas', 'features.premium_enabled': 'Recursos premium',
  'features.experimental_enabled': 'Recursos experimentais',
};
export function termLabel(value: string | null | undefined): string {
  if (!value) return 'Indisponível';
  return terms[value] || featureLabels[value] || 'Recurso adicional';
}
export function dayLabel(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Data indisponível';
}
export function dateInputToIsoDay(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}
export function dateTimeInputFromIso(value:string):string {
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 const pad=(n:number)=>String(n).padStart(2,'0');
 return `${dayLabel(value)} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}
export function dateTimeInputToIso(value:string):string|null {
 const parts=/^(\d{2}\/\d{2}\/\d{4}) (\d{2}):(\d{2})$/.exec(value);
 if(!parts||Number(parts[2])>23||Number(parts[3])>59)return null;
 const day=dateInputToIsoDay(parts[1]);return day?`${day}T${parts[2]}:${parts[3]}:00.000Z`:null;
}
