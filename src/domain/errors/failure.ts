/**
 * Erros com causa (plano Bitlab, Onda 2, B6; 10/12/2026). Uma classificação só para a interface: a falha técnica da plataforma
 * ("Failed to fetch", "QuotaExceededError", "JWT expired"...) vira uma frase em português com a causa e o que fazer, e diz se tentar
 * de novo faz sentido. Mensagens que o próprio Aldus escreveu (em português) passam como estão. Nada do erro original (pilha, corpo
 * da resposta, endereço) chega à tela.
 */
export type FailureKind = "network" | "auth" | "permission" | "storage" | "file" | "cancelled" | "unknown";

export interface FailureInfo {
  kind: FailureKind;
  /** Causa e próxima ação, em português. */
  message: string;
  /** Tentar de novo pode dar certo sem a pessoa mudar nada além de esperar ou reconectar. */
  retry: boolean;
}

const MESSAGES: Record<Exclude<FailureKind, "unknown">, string> = {
  network: "Sem conexão com o servidor. Confira a internet e tente de novo.",
  auth: "Sua sessão expirou. Entre de novo na conta e repita.",
  permission: "Sua conta não tem acesso a isto. Se acha que deveria ter, fale com o suporte.",
  storage: "O armazenamento do aparelho está cheio ou indisponível. Libere espaço e tente de novo.",
  file: "Não foi possível ler o arquivo. Confira se ele ainda existe e se abre em outro app.",
  cancelled: "Operação cancelada.",
};
const RETRY: Record<FailureKind, boolean> = { network: true, auth: false, permission: false, storage: true, file: false, cancelled: true, unknown: true };

interface ErrorShape { name?: unknown; message?: unknown; code?: unknown; status?: unknown; context?: { status?: unknown } | null }

function shape(error: unknown): ErrorShape {
  return error && typeof error === "object" ? error as ErrorShape : typeof error === "string" ? { message: error } : {};
}

/**
 * Frase escrita para a pessoa (do próprio Aldus), e não texto técnico da plataforma: sem palavras comuns do inglês técnico,
 * sem código, sem endereço. Acento conta como sinal forte de português.
 */
export function looksPortuguese(text: string): boolean {
  if (/[áàâãéêíóôõúç]/i.test(text)) return true;
  if (/https?:|[{}<>\[\]=_`]|\w\(|\b(the|is|are|was|not|of|to|in|at|an?|and|or|for|with|from|failed|fail|error|cannot|can't|could|undefined|null|unexpected|invalid|request|response|network|timeout|denied|permission|token|function|object|read|property|properties|status|code|position|json|fetch|file|text|english|disk|full|space|quota|exceeded|storage|connection|refused|reset|abort|aborted|operation|offline|server|database|locked|expired|session|jwt|forbidden|unauthorized|found|such|directory|open|write|load|unknown|internal)\b/i.test(text)) return false;
  if (/\b[a-z]+[A-Z][a-z]|\b[A-Z][a-z]+[A-Z][a-z]/.test(text)) return false; // camelCase: nome de código
  return /\p{L}/u.test(text);
}

function technicalKind(value: ErrorShape): Exclude<FailureKind, "unknown"> | null {
  const name = typeof value.name === "string" ? value.name : "";
  const message = typeof value.message === "string" ? value.message : "";
  const code = typeof value.code === "string" ? value.code : "";
  const status = typeof value.status === "number" ? value.status : typeof value.context?.status === "number" ? value.context.status : null;
  if (name === "AbortError") return "cancelled";
  if (name === "QuotaExceededError" || /QuotaExceeded|quota exceeded|ENOSPC|disk (is )?full|database or disk is full|SQLITE_FULL/i.test(message)) return "storage";
  if (["FunctionsFetchError", "AuthRetryableFetchError", "NetworkError"].includes(name)
    || /Failed to fetch|Network request failed|NetworkError|Load failed|network (error|timeout)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|timed? ?out/i.test(message)) return "network";
  if (status === 401 || /JWT expired|invalid JWT|session (not found|expired)|refresh token/i.test(message) || code === "PGRST301") return "auth";
  if (status === 403 || code === "42501" || /permission denied|row-level security|not authorized|forbidden/i.test(message)) return "permission";
  if (/ENOENT|no such file|EACCES|Failed to read|could not read file|file not found|NotReadableError|NotFoundError/i.test(`${name} ${message}`)) return "file";
  if (/IndexedDB|SQLite|SQLITE_|database is locked|InvalidStateError|TransactionInactiveError/i.test(`${name} ${message}`)) return "storage";
  return null;
}

/**
 * Classifica a falha. `fallback` é a frase do lugar ("Não foi possível salvar o grifo.") para o caso desconhecido sem texto em
 * português; quem chama conhece a operação, a classificação não inventa qual foi.
 */
export function classifyFailure(error: unknown, fallback = "Não foi possível concluir agora. Tente de novo."): FailureInfo {
  const value = shape(error), technical = technicalKind(value);
  const message = typeof value.message === "string" ? value.message.trim() : "";
  // A frase que o Aldus já escreveu para este caso (ex.: login recusado, com status 401) vale mais que a genérica do tipo.
  const own = !!message && message.length <= 400 && looksPortuguese(message);
  if (technical) return { kind: technical, message: own ? message : MESSAGES[technical], retry: RETRY[technical] };
  return { kind: "unknown", message: own ? message : fallback, retry: true };
}

/** A frase para a tela: atalho de `classifyFailure(error, fallback).message`, no lugar de `error instanceof Error ? error.message : fallback`. */
export function failureMessage(error: unknown, fallback?: string): string {
  return classifyFailure(error, fallback).message;
}
