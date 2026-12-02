/**
 * Configurações do painel que valem no app (pedido do dono, 02/12/2026): aviso de manutenção, versão mínima do APK (só um aviso),
 * aviso de política e Comunidade ligada/desligada. Chegam por `aldus_public_settings`, que só lê essas quatro chaves.
 * Sem resposta do servidor vale a última recebida; sem nenhuma, o padrão (sem avisos e Comunidade ligada).
 */

export interface PublicSettings {
  maintenanceNotice: string;
  /** Número do APK (o "21" do v21); vazio quando não há mínimo. */
  supportedBuild: number | null;
  policyNotice: string;
  communityEnabled: boolean;
}

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = { maintenanceNotice: "", supportedBuild: null, policyNotice: "", communityEnabled: true };

const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 2000) : "");

/** Lê a resposta do servidor (ou a cópia guardada). `null` quando não é um objeto; campos estranhos viram o padrão. */
export function readPublicSettings(raw: unknown): PublicSettings | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const build = text(value.supportedVersion);
  return {
    maintenanceNotice: text(value.maintenanceNotice),
    supportedBuild: /^[1-9]\d{0,5}$/.test(build) ? Number(build) : null,
    policyNotice: text(value.policyNotice),
    // Só um "false" explícito desliga: um valor estranho nunca esconde a Comunidade de todo mundo.
    communityEnabled: value.communityEnabled !== false,
  };
}

/** Número do APK instalado, ou `null` no site e quando não se sabe: aí o aviso de atualização nunca aparece. */
export function installedBuild(platform: string, nativeBuild: string | null | undefined): number | null {
  if (platform !== "android" || !nativeBuild || !/^\d{1,6}$/.test(nativeBuild)) return null;
  return Number(nativeBuild);
}

export const needsUpdate = (installed: number | null, settings: PublicSettings) =>
  installed !== null && settings.supportedBuild !== null && installed < settings.supportedBuild;

export type PublicNotice = { kind: "maintenance" | "update" | "policy"; text: string };

/** Os avisos a mostrar, do mais urgente ao menos. O de política some depois de fechado, até o texto mudar. */
export function publicNotices(settings: PublicSettings, installed: number | null, dismissedPolicy: string | null): PublicNotice[] {
  const notices: PublicNotice[] = [];
  if (settings.maintenanceNotice) notices.push({ kind: "maintenance", text: settings.maintenanceNotice });
  if (needsUpdate(installed, settings)) notices.push({ kind: "update", text: "Há uma versão mais nova do Aldus. Atualize o aplicativo para continuar recebendo as correções." });
  if (settings.policyNotice && settings.policyNotice !== dismissedPolicy) notices.push({ kind: "policy", text: settings.policyNotice });
  return notices;
}
