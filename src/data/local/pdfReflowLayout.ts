/**
 * Leitura da página de um PDF para a Leitura Livre, comum ao site e ao Android: colunas, linhas, números elevados, notas de rodapé, cabeçalhos
 * repetidos e fim de parágrafo. Regra principal: na dúvida, o texto fica. Conferido bloco a bloco em `scripts/test-pdf-reflow-precision.cjs`.
 */
import type { PdfReflowImage, PdfReflowPageData, PdfReflowTextItem, PdfTextStyle } from "@/src/domain/types/pdfReader";

export type LayoutItem = PdfReflowTextItem & { fontSize: number };

/** Medidas do trecho da página (a página toda ou uma coluna) a que a linha pertence. Justificado: quase todas as linhas chegam à borda. */
export interface LineRegion { left: number; right: number; leading: number; justified: boolean }

export interface VisualLine {
  pageNumber: number;
  pageHeight: number;
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  pageLeft: number;
  region: LineRegion;
  /** Largura da primeira palavra: se ela caberia na linha de cima, a quebra foi de propósito. */
  firstWord: number;
  /** Linha com espaços bem largos entre as partes, como a de uma tabela. */
  tabular: boolean;
  note: boolean;
  /** Estilo de cada letra, sem contar espaços: 0 comum, 1 negrito, 2 itálico, 3 os dois. Vazio quando a linha não tem nenhum. */
  styles: string;
}

const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const SENTENCE_END = /[.!?…:;]["”’»')\]]*[⁰¹²³⁴⁵⁶⁷⁸⁹]*$/u;
const OPENER = /^["“«‘'([]*[\p{Lu}\p{N}—–•▪‣◦●■]/u;
const LIST_MARK = /^(?:[•▪‣◦●■]|[—–-]\s|\(?\d{1,3}[.)]\s|\(?[a-z][.)]\s)/u;
const LEADER_END = /[.·…]{3,}\s*\d{1,4}$/u;
export const MARGIN = 0.12;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((first, second) => first - second);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Tamanho de letra com mais texto. */
export function bodyFont(lines: Array<Pick<VisualLine, "text" | "fontSize">>): number {
  const weight = new Map<number, number>();
  for (const line of lines) { const size = Math.round(line.fontSize * 2) / 2; weight.set(size, (weight.get(size) ?? 0) + line.text.length); }
  return [...weight].reduce((best, entry) => (entry[1] > best[1] ? entry : best), [0, 0])[0];
}

const right = (item: LayoutItem) => item.x + item.width;

function rowsOf(items: LayoutItem[]): LayoutItem[][] {
  const rows: Array<{ y: number; items: LayoutItem[] }> = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    // As linhas vêm de cima para baixo: basta olhar as últimas.
    let row: { y: number; items: LayoutItem[] } | undefined;
    for (let at = rows.length - 1; at >= 0 && at >= rows.length - 4 && !row; at -= 1) if (Math.abs(rows[at].y - item.y) <= Math.max(2, item.fontSize * 0.16)) row = rows[at];
    if (row) row.items.push(item); else rows.push({ y: item.y, items: [item] });
  }
  return rows.map(row => row.items.sort((a, b) => a.x - b.x));
}

/**
 * Divide a página em trechos na ordem de leitura. Só separa colunas quando várias linhas seguidas deixam a mesma faixa vazia e os dois lados têm
 * frases. Os lados de uma tabela ou de uma lista têm poucas letras e continuam linha por linha. `known` guarda onde as colunas das páginas
 * anteriores começam: na última página, bastam uma ou duas linhas no mesmo lugar.
 */
export function readingRegions(items: LayoutItem[], known: number[] = [], depth = 0): LayoutItem[][] {
  const filled = items.filter(item => item.text.trim().length > 0);
  if (depth > 4 || filled.length < (known.length ? 3 : 8)) return items.length ? [items] : [];
  const rows = rowsOf(filled), size = median(filled.map(item => item.fontSize)), gutter = Math.max(8, size * 0.8);
  const start = Math.min(...filled.map(item => item.x)), end = Math.max(...filled.map(right)), starts = new Map<number, { x: number; count: number }>();
  for (const row of rows) row.forEach((item, at) => {
    if (item.x < start + (end - start) * 0.15 || (at > 0 && item.x - right(row[at - 1]) < gutter)) return;
    const key = Math.round(item.x / 2), found = starts.get(key) ?? starts.get(key - 1) ?? starts.get(key + 1);
    if (found) { found.count += 1; found.x = Math.min(found.x, item.x); } else starts.set(key, { x: item.x, count: 1 });
  });
  let best: { from: number; to: number; x: number; score: number } | null = null;
  const usual = (x: number) => known.some(other => Math.abs(other - x) <= 3);
  const candidates = [...starts.values()].filter(({ x, count }) => count >= 3 || usual(x)).sort((a, b) => Number(usual(b.x)) - Number(usual(a.x)) || b.count - a.count).slice(0, 8);
  for (const { x } of candidates) {
    const crosses = rows.map(row => row.some(item => item.x < x - 1 && right(item) > x - gutter + 1));
    for (let from = 0; from < rows.length;) {
      if (crosses[from]) { from += 1; continue; }
      let to = from; while (to < rows.length && !crosses[to]) to += 1;
      const sides = [rows.slice(from, to).map(row => row.filter(item => item.x < x - 1)), rows.slice(from, to).map(row => row.filter(item => item.x >= x - 1))].map(side => side.filter(row => row.length > 0));
      const prose = sides.every(side => side.length >= 4 && median(side.map(row => row.reduce((sum, item) => sum + item.text.trim().length, 0))) >= 14);
      if (prose || (usual(x) && sides[0].length >= 3 && sides[1].length >= 1)) {
        const [a, b] = sides.map(side => ({ top: side[0][0].y, bottom: side[side.length - 1][0].y }));
        const shared = Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom), smaller = Math.min(a.top - a.bottom, b.top - b.bottom), score = sides[0].length + sides[1].length;
        // Com a mesma quantidade de linhas, a primeira divisão é a da esquerda; as outras colunas saem da parte da direita.
        if (shared >= smaller * 0.5 && (!best || score > best.score || (score === best.score && x < best.x))) best = { from, to, x, score };
      }
      from = to;
    }
  }
  if (!best) return [items];
  // As colunas costumam ter a mesma largura: a próxima começa à mesma distância, mesmo com poucas linhas.
  for (const place of [best.x, best.x + (best.x - start)]) if (place < end && !usual(place)) known.push(place);
  const { from, to, x } = best, top = from > 0 ? rows[from - 1][0].y : Infinity, bottom = to < rows.length ? rows[to][0].y : -Infinity;
  const above = items.filter(item => item.y >= top - 2), below = items.filter(item => item.y <= bottom + 2 && item.y < top - 2);
  const inside = items.filter(item => item.y < top - 2 && item.y > bottom + 2);
  return [above, inside.filter(item => item.x < x - gutter || (item.x < x - 1 && item.text.trim())), inside.filter(item => item.x >= x - 1), below]
    .flatMap(part => readingRegions(part, known, depth + 1));
}

