import { BookFormatError } from "./bookFormats";
import { classifyFailure, looksPortuguese } from "@/src/domain/errors/failure";

/** Mensagem da falha de importação para a pessoa; usada ao importar um arquivo e em lote. */
export function friendlyImportError(error: unknown): string {
  if (!(error instanceof Error)) return "Não foi possível importar este arquivo.";
  if (error.name === "AbortError") return "Importação cancelada.";
  if (error instanceof BookFormatError) return error.message;
  // Erros com causa (Bitlab B6): falha técnica da plataforma (sem espaço, rede, arquivo sumido) vira causa e ação, sem o texto em inglês.
  const failure = classifyFailure(error, "Não foi possível importar este arquivo.");
  if (failure.kind !== "unknown" && !looksPortuguese(error.message)) return failure.message;
  if (/formato não suportado/i.test(error.message)) return error.message;
  if (/não (é|possui).*válid|inválid|corrompid|ZIP EPUB|META-INF|OPF|capítulos legíveis/i.test(error.message)) return `Arquivo inválido: ${error.message}`;
  if (/não encontrado|não foi possível ler|identificar|acess/i.test(error.message)) return `Arquivo inacessível: ${error.message}`;
  if (/armazenamento|biblioteca local|SQLite|IndexedDB|quota/i.test(error.message)) return `Erro de armazenamento: ${error.message}`;
  return failure.message;
}
