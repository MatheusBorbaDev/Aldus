import { requireOptionalNativeModule } from "expo-modules-core";

/** Tradução no aparelho (30/11/2026). Idiomas: "pt", "en" e "es". `translate` nunca baixa nada: só `download`, depois da confirmação. */
export interface AldusTranslateModule {
  isReady(source: string, target: string): Promise<boolean>;
  download(source: string, target: string): Promise<boolean>;
  translate(text: string, source: string, target: string): Promise<string>;
}

export default requireOptionalNativeModule<AldusTranslateModule>("AldusTranslate");