/** Junta à linha principal os números e letras menores, acima ou abaixo dela (notas, "m²"), que ficam encostados no texto. */
function attachRaised(rows: LayoutItem[][]): LayoutItem[][] {
  const sizes = rows.map(row => median(row.map(item => item.fontSize)));
  const moved = new Map<number, LayoutItem[]>(), kept = rows.map(row => [...row]);
  rows.forEach((row, at) => {
    for (const item of row) {
      if (!item.text.trim() || item.text.trim().length > 4) continue;
      for (const near of [at + 1, at - 1]) {
        const main = rows[near], size = sizes[near];
        if (!main || item.fontSize > size * 0.8) continue;
        const rise = item.y - main[0].y;
        const touches = main.some(other => Math.abs(item.x - right(other)) <= size * 0.4 || Math.abs(other.x - right(item)) <= size * 0.4);
        if (rise < -size * 0.35 || rise > size * 0.65 || !touches) continue;
        const raised = rise > size * 0.15 && /^\d+$/.test(item.text.trim()) ? item.text.replace(/\d/g, digit => SUPERSCRIPT[Number(digit)]) : item.text;
        moved.set(near, [...(moved.get(near) ?? []), { ...item, text: raised, y: main[0].y }]);
        kept[at] = kept[at].filter(other => other !== item);
        break;
      }
    }
  });
  return kept.map((row, at) => [...row, ...(moved.get(at) ?? [])].sort((a, b) => a.x - b.x)).filter(row => row.some(item => item.text.trim()));
}

/** Quantidade de letras e sinais, sem os espaços: só eles guardam o estilo, porque a montagem só muda espaços. */
export const inkLength = (text: string): number => text.replace(/\s/gu, "").length;

