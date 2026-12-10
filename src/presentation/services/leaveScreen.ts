import { router } from "expo-router";

/**
 * Sai de uma tela de conta: volta, ou, sem histórico (site aberto direto no endereço), vai para a Conta (auditoria 08/12/2026, B35).
 * Antes `router.back()` sozinho não fazia nada no site sem histórico, e a tela ficava aberta.
 */
export function leaveToAccount(): void {
  if (router.canGoBack()) router.back(); else router.replace("/account" as never);
}
