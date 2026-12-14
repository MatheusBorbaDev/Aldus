/**
 * Fórmulas de um PDF para a Leitura Livre, só no site (14/12/2026). Como texto corrido, uma fração, um somatório ou um índice perde o sentido
 * ("x = −b ± √b2 − 4ac 2a"). Uma fórmula em linha própria, com partes em mais de uma altura, vira um recorte da página, e as letras dela viram
 * a descrição. Regra principal, a mesma do resto: na dúvida, o texto fica. Uma conta numa linha só, ou no meio de uma frase, continua texto.
 */
import { LayoutItem, median, readingRegions } from "@/src/data/local/pdfReflowLayout";
import type { PdfReflowTextItem } from "@/src/domain/types/pdfReader";
import type { Box } from "./pdfReflowFigures";

export interface Formula {
  bounds: Box;
  /** Faixa vazia entre a fórmula e o número dela, "(3.1)": sai do recorte, para a fórmula não encolher na tela. */
  gap?: { x: number; width: number };
  items: PdfReflowTextItem[];
}
export type MathKind = "letters" | "large" | null;

/** Fonte de fórmulas pelo nome. `large`: sinais grandes do LaTeX (∑, ∫, √), que o PDF pendura abaixo da linha de base. */
export function mathFont(name = ""): MathKind {
  const plain = name.replace(/^[A-Z]{6}\+/, "");
  if (/^CMEX|MathExt|MT-?Extra|STIXSiz|^(?:tx|px)ex/i.test(plain)) return "large";
  return /^(?:CMMI|CMSY|CMBSY|MSAM|MSBM|LMMath|rsfs|eufm)|Math|^Symbol|^Euclid/i.test(plain) ? "letters" : null;
}

const SIGN = /[=<>≤≥≠≈≡≅∝∼±∓×÷∑∏∫∮√∞∂∇∈∉⊂⊆∪∩∀∃→⇒⇔]/u, RELATION = /[=<>≤≥≠≈≡≅∝∼∈⊂⊆→⇒⇔]|[∑∏∫∮√]/u;
const TALL = /[∑∏∫∮]/u;
/** Nomes de funções: não são palavras de uma frase. */
const FUNCTION = /^(?:sinh?|senh?|cosh?|tanh?|cotg?|cossec|cosec|arcsen|arcsin|arccos|arctan|arctg|exp|log|lim|max|min|mod|mdc|mmc|det|dim|sup|inf|arg|grad|rank|sign|limsup|liminf|argmax|argmin|prob)$/iu;
const NUMBER = /^[([]\s*\d+(?:[.\-–]\d+)*\s*[a-z]?\s*[)\]]$/u;

interface Piece { item: LayoutItem | null; kind: MathKind; left: number; right: number; top: number; bottom: number }
interface Band { pieces: Piece[]; top: number; bottom: number }

/** Faixas da página: pedaços que se cruzam na vertical ficam juntos, e o traço de uma fração une o que está acima e abaixo dele. */
function bandsOf(pieces: Piece[]): Band[] {
  const bands: Band[] = [];
  for (const piece of [...pieces].sort((a, b) => a.top - b.top)) {
    const last = bands[bands.length - 1];
    if (last && piece.top < last.bottom) { last.pieces.push(piece); last.bottom = Math.max(last.bottom, piece.bottom); }
    else bands.push({ pieces: [piece], top: piece.top, bottom: piece.bottom });
  }
  return bands.filter(band => band.pieces.some(piece => piece.item));
}

const textOf = (pieces: Piece[]) => pieces.filter(piece => piece.item).sort((a, b) => a.left - b.left).map(piece => piece.item!.text).join("");
/** As letras da fórmula, na ordem do PDF: é o que um leitor de tela lê. */
export const formulaText = (items: PdfReflowTextItem[]) => items.map(item => item.text).join(" ").replace(/\s+/gu, " ").trim();
const ink = (text: string) => text.replace(/\s/gu, "").length;

/** Quase sem palavras e com um sinal de conta. */
function isMath(band: Band): boolean {
  const words = band.pieces.filter(piece => piece.item && !piece.kind).sort((a, b) => a.left - b.left).map(piece => piece.item!.text).join(" ").match(/\p{L}{3,}/gu) ?? [];
  const all = textOf(band.pieces), count = ink(all), prose = words.filter(word => !FUNCTION.test(word)).join("").length;
  return count >= 3 && count <= 240 && prose <= count * 0.25 && (RELATION.test(all) || band.pieces.some(piece => piece.kind === "large"));
}

/** Tem partes em mais de uma altura que o texto corrido não mostra. Um número elevado sozinho ("m²") o texto já mostra. */
function isStacked(band: Band): boolean {
  const { pieces } = band, texts = pieces.filter(piece => piece.item && piece.item.text.trim());
  if (texts.some(piece => piece.kind === "large")) return true;
  // Traço de fração, com algo acima e abaixo, ou o de uma raiz. Um sublinhado só tem texto acima.
  if (pieces.some(rule => {
    if (rule.item) return false;
    const middle = (rule.top + rule.bottom) / 2, over = texts.filter(piece => piece.left < rule.right && piece.right > rule.left), below = over.some(piece => piece.top >= middle - 2);
    return below && (over.some(piece => piece.bottom <= middle + piece.item!.fontSize * 0.2) || texts.some(piece => /√/u.test(piece.item!.text)));
  })) return true;
  const size = Math.max(...texts.map(piece => piece.item!.fontSize)), main = median(texts.filter(piece => piece.item!.fontSize > size * 0.85).map(piece => piece.item!.y));
  // Letras do mesmo tamanho em alturas diferentes: uma matriz, ou um sistema com chave.
  if (texts.some(({ item }) => item!.fontSize > size * 0.85 && Math.abs(item!.y - main) > size * 0.45)) return true;
  return texts.some(({ item }) => item!.fontSize <= size * 0.8 && ((item!.y - main > size * 0.2 && !/^\d+$/u.test(item!.text.trim())) || main - item!.y > size * 0.08));
}

