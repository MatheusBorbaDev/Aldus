import { Share } from "react-native";
import AldusExport from "@/modules/aldus-export/index";

export async function copyInvite(text: string): Promise<void> {
  if (!AldusExport) throw new Error("Esta versão do app não copia. Use Compartilhar convite.");
  try {
    await AldusExport.copyText("Convite do clube", text);
  } catch (error) {
    throw new Error("Não foi possível copiar. Use Compartilhar convite.", { cause: error });
  }
}

/** Falso quando a pessoa fecha a tela de compartilhar. */
export async function shareInvite(text: string): Promise<boolean> {
  try {
    return (await Share.share({ message: text })).action !== Share.dismissedAction;
  } catch (error) {
    throw new Error("Não foi possível compartilhar. Use Copiar convite.", { cause: error });
  }
}