function styleCodes(row: LayoutItem[], text: string): string {
  if (!row.some(item => item.bold || item.italic)) return "";
  const codes = row.map(item => String((item.bold ? 1 : 0) + (item.italic ? 2 : 0)).repeat(inkLength(item.text))).join("");
  // Se a conta não fechar, o texto fica sem estilo: nunca com o estilo na letra errada.
  return codes.length === inkLength(text) && /[1-3]/.test(codes) ? codes : "";
}

/** Trechos com estilo. O espaço entre duas letras do mesmo estilo também faz parte. `keep` limita os estilos: 2 deixa só o itálico. */
export function styleRanges(text: string, codes: string, keep = 3): PdfTextStyle[] | undefined {
  if (!codes || codes.length !== inkLength(text)) return undefined;
  const ranges: PdfTextStyle[] = [];
  let ink = 0, style = 0, start = 0, end = 0;
  const close = () => { if (style) ranges.push({ start, end, ...(style & 1 ? { bold: true } : {}), ...(style & 2 ? { italic: true } : {}) }); };
  for (let at = 0; at < text.length; at += 1) {
    if (/\s/u.test(text[at])) continue;
    const next = Number(codes[ink++]) & keep;
    if (next !== style) { close(); style = next; start = at; }
    end = at + 1;
  }
  close();
  return ranges.length ? ranges : undefined;
}

/** Linhas da página, na ordem de leitura. `columns` passa de uma página para a outra. */
export function readPageLines(page: PdfReflowPageData, reconstruct: (items: LayoutItem[]) => string, columns: number[] = []): VisualLine[] {
  const items: LayoutItem[] = page.textItems.map(item => ({ ...item, fontSize: Math.max(6, item.height || 12) }));
  const lines = readingRegions(items, columns).flatMap(part => {
    const region: LineRegion = { left: 0, right: 0, leading: 0, justified: false };
    const built = attachRaised(rowsOf(part)).map((row): VisualLine => {
      const filled = row.filter(item => item.text.trim()), text = reconstruct(row), fontSize = median(filled.map(item => item.fontSize)), x = filled[0].x;
      const width = Math.max(...filled.map(right)) - x, word = text.trim().split(/\s/u)[0] ?? "";
      const tabular = filled.some((item, at) => at > 0 && item.x - right(filled[at - 1]) > fontSize * 2);
      return { pageNumber: page.pageNumber, pageHeight: page.pageHeight, text, x, y: median(filled.map(item => item.y)), width, fontSize, pageLeft: 0, region, firstWord: width * Math.min(1, word.length / Math.max(1, text.trim().length)), tabular, note: false, styles: styleCodes(row, text) };
    });
    const size = bodyFont(built), body = built.filter(line => Math.abs(line.fontSize - size) <= size * 0.1 && line.text.trim().length > 1);
    const edges = body.map(line => line.x + line.width).sort((a, b) => b - a), lefts = body.map(line => line.x).sort((a, b) => a - b);
    const gaps = body.slice(1).map((line, at) => body[at].y - line.y).filter(gap => gap > size * 0.7 && gap <= size * 2.6).sort((a, b) => a - b);
    region.left = lefts.find(x => lefts.filter(other => Math.abs(other - x) <= 2).length >= 2) ?? lefts[0] ?? 0;
    // Uma linha que passa da borda não muda a borda, quando há linhas suficientes para saber.
    region.right = edges[edges.length > 12 ? 1 : 0] ?? 0;
    region.leading = gaps.length ? gaps[Math.floor(gaps.length / 4)] : size * 1.3;
    region.justified = edges.length >= 5 && edges.filter(edge => region.right - edge <= 2).length >= edges.length * 0.6;
    for (const line of built) line.pageLeft = region.left;
    return built;
  });
  markNotes(lines, page.pageHeight);
  return lines;
}

/**
 * Notas: as últimas linhas de cada trecho, com letra menor que a do texto da página e na parte de baixo. Um número sozinho na margem, longe das
 * outras linhas, também espera o parágrafo terminar: se for o número da página e não der para ter certeza, ele fica, mas fora da frase.
 */
