import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";

/**
 * Senhas de PDF digitadas nesta sessão (14/12/2026). Ficam só na memória, por arquivo: nada é gravado nem enviado, e fechar o Aldus
 * ou trocar de conta esquece tudo. Servem para não pedir de novo ao trocar entre PDF Original e Leitura Livre.
 */
const remembered = new Map<string, string>();
libraryAccountScope.subscribe(() => remembered.clear());

export const pdfPasswords = {
  get: (uri: string): string | null => remembered.get(uri) ?? null,
  has: (uri: string): boolean => remembered.has(uri),
  remember: (uri: string, password: string): void => { remembered.set(uri, password); },
  forget: (uri: string): void => { remembered.delete(uri); },
};

export interface PdfPasswordRequest { incorrect: boolean; answer: (password: string) => void }

/**
 * O pdf.js pede a senha quantas vezes precisar, sempre com o documento à espera. A senha já digitada nesta sessão responde sozinha; se
 * ela não servir mais, é esquecida e a pessoa é perguntada.
 */
export function createPasswordGate(uri: string, ask: (request: PdfPasswordRequest) => void) {
  let silent = false;
  return (answer: (password: string) => void, incorrect: boolean): void => {
    const known = pdfPasswords.get(uri);
    if (!incorrect && known !== null) { silent = true; answer(known); return; }
    if (incorrect) pdfPasswords.forget(uri);
    // A senha lembrada foi recusada: para a pessoa é a primeira pergunta, não um erro dela.
    const ownMistake = incorrect && !silent;
    silent = false;
    ask({ incorrect: ownMistake, answer: password => { pdfPasswords.remember(uri, password); answer(password); } });
  };
}
