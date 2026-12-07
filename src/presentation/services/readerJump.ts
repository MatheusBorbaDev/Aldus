import { ReadingAnchor } from "@/src/domain/types/readingAnchor";

/**
 * "Ver no livro" (Estudo 2.0, fase 2, 07/12/2026). O trecho a abrir fica só na memória do app, por livro, até o leitor desse livro
 * terminar de abrir e de restaurar a posição salva; então ele vai uma vez até o trecho e o pedido some. Nada vai para o endereço
 * da página (o trecho do livro não aparece na barra nem no histórico do navegador) nem para o armazenamento.
 */
const pending = new Map<string, ReadingAnchor>();

export function requestReaderJump(bookId: string, anchor: ReadingAnchor): void {
  if (bookId) pending.set(bookId, anchor);
}

/** Entrega e apaga o pedido do livro; `null` quando não há. */
export function takeReaderJump(bookId: string): ReadingAnchor | null {
  const anchor = pending.get(bookId) ?? null;
  pending.delete(bookId);
  return anchor;
}
