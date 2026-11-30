/** Copiar e compartilhar o convite. Navegador; o Android usa `invite.native.ts`. Toda falha é dita: nenhum toque fica sem resposta. */
export async function copyInvite(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    throw new Error("O navegador não permitiu copiar. Selecione o código e copie.", { cause: error });
  }
}

/** Falso quando a pessoa fecha a tela de compartilhar. */
export async function shareInvite(text: string): Promise<boolean> {
  if (typeof navigator.share !== "function") throw new Error("Este navegador não compartilha. Use Copiar convite.");
  try {
    await navigator.share({ text });
    return true;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === "AbortError") return false;
    throw new Error("Não foi possível compartilhar. Use Copiar convite.", { cause: error });
  }
}
