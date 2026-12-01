import { requireOptionalNativeModule } from "expo-modules-core";

export interface NativeFolderFile { uri: string; name: string; path: string; size: number; modified: number }

/** Pastas escolhidas no seletor do Android, com acesso guardado só de leitura (30/11/2026). Sem permissão ampla de armazenamento. */
export interface AldusFoldersModule {
  /** `null` quando a pessoa fecha o seletor. */
  pickFolder(): Promise<{ uri: string; name: string } | null>;
  /** Erro com código ERR_FOLDER_ACCESS quando a pasta foi movida, apagada ou perdeu o acesso. */
  scanFolder(uri: string, suffixes: string[], operationId: number): Promise<{ files: NativeFolderFile[]; truncated: boolean; unreadable: number }>;
  /** Copia para o cache do app e devolve o SHA-256 e o tamanho lidos. O original nunca é alterado. */
  copyFile(uri: string, destination: string, operationId: number): Promise<{ hash: string; size: number }>;
  /** Nome e tipo de um `content://` recebido de outro app ("Abrir com"). Não lê o conteúdo. Ausente em instalações antigas. */
  describeFile?(uri: string): Promise<{ name: string | null; type: string | null }>;
  releaseFolder(uri: string): Promise<void>;
  cancelOperation(operationId: number): Promise<unknown>;
}

export default requireOptionalNativeModule<AldusFoldersModule>("AldusFolders");
