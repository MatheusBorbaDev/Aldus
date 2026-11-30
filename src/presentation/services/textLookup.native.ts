import { Linking } from "react-native";
import AldusTranslate from "@/modules/aldus-translate/index";
import { NetworkStatusService } from "@/src/data/downloads/NetworkStatusService";
import type { DeviceTranslator } from "./textLookup";

/** Tradução no próprio aparelho; `null` num build sem o módulo (a tela então usa o navegador). */
export const deviceTranslator: DeviceTranslator | null = AldusTranslate;

const network = new NetworkStatusService();

/** `false` só quando o sistema informa falta de conexão; sem resposta, deixa o navegador mostrar o próprio erro. */
export async function isOnline(): Promise<boolean> {
  try { return await network.isConnected(); } catch { return true; }
}

export async function openLookupPage(url: string): Promise<"opened" | "offline"> {
  if (!(await isOnline())) return "offline";
  await Linking.openURL(url);
  return "opened";
}
