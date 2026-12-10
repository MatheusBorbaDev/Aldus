/**
 * Diagnóstico para o suporte (plano Bitlab, Onda 2, B5; 10/12/2026). Junta o que o suporte pergunta (versão, aparelho, conta, estado
 * da sincronização, espaço, permissões) num texto para copiar. NÃO INVENTAR DADOS: o que o aparelho não informou sai "indisponível".
 * Privacidade: nunca e-mail, nome, token ou id inteiro da conta; o texto final ainda passa por `scrubReport`, por garantia.
 */
export type PermissionState = "granted" | "denied" | "undetermined" | "unsupported";

export interface DiagnosticInput {
  now: Date;
  app: { version: string; build: string; revision: string | null };
  device: { platform: string; osVersion: string | null; browser: string | null };
  online: boolean | null;
  account: { signedIn: boolean; userId: string | null; plan: string | null };
  sync: { running: boolean; pending: number; conflicts: number; lastSync: number | null; error: string | null } | null;
  storage: { freeBytes: number | null; usedBytes: number | null; quotaBytes: number | null };
  notifications: PermissionState | null;
  flags: Record<string, boolean>;
}

export interface DiagnosticLine { section: string; label: string; value: string }

const UNAVAILABLE = "indisponível";

/** "…a1b2": só os quatro últimos caracteres do id, para o suporte achar a conta sem o id inteiro circular. */
export function maskAccountId(id: string | null): string {
  const clean = (id ?? "").replace(/[^0-9a-z]/gi, "");
  return clean.length >= 8 ? `…${clean.slice(-4).toLowerCase()}` : UNAVAILABLE;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return UNAVAILABLE;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: unit ? 1 : 0 })} ${units[unit]}`;
}

function when(timestamp: number | null): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return "nunca neste aparelho";
  return new Date(timestamp).toLocaleString("pt-BR");
}

const PERMISSION: Record<PermissionState, string> = { granted: "permitidas", denied: "negadas", undetermined: "ainda não pedidas", unsupported: "não disponíveis aqui" };

export function diagnosticLines(input: DiagnosticInput): DiagnosticLine[] {
  const lines: DiagnosticLine[] = [];
  const add = (section: string, label: string, value: string) => lines.push({ section, label, value });
  add("Aplicativo", "Versão", input.app.version || UNAVAILABLE);
  add("Aplicativo", "Build", input.app.build || UNAVAILABLE);
  add("Aplicativo", "Código", input.app.revision ?? UNAVAILABLE);
  add("Aparelho", "Plataforma", input.device.platform || UNAVAILABLE);
  add("Aparelho", "Sistema", input.device.osVersion ?? UNAVAILABLE);
  if (input.device.platform === "web") add("Aparelho", "Navegador", input.device.browser ?? UNAVAILABLE);
  add("Aparelho", "Internet", input.online === null ? UNAVAILABLE : input.online ? "conectado" : "sem conexão");
  add("Conta", "Situação", input.account.signedIn ? "conectada" : "sem conta conectada");
  if (input.account.signedIn) {
    add("Conta", "Identificação", maskAccountId(input.account.userId));
    add("Conta", "Plano", input.account.plan ?? UNAVAILABLE);
  }
  if (input.sync) {
    add("Sincronização", "Estado", input.sync.running ? "sincronizando" : input.sync.error ? "com erro" : input.sync.pending ? "com pendências" : "em dia");
    add("Sincronização", "Última", when(input.sync.lastSync));
    add("Sincronização", "Operações pendentes", String(input.sync.pending));
    add("Sincronização", "Conflitos", String(input.sync.conflicts));
    if (input.sync.error) add("Sincronização", "Último erro", input.sync.error);
  } else add("Sincronização", "Estado", input.account.signedIn ? UNAVAILABLE : "desligada sem conta");
  add("Armazenamento", "Livre", formatBytes(input.storage.freeBytes));
  if (input.storage.usedBytes !== null)
    add("Armazenamento", "Usado pelo Aldus", input.storage.quotaBytes !== null ? `${formatBytes(input.storage.usedBytes)} de ${formatBytes(input.storage.quotaBytes)}` : formatBytes(input.storage.usedBytes));
  add("Permissões", "Notificações", input.notifications ? PERMISSION[input.notifications] : UNAVAILABLE);
  const flags = Object.entries(input.flags).sort(([a], [b]) => a.localeCompare(b));
  for (const [name, on] of flags) add("Recursos", name, on ? "ligado" : "desligado");
  return lines;
}

/** Tira do texto qualquer e-mail, token (JWT, chave longa) ou id inteiro que tenha escapado, por exemplo dentro de uma mensagem de erro. */
export function scrubReport(text: string): string {
  return text
    .replace(/[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}/gi, "[e-mail removido]")
    .replace(/\beyJ[\w-]{8,}(\.[\w-]+){0,2}/g, "[token removido]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id removido]")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, "[chave removida]");
}

export function diagnosticReportText(input: DiagnosticInput): string {
  const out: string[] = ["Diagnóstico do Aldus", `Gerado em ${input.now.toLocaleString("pt-BR")}`];
  let section = "";
  for (const line of diagnosticLines(input)) {
    if (line.section !== section) { section = line.section; out.push("", section); }
    out.push(`- ${line.label}: ${line.value}`);
  }
  out.push("", "Sem e-mail, nome, senha ou conteúdo dos seus livros.");
  return scrubReport(out.join("\n"));
}
