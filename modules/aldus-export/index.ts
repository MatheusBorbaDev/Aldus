import { requireOptionalNativeModule } from "expo-modules-core";

/** Salvar no lugar escolhido (tela do Android, sem permissão de armazenamento) e copiar texto (30/11/2026). */
export interface AldusExportModule {
  /** `source` precisa estar no cache do app. Falso quando a pessoa fecha a tela sem salvar. */
  saveFile(source: string, name: string, mimeType: string): Promise<boolean>;
  copyText(label: string, text: string): Promise<void>;
}

export default requireOptionalNativeModule<AldusExportModule>("AldusExport");
