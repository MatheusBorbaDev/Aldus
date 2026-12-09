/**
 * Aba do site aberta antes de uma publicação (auditoria 08/12/2026, M35). A versão nova não tem mais os arquivos sob demanda da
 * antiga (pdf.js, conversor de livros, worker do PDF): a carga falha até a página ser recarregada. Depois de uma falha dessas, o Aldus
 * compara o script de entrada desta página com o da versão publicada; só quando os dois são conhecidos e diferentes a falha vira o
 * aviso para recarregar (decisão do dono, 09/12). Sem internet ou sem resposta, segue a falha original: nada de afirmar uma
 * atualização sem prova. No Android tudo vem no pacote do app e a página não tem script de entrada, então nada muda.
 */

export const APP_UPDATED_MESSAGE = "O Aldus foi atualizado. Recarregue a página para abrir este arquivo.";

export class AppUpdatedError extends Error {
  readonly code = "APP_UPDATED";

  constructor() {
    super(APP_UPDATED_MESSAGE);
    this.name = "AppUpdatedError";
  }
}

export function isAppUpdated(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "APP_UPDATED";
}

/** Texto que pede para recarregar; o aviso pode vir no fim de outra frase (ex.: a volta ao PDF Original). */
export function needsReload(message: string | null | undefined): boolean {
  return !!message && message.includes(APP_UPDATED_MESSAGE);
}

const ENTRY_SCRIPT = /\/_expo\/static\/js\/web\/entry-[A-Za-z0-9_-]+\.js/;

/** Script de entrada do Expo num HTML do site; o nome muda quando uma publicação muda o código. */
export function entryScriptOf(html: string): string | null {
  return ENTRY_SCRIPT.exec(html)?.[0] ?? null;
}

function pageEntry(): string | null {
  if (typeof document === "undefined") return null;
  return entryScriptOf(document.querySelector('script[src*="/_expo/static/js/web/entry-"]')?.getAttribute("src") ?? "");
}

/** Entrada da versão publicada, lida do HTML do app sem cache; `null` quando não dá para saber. */
async function deployedEntry(timeoutMs: number): Promise<string | null> {
  if (typeof fetch !== "function") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("/app", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
    return response.ok ? entryScriptOf(await response.text()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Depois de uma falha ao carregar uma parte do site: `AppUpdatedError` quando esta página é de uma versão anterior à publicada;
 * senão, a própria falha. Nunca rejeita.
 */
export async function explainLoadFailure(error: unknown, { timeoutMs = 4000 }: { timeoutMs?: number } = {}): Promise<unknown> {
  try {
    const current = pageEntry();
    if (!current) return error;
    const deployed = await deployedEntry(timeoutMs);
    return deployed && deployed !== current ? new AppUpdatedError() : error;
  } catch {
    return error;
  }
}

/**
 * Rejeita quando o worker não carrega (ou falha). Sem isso o pdf.js espera para sempre por um worker que não existe; numa aba
 * desatualizada, rejeita com `AppUpdatedError`.
 */
export function workerFailure(worker: Pick<EventTarget, "addEventListener">, message: string): Promise<never> {
  return new Promise<never>((_, reject) => {
    worker.addEventListener("error", () => { void explainLoadFailure(new Error(message)).then(reject); }, { once: true });
  });
}

export function reloadPage(): void {
  globalThis.location?.reload();
}
