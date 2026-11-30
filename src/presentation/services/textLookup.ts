import type { LookupLanguage } from "@/src/domain/reader/textLookup";

export interface DeviceTranslator {
  isReady(source: LookupLanguage, target: LookupLanguage): Promise<boolean>;
  download(source: LookupLanguage, target: LookupLanguage): Promise<boolean>;
  translate(text: string, source: LookupLanguage, target: LookupLanguage): Promise<string>;
}

/** Site: não há tradução no aparelho; a tradução abre em outra aba. A versão do Android está em `textLookup.native.ts`. */
export const deviceTranslator: DeviceTranslator | null = null;

export async function isOnline(): Promise<boolean> {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** Sem espera antes de abrir: o navegador só libera a nova aba dentro do clique. O site de destino não recebe o endereço do livro. */
export async function openLookupPage(url: string): Promise<"opened" | "offline"> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  window.open(url, "_blank", "noopener,noreferrer");
  return "opened";
}