function markNotes(lines: VisualLine[], pageHeight: number): void {
  for (const line of lines) {
    if (!/^[\W_]*\d{1,4}[\W_]*$/.test(line.text) || (line.y > pageHeight * MARGIN && line.y < pageHeight * (1 - MARGIN))) continue;
    line.note = lines.every(other => other === line || Math.abs(other.y - line.y) > other.fontSize * 1.8);
  }
  const size = bodyFont(lines);
  if (!size || !lines.some(line => line.fontSize > size * 0.95 && line.text.length > 20)) return;
  for (const region of new Set(lines.map(line => line.region))) {
    const own = lines.filter(line => line.region === region);
    for (let at = own.length - 1; at > 0; at -= 1) {
      const line = own[at];
      if (/^\d{1,4}$/.test(line.text.trim())) continue;
      if (line.fontSize > size * 0.9 || line.y > pageHeight * 0.45) break;
      line.note = true;
    }
  }
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
function pageNumbers(text: string): number[] {
  const arabic = (text.match(/\d{1,4}/g) ?? []).map(Number);
  if (arabic.length || !/^[ivxlcdm]{1,8}$/i.test(text)) return arabic;
  const values = [...text.toLowerCase()].map(letter => ROMAN[letter]);
  return [values.reduce((total, value, at) => total + (value < (values[at + 1] ?? 0) ? -value : value), 0)];
}

/**
 * Cabeçalhos, rodapés e números de página. Precisam estar na margem, na mesma altura e com a mesma letra, e se repetir em páginas próximas (ou em
 * boa parte do livro). Os números precisam acompanhar as páginas: um ano ou valor sozinho na margem é texto e fica.
 */
export function findPageFurniture(pages: Array<{ page: PdfReflowPageData; lines: VisualLine[] }>): Set<VisualLine> {
  const groups = new Map<string, VisualLine[][]>(), result = new Set<VisualLine>();
  for (const { page, lines } of pages) for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    if ((line.y > page.pageHeight * MARGIN && line.y < page.pageHeight * (1 - MARGIN)) || !text || text.length > 80) continue;
    const roman = /^[ivxlcdm]{1,8}$/i.test(text), key = `${roman ? "#" : text.toLocaleLowerCase("pt-BR").replace(/\d{1,4}/g, "#")}|${Math.round(line.fontSize)}`;
    if (!groups.has(key)) groups.set(key, []);
    const bands = groups.get(key)!, band = bands.find(list => Math.abs((list[0].y < page.pageHeight / 2 ? list[0].y - line.y : list[0].pageHeight - list[0].y - (page.pageHeight - line.y))) <= 4);
    if (band) band.push(line); else bands.push([line]);
  }
  const repeated = (list: VisualLine[], least: number) => {
    const found = [...new Set(list.map(line => line.pageNumber))].sort((a, b) => a - b), span = found[found.length - 1] - found[0] + 1;
    return found.length >= least && (found.length >= span * 0.35 || found.length >= Math.max(4, Math.ceil(pages.length * 0.12)));
  };
  for (const [key, bands] of groups) for (const band of bands) {
    if (!key.includes("#")) { if (key.lastIndexOf("|") >= 4 && repeated(band, 4)) band.forEach(line => result.add(line)); continue; }
    const offsets = new Map<number, VisualLine[]>(), same = new Map<string, VisualLine[]>(), bare = /^[^\p{L}\p{N}]*#[^\p{L}\p{N}]*\|/u.test(key);
    for (const line of band) {
      same.set(line.text.trim(), [...(same.get(line.text.trim()) ?? []), line]);
      for (const offset of new Set(pageNumbers(line.text.trim()).map(number => number - line.pageNumber))) { if (!offsets.has(offset)) offsets.set(offset, []); offsets.get(offset)!.push(line); }
    }
    // Num PDF de duas páginas, o mesmo texto com um número que avança junto já é cabeçalho.
    const least = pages.length === 2 ? 2 : 3;
    for (const [offset, list] of offsets) if (repeated(list, least) || (bare && offset === 0)) list.forEach(line => result.add(line));
    // O mesmo texto com um número fixo, como "Volume 2".
    if (!bare) for (const list of same.values()) if (repeated(list, 4)) list.forEach(line => result.add(line));
  }
  return result;
}

