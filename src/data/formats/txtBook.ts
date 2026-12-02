import { decodeText } from "./bytes";
import { BookContent, BookSection, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { escapeText } from "./markup";
import { HyphenWords } from "@/src/data/local/pdfReflowLayout";

const NUMBERED = /^(?:cap[ií]tulo|cap\.|chapter|parte|part|livro|book|canto|ato)\s+(?:\d+|[ivxlcdm]+|um|dois|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|one|two|three|four|five|six|seven|eight|nine|ten)(?:[\s.:)\-–—].{0,70})?$/i;
const NAMED = /^(?:pr[óo]logo|ep[íi]logo|pref[áa]cio|posf[áa]cio|introdu[çc][ãa]o|conclus[ãa]o|ap[êe]ndice|prologue|epilogue|preface|introduction)\s*[.:]?$/i;
const isHeading = (line: string) => line.length <= 90 && (NUMBERED.test(line) || NAMED.test(line));

/**
 * Texto de um parágrafo, com a tipografia que o TXT só escreve em ASCII (revisão de 02/12/2026, pedido do dono): "--" vira travessão
 * e _palavras_ entre sublinhados viram itálico, como nos acervos de domínio público. Traços maiores ("---") ficam como estão.
 */
function paragraphHtml(text: string): string {
  return escapeText(text)
    .replace(/(?<!-)--(?!-)/g, "—")
    .replace(/(^|[\s(\[“"‘'«—–-])_(?=[^\s_])([^_]*?[^\s_])_(?=$|[\s.,;:!?)\]”"’'»—–-])/gu, "$1<em>$2</em>");
}

/** Linhas de largura fixa juntadas num parágrafo. A palavra partida no fim da linha ("corre-" + "dores") volta a ser uma só. */
function joinLines(lines: readonly string[], words: HyphenWords): string {
  let out = "";
  for (const line of lines) {
    if (!out) { out = line; continue; }
    // Hífen colado a uma letra, seguido de minúscula: a quebra foi dentro da palavra. Fica sem o hífen só se o livro escreve a
    // palavra inteira sem ele ("corredores"); "guarda-" + "chuva" e "disse-" + "lhe" mantêm.
    if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) out = (words.drops(out, line) ? out.slice(0, -1) : out) + line;
    else out += " " + line;
  }
  return out;
}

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
  const words = new HyphenWords();
  if (wrapped) for (const line of lines) words.add(line);

  const sections: BookSection[] = [];
  let body: string[] = [`<h1>${escapeText(title)}</h1>`], hasText = false;
  let group: string[] = [];
  const flushGroup = () => {
    if (!group.length) return;
    const trimmed = group.map(line => line.trim());
    group = [];
    hasText = true;
    const verse = trimmed.length > 1 && trimmed.every(line => line.length <= (wrapped ? median * 0.8 : 60)) && (wrapped || median <= 60);
    if (verse) body.push(`<p>${trimmed.map(paragraphHtml).join("<br/>")}</p>`);
    else if (wrapped) body.push(`<p>${paragraphHtml(joinLines(trimmed, words))}</p>`);
    else for (const paragraph of trimmed) body.push(`<p>${paragraphHtml(paragraph)}</p>`);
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
