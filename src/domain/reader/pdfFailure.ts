/**
 * PDF WEB 04 (01/12/2026; corrigido em 03/12): o pdf.js falha em inglês ("No password given", "Invalid PDF structure."). A pessoa vê
 * sempre uma frase em português que diz o que aconteceu e o que fazer. Desde 14/12/2026 o leitor
 * pergunta a senha (`PdfPasswordPrompt`); a frase de senha fica para quando não há a quem perguntar.
 */
export type PdfFailureKind = "password" | "damaged" | "missing" | "engine" | "other";

export function pdfFailureKind(failure: unknown): PdfFailureKind {
  const value = failure as { name?: unknown; message?: unknown } | null;
  const name = typeof value?.name === "string" ? value.name : "";
  const message = typeof value?.message === "string" ? value.message : typeof failure === "string" ? failure : "";
  // Android (M36): o pdf.js ainda vem da internet; sem ele, o problema não é o arquivo nem o aparelho.
  if (name === "PdfEngineMissing") return "engine";
  if (name === "PasswordException" || /\bpassword\b/i.test(message)) return "password";
  if (name === "InvalidPDFException" || /invalid pdf|pdf structure|bad xref|xref|corrupt|damaged/i.test(message)) return "damaged";
  if (name === "MissingPDFException" || /missing pdf|unexpected server response|file not found/i.test(message)) return "missing";
  return "other";
}

export const PDF_FAILURE_MESSAGES: Record<Exclude<PdfFailureKind, "other">, string> = {
  password: "Este PDF tem senha. Abra o livro no PDF Original e digite a senha.",
  damaged: "Este PDF está danificado ou incompleto. Baixe ou exporte o arquivo de novo e importe outra vez.",
  missing: "O arquivo deste PDF não foi encontrado. Importe o livro de novo.",
  engine: "Não foi possível baixar o leitor de PDF. No Android, o Aldus ainda precisa da internet para abrir PDFs: confira a conexão e tente de novo.",
};

/** Frase para mostrar. Mensagens do próprio Aldus (já em português) passam; o resto vira a frase genérica, nunca o inglês do pdf.js. */
export function pdfFailureMessage(failure: unknown, fallback: string): string {
  const kind = pdfFailureKind(failure);
  if (kind !== "other") return PDF_FAILURE_MESSAGES[kind];
  const message = typeof (failure as { message?: unknown } | null)?.message === "string" ? (failure as { message: string }).message : typeof failure === "string" ? failure : "";
  // Português do Aldus: tem acento ou palavras comuns da língua; texto técnico em inglês não aparece para a pessoa.
  return /[ãõçáéíóúâêô]|\b(não|este|arquivo|leitura)\b/i.test(message) ? message : fallback;
}