/** O número da fórmula, longe dela, na margem. */
function numberGap(band: Band, size: number): Formula["gap"] {
  // Os traços também contam: o de uma fração pode passar das letras.
  const parts = band.pieces.filter(piece => !piece.item || piece.item.text.trim()).sort((a, b) => a.left - b.left);
  let edge = -Infinity;
  for (const [at, piece] of parts.entries()) {
    if (at > 0 && piece.left - edge > size * 2.5 && (NUMBER.test(textOf(parts.slice(at)).trim()) || NUMBER.test(textOf(parts.slice(0, at)).trim()))) return { x: edge + size, width: piece.left - edge - size * 2 };
    edge = Math.max(edge, piece.right);
  }
  return undefined;
}

/**
 * Fórmulas da página. `rules` são os traços finos, com `y` contado do topo; `fonts` diz que fontes são de fórmulas. Nos itens, `y` é a linha de
 * base contada do fim da página, como no montador. Sem sinal de conta na página, nada mais é calculado.
 */
export function findFormulas(items: PdfReflowTextItem[], rules: Box[], fonts: (fontName: string) => MathKind, page: { width: number; height: number }): Formula[] {
  if (!items.some(item => SIGN.test(item.text) || fonts(item.fontName))) return [];
  // Texto que saiu ilegível do PDF (fonte sem tabela de letras) parece conta, com sinais soltos. Ele segue para a checagem de sempre.
  if (items.filter(item => !fonts(item.fontName) && /[\p{Cc}\p{Co}\uFFFD]/u.test(item.text.trim())).length > 2) return [];
  const layout = items.filter(item => item.text.trim() && item.height > 0).map(item => ({ ...item, fontSize: item.height, source: item })), found: Formula[] = [];
  for (const region of readingRegions(layout) as Array<typeof layout>) {
    if (!region.length) continue;
    const size = median(region.map(item => item.fontSize)), left = Math.min(...region.map(item => item.x)), right = Math.max(...region.map(item => item.x + item.width));
    const pieces: Piece[] = region.map(item => {
      const kind = fonts(item.fontName), base = page.height - item.y;
      // Um somatório ou uma integral é mais alto que a letra, para cima e para baixo, e os limites ficam nas pontas.
      const [up, down] = kind === "large" ? [0.1, 1.4] : TALL.test(item.text) ? [1.25, 0.9] : [0.72, 0.2];
      return { item, kind, left: item.x, right: item.x + item.width, top: base - item.fontSize * up, bottom: base + item.fontSize * down };
    });
    const lines = bandsOf(pieces), gaps = lines.slice(1).map((line, at) => line.top - lines[at].bottom).filter(gap => gap > 0), usual = median(gaps);
    for (const rule of rules) {
      if (rule.height > 2 || rule.width < 3 || rule.width < rule.height || rule.x < left - 2 || rule.x + rule.width > right + size * 4) continue;
      pieces.push({ item: null, kind: null, left: rule.x, right: rule.x + rule.width, top: rule.y - size * 0.35, bottom: rule.y + rule.height + size * 0.35 });
    }
    const bands = bandsOf(pieces);
    for (let at = 0; at < bands.length; at += 1) {
      if (!isMath(bands[at])) continue;
      // Uma conta em várias linhas seguidas é uma fórmula só.
      let end = at + 1;
      while (end < bands.length && isMath(bands[end]) && bands[end].top - bands[end - 1].bottom < size * 1.2) end += 1;
      const group = bands.slice(at, end), before = bands[at - 1], after = bands[end];
      at = end - 1;
      if (!group.some(isStacked)) continue;
      const inside = group.flatMap(band => band.pieces), texts = inside.filter(piece => piece.item), x = Math.min(...texts.map(piece => piece.left));
      const wide = usual + size * 0.35, apart = (!before || group[0].top - before.bottom >= wide) && (!after || after.top - group[group.length - 1].bottom >= wide);
      // Encostada na margem e com o espaço de sempre, ela pode ser o fim de um parágrafo: o texto fica.
      if (x - left < size * 1.5 && !apart) continue;
      // Os sinais grandes passam da faixa: o recorte desce até eles, sem entrar na linha de cima nem na de baixo.
      const reach = Math.max(...inside.map(piece => piece.bottom + (piece.kind === "large" ? piece.item!.fontSize : piece.item ? piece.item.fontSize * 0.15 : 0)));
      const top = Math.max(0, before ? before.bottom + 1 : 0, Math.min(...inside.map(piece => piece.top)) - size * 0.4), bottom = Math.min(page.height, after ? after.top - 1 : page.height, reach + size * 0.25);
      const start = Math.max(0, Math.min(...inside.map(piece => piece.left)) - 2), stop = Math.min(page.width, Math.max(...inside.map(piece => piece.right)) + 2);
      const gap = group.length === 1 ? numberGap(group[0], size) : undefined;
      found.push({ bounds: { x: start, y: top, width: stop - start, height: bottom - top }, ...(gap ? { gap } : {}), items: texts.map(piece => (piece.item as (typeof layout)[number]).source) });
    }
  }
  return found;
}
