import { csvField } from "@/src/domain/library/goodreadsCsv";
import type { DiaryDay } from "@/src/domain/reader/readingDiary";

/**
 * Tempo de leitura em planilha (14/12/2026; sobra do B2 do plano Bitlab): uma linha por dia e livro, do mais antigo ao mais novo, só com o
 * que o Aldus mediu. O tempo vai em h:mm:ss, que a planilha soma sem depender de vírgula ou ponto. Ponto e vírgula e a marca UTF-8 no
 * começo são o que o Excel em português abre direto em colunas e com acentos.
 */
export const READING_TIME_COLUMNS = ["Data", "Livro", "Autor", "Tempo de leitura", "Sessões"] as const;

const pad = (value: number) => String(value).padStart(2, "0");
export const clockTime = (seconds: number) => `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
const field = (value: string) => { const safe = csvField(value); return safe.includes(";") && !safe.startsWith('"') ? `"${safe}"` : safe; };

/** `authors`: só os conhecidos; sem autor, a coluna fica vazia. */
export function readingTimeCsv(days: readonly DiaryDay[], authors: ReadonlyMap<string, string>): string {
  const rows = [...days].sort((a, b) => a.day.localeCompare(b.day)).flatMap(day => day.books.map(book =>
    [day.day, book.title, authors.get(book.bookId) ?? "", clockTime(book.seconds), String(book.sessions)].map(field).join(";")));
  return "﻿" + [READING_TIME_COLUMNS.join(";"), ...rows].join("\r\n") + "\r\n";
}
