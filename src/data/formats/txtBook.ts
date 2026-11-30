import { decodeText } from "./bytes";
import { BookContent, BookSection, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { escapeText } from "./markup";

const NUMBERED = /^(?:cap[ií]tulo|cap\.|chapter|parte|part|livro|book|canto|ato)\s+(?:\d+|[ivxlcdm]+|um|dois|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|one|two|three|four|five|six|seven|eight|nine|ten)(?:[\s.:)\-–—].{0,70})?$/i;
const NAMED = /^(?:pr[óo]logo|ep[íi]logo|pref[áa]cio|posf[áa]cio|introdu[çc][ãa]o|conclus[ãa]o|ap[êe]ndice|prologue|epilogue|preface|introduction)\s*[.:]?$/i;
const isHeading = (line: string) => line.length <= 90 && (NUMBERED.test(line) || NAMED.test(line));

/**
 * TXT → capítulos. Arquivos com as linhas quebradas numa largura fixa (comuns em acervos de domínio público) têm as linhas juntadas;
 * versos, que são curtos, mantêm as quebras. Nos demais, cada linha é um parágrafo. Só vira capítulo o que está escrito como título
 * de capítulo; sem nenhum, o livro é um capítulo só.
 */
export function txtBook(bytes: Uint8Array, fileName: string): BookContent {
  const title = titleFromFile(fileName);
  const lines = decodeText(bytes).replace(/\r\n?|[\u0085\u2028]/g, "\n").replace(/[\f\u2029]/g, "\n\n").split("\n").map(line => line.replace(/\s+$/, ""));
  const lengths = lines.map(line => line.trim().length).filter(Boolean).sort((a, b) => a - b);
  const median = lengths[lengths.length >> 1] ?? 0, longest = lengths[Math.floor(lengths.length * 0.97)] ?? 0;
  const wrapped = lengths.length >= 4 && median >= 45 && longest <= 100;
  const indented = lines.filter(line => /^(?:\t| {2,})\S/.test(line)).length;
  // Recuo só marca parágrafo quando é a exceção; um arquivo todo recuado é só margem.
  const indentStarts = indented > 0 && indented < lengths.length / 2;

  const sections: BookSection[] = [];
  let body: string[] = [`<h1>${escapeText(title)}</h1>`], hasText = false;
  let group: string[] = [];
  const flushGroup = () => {
    if (!group.length) return;
    const trimmed = group.map(line => line.trim());
    group = [];
    hasText = true;
    const verse = trimmed.length > 1 && trimmed.every(line => line.length <= (wrapped ? median * 0.8 : 60)) && (wrapped || median <= 60);
    if (wrapped || verse) body.push(`<p>${trimmed.map(escapeText).join(verse ? "<br/>" : " ")}</p>`);
    else for (const paragraph of trimmed) body.push(`<p>${escapeText(paragraph)}</p>`);
  };
  const flushSection = () => {
    flushGroup();
    if (hasText || body.length > 1) sections.push({ html: body.join("\n") });
  };
  lines.forEach((line, index) => {
    const text = line.trim();
    if (!text) { flushGroup(); return; }
    const alone = !wrapped || (!lines[index - 1]?.trim() && !lines[index + 1]?.trim());
    if (alone && isHeading(text)) {
      flushSection();
      body = [`<h1>${escapeText(text)}</h1>`];
      // O título do arquivo sozinho não vira um capítulo vazio; um título de parte, sim.
      hasText = true;
      return;
    }
    // Sem largura fixa, cada linha é um parágrafo, salvo estrofes (linhas curtas agrupadas).
    if (group.length && (wrapped ? indentStarts && /^(?:\t| {2,})\S/.test(line) : median > 60)) flushGroup();
    group.push(line);
  });
  flushSection();
  return { title, author: UNKNOWN_AUTHOR, sections, resources: [] };
}
