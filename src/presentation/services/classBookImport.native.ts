import * as FileSystem from "expo-file-system/legacy";
import { schoolClasses } from "@/src/data/schools/SchoolClassRepository";
import { newLibraryId } from "@/src/domain/entities/libraryId";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { appDependencies } from "@/src/presentation/services/dependencies";
export { classBookFileName } from "./classBookImport";
import { classBookFileName } from "./classBookImport";

/** Android (03/12/2026): baixa o arquivo da turma para o cache e importa; a cópia do cache some no fim, dê certo ou não. */
export async function importClassBook(path: string, title: string, signal: AbortSignal): Promise<LibraryBook> {
  if (!FileSystem.cacheDirectory) throw new Error("O armazenamento local não está disponível neste aparelho.");
  const name = classBookFileName(title, path), target = `${FileSystem.cacheDirectory}class-book-${newLibraryId()}-${name.replace(/\s+/g, "-")}`;
  try {
    const result = await FileSystem.downloadAsync(await schoolClasses.fileUrl(path), target);
    if (result.status < 200 || result.status >= 300) throw new Error("Não foi possível baixar o arquivo da turma.");
    if (signal.aborted) throw new Error("Cancelado.");
    return await appDependencies.localBookImporter.import({ uri: result.uri, name, mimeType: null, size: null }, { operationId: `class-book-${newLibraryId()}`, signal, onPhase: () => undefined });
  } finally {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
  }
}
