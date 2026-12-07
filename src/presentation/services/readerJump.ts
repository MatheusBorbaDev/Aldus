import { ReadingAnchor } from "@/src/domain/types/readingAnchor";

/**
 * "Ver no livro" (Estudo 2.0, fase 2, 07/12/2026). O trecho a abrir fica só na memória do app, por livro, até o leitor desse livro
 * terminar de abrir e de restaurar a posição salva; então ele vai uma vez até o trecho e o pedido some. Nada vai para o endereço
 * da página (o trecho do livro não aparece na barra nem no histórico do navegador) nem para o armazenamento.
 */
const pending = new Map<string, { anchor: ReadingAnchor; at: number }>();
/** Um pedido que o leitor não recebeu logo (o livro não abriu) expira: abrir o livro depois não pula para um trecho antigo. */
export const READER_JUMP_TTL_MS = 120_000;

export function requestReaderJump(bookId: string, anchor: ReadingAnchor, now = Date.now()): void {
  if (bookId) pending.set(bookId, { anchor, at: now });
}

/** Entrega e apaga o pedido do livro; `null` quando não há ou já expirou. */
export function takeReaderJump(bookId: string, now = Date.now()): ReadingAnchor | null {
  const request = pending.get(bookId) ?? null;
  pending.delete(bookId);
  return request && now - request.at >= 0 && now - request.at <= READER_JUMP_TTL_MS ? request.anchor : null;
}