/** A linha `next` começa um parágrafo? `previous` é a última linha do parágrafo aberto, que tem `count` linhas e termina em `end`. */
export function startsParagraph(previous: VisualLine, next: VisualLine, count: number, end: string): boolean {
  const size = Math.max(previous.fontSize, next.fontSize), text = next.text.trim(), tail = end.trim();
  if (Math.abs(previous.fontSize - next.fontSize) > size * 0.12) return true;
  if (previous.tabular || next.tabular || LEADER_END.test(tail)) return true;
  const ended = SENTENCE_END.test(tail), opens = OPENER.test(text), { left, right: edge, leading, justified } = previous.region;
  const free = edge - (previous.x + previous.width), fits = free >= (justified ? size * 0.3 : next.firstWord + size * 0.6);
  const indented = next.x - next.region.left >= size * 0.6;
  if (LIST_MARK.test(text) && (ended || (fits && opens))) return true;
  if (fits && opens && (ended || previous.width < (edge - left) * 0.6)) return true;
  if (previous.region !== next.region || previous.pageNumber !== next.pageNumber) {
    // Das colunas para o texto largo, depois do fim de uma frase, é outro parágrafo.
    const wider = next.region.right - next.region.left > (edge - left) * 1.5 && previous.pageNumber === next.pageNumber;
    return ended && (indented || (wider && opens));
  }
  const gap = previous.y - next.y;
  if (gap > leading * 1.25 && gap - leading > 2.5) return ended || opens || gap > leading * 1.8;
  if (indented && ended && (next.x - previous.x >= size * 0.6 || /^[—–]/u.test(text))) return true;
  // Volta à margem depois de uma citação recuada (a segunda linha de um parágrafo comum também volta).
  return count > 1 && ended && opens && previous.x - next.x >= size * 0.6;
}

/** Posição de cada imagem entre as linhas, na ordem de leitura: antes da primeira linha da mesma coluna que está abaixo dela. */
export function placeImages(lines: VisualLine[], images: PdfReflowImage[]): Array<{ image: PdfReflowImage; before: number }> {
  return [...images].sort((a, b) => a.y - b.y || a.x - b.x).map(image => {
    const bottomOf = (line: VisualLine) => line.pageHeight - line.y;
    const over = (line: VisualLine) => line.x < image.x + image.width && line.x + line.width > image.x;
    const same = lines.map((line, at) => ({ line, at })).filter(({ line }) => over(line)), list = same.length ? same : lines.map((line, at) => ({ line, at }));
    const next = list.find(({ line }) => bottomOf(line) > image.y);
    return { image, before: next ? next.at : list.length ? list[list.length - 1].at + 1 : 0 };
  }).sort((a, b) => a.before - b.before);
}

/** Palavras que o livro usa, com e sem hífen. Servem para saber se o hífen no fim da linha é da palavra ou só da quebra. */
export class HyphenWords {
  private readonly hyphenated = new Set<string>();
  private readonly plain = new Set<string>();

  add(text: string): void {
    const parts = text.trim().split(/\s+/u);
    parts.forEach((part, at) => {
      // Palavra cortada no fim da linha não prova nada; e uma sequência enorme não é palavra (as buscas abaixo ficariam lentas).
      if (part.length > 60 || (at === parts.length - 1 && /[-\u00ad]$/u.test(part))) return;
      for (const word of part.toLocaleLowerCase("pt-BR").split(/[^\p{L}-]+/u)) if (/^\p{L}/u.test(word)) (word.includes("-") ? this.hyphenated : this.plain).add(word);
    });
  }

  /** "guarda-" + "chuva": fica com hífen se o livro usa "guarda-chuva" e não "guardachuva". "amá-" + "lo" sempre fica. */
  keeps(end: string, next: string): boolean {
    const first = (end.match(/[\p{L}-]+-$/u)?.[0] ?? "").toLocaleLowerCase("pt-BR"), second = (next.match(/^\p{L}+/u)?.[0] ?? "").toLocaleLowerCase("pt-BR");
    if (!first || !second || this.plain.has(first.slice(0, -1) + second)) return false;
    return this.hyphenated.has(first + second) || (/[áéêíô]-$/u.test(first) && /^l[oa]s?$/u.test(second));
  }

  /** O contrário, para texto digital (TXT): o hífen sai só quando o livro escreve a palavra inteira sem ele, e nunca com hífen. */
  drops(end: string, next: string): boolean {
    const first = (end.match(/[\p{L}-]+-$/u)?.[0] ?? "").toLocaleLowerCase("pt-BR"), second = (next.match(/^\p{L}+/u)?.[0] ?? "").toLocaleLowerCase("pt-BR");
    return !!first && !!second && this.plain.has(first.slice(0, -1) + second) && !this.hyphenated.has(first + second);
  }
}
