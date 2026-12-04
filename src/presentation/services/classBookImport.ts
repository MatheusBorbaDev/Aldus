import { schoolClasses } from "@/src/data/schools/SchoolClassRepository";
import { newLibraryId } from "@/src/domain/entities/libraryId";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { appDependencies } from "@/src/presentation/services/dependencies";

/** Nome do arquivo na biblioteca: o título da turma, sem caracteres que o sistema recusa. */
export function classBookFileName(title: string, path: string): string {
  const extension = path.toLowerCase().endsWith(".pdf") ? "pdf" : "epub";
  return `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Livro da turma"}.${extension}`;
}

/** Navegador (03/12/2026): baixa o arquivo da turma pelo endereço temporário e importa como qualquer arquivo escolhido. */
export async function importClassBook(path: string, title: string, signal: AbortSignal): Promise<LibraryBook> {
  const response = await fetch(await schoolClasses.fileUrl(path), { signal });
  if (!response.ok) throw new Error("Não foi possível baixar o arquivo da turma.");
  const blob = await response.blob(), name = classBookFileName(title, path), uri = URL.createObjectURL(blob);
  try {
    return await appDependencies.localBookImporter.import({ uri, name, mimeType: blob.type || null, size: blob.size, file: blob },
      { operationId: `class-book-${newLibraryId()}`, signal, onPhase: () => undefined });
  } finally { URL.revokeObjectURL(uri); }
}
