/** Situação de uma conta bloqueada, vista pela própria pessoa (29/11/2026): tipo, prazo e a mensagem escrita para ela. */
export interface AccountRestriction { kind: "paused" | "banned"; until: string | null; message: string }

/** null = sem restrição registrada; formato desconhecido é erro, nunca "conta liberada". */
export function parseAccountRestriction(value: unknown): AccountRestriction | null {
  if (value === null) return null;
  const data = value as Partial<AccountRestriction> | undefined;
  const until = data?.until ?? null;
  if (!data || (data.kind !== "paused" && data.kind !== "banned") || typeof data.message !== "string"
    || (until !== null && (typeof until !== "string" || !Number.isFinite(Date.parse(until))))) throw new Error("Situação da conta inválida.");
  return { kind: data.kind, until, message: data.message };
}

export function restrictionText(restriction: AccountRestriction | null): { title: string; detail: string } {
  if (!restriction) return { title: "Conta desativada", detail: "O acesso a esta conta está indisponível. Seus dados não foram apagados." };
  if (restriction.kind === "banned") return { title: "Conta banida", detail: "Esta conta não pode mais usar o Aldus." };
  if (!restriction.until) return { title: "Conta pausada", detail: "Sua conta está pausada por enquanto. Seus livros, notas e progresso continuam guardados." };
  const end = new Date(restriction.until).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return { title: "Conta pausada", detail: `Sua conta volta em ${end}, sem você precisar fazer nada. Seus livros, notas e progresso continuam guardados.` };
}
