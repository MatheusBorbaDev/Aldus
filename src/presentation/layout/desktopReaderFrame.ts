/**
 * Leitor no PC (25/11/2026, dono: "coloca uma margenzinha, deixa bonitinho", com opção de uma página centralizada e de rolar).
 * O livro vira uma folha centralizada com margem em volta; a paginação do documento usa o tamanho da folha, então nada dentro do
 * documento muda. Fora do PC (celular, tablet, Android) não há folha: o documento ocupa a área toda, como sempre.
 */
export type DesktopReaderLayout = "spread" | "single" | "scroll";

/** Margem em volta da folha. Em cima e embaixo fica um respiro; dos lados, o resto da janela. */
// 25/11/2026 (dono: "as margens estão muito grandes"): respiro curto em volta; a margem do texto continua no ajuste "Margens".
export const DESKTOP_PAGE_MARGIN = { top: 14, bottom: 14, side: 24 } as const;
/** Largura máxima da folha: duas páginas, uma página e a rolagem (linha confortável de ler). */
export const DESKTOP_PAGE_WIDTH: Record<DesktopReaderLayout, number> = { spread: 1440, single: 820, scroll: 860 };

/**
 * Linha confortável (30/11/2026): até cerca de 77 letras, em vez de 90 a 110. Cresce junto com a letra. "Margens e largura: Larga"
 * (largura de 1000 ou mais) continua ocupando a folha toda, porque é uma escolha de quem lê.
 */
export function comfortableTextWidth(fontSize: number, chosen: number): number {
  return chosen >= 1000 ? chosen : Math.min(chosen, Math.round(fontSize * 35));
}
/** Espaço extra de cada lado do texto quando a folha encolhe para acompanhar a linha. */
const DESKTOP_TEXT_ROOM = 20;

/** PC: quanto da luz da página fica. No automático (valor inicial, nunca mexido) a página não escurece. */
export function desktopPageLight(brightness: number, automatic: boolean, initial: number): number {
  return automatic && brightness === initial ? 1 : Math.max(0.35, Math.min(1, brightness / 100));
}

/** Escurece uma cor (#RRGGBB) na mesma proporção da página, para o fundo em volta acompanhar. */
export function dimColor(color: string, light: number): string {
  if (light >= 1 || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  return "#" + [1, 3, 5].map(at => Math.round(parseInt(color.slice(at, at + 2), 16) * light).toString(16).padStart(2, "0")).join("");
}

export interface DesktopReaderFrameInput {
  /** Área livre para o documento (janela menos os painéis encaixados ao lado). */
  width: number;
  height: number;
  layout: DesktopReaderLayout;
  /** Largura do texto e margem do ajuste; com elas a folha não fica mais larga que o necessário. */
  text?: { width: number; margin: number };
}

export interface DesktopReaderFrame { left: number; right: number; top: number; bottom: number; width: number; height: number }

export function desktopReaderLayout(flow: "paged" | "scroll", pages: "two" | "one", spreadFits: boolean): DesktopReaderLayout {
  if (flow === "scroll") return "scroll";
  return pages === "two" && spreadFits ? "spread" : "single";
}

/** Posição da folha dentro da área livre; na rolagem o texto corre dentro da folha. */
export function desktopReaderFrame({ width, height, layout, text }: DesktopReaderFrameInput): DesktopReaderFrame {
  const room = Math.max(0, width - DESKTOP_PAGE_MARGIN.side * 2);
  const pageWidth = Math.max(0, Math.min(DESKTOP_PAGE_WIDTH[layout], room, text ? (text.width + (text.margin + DESKTOP_TEXT_ROOM) * 2) * (layout === "spread" ? 2 : 1) : Infinity));
  const side = Math.floor((width - pageWidth) / 2);
  // 25/11/2026 (dono, na rolagem: "coloca uma margemzinha em cima"): a folha tem respiro em cima e embaixo em todos os modos.
  const top = DESKTOP_PAGE_MARGIN.top;
  const bottom = DESKTOP_PAGE_MARGIN.bottom;
  return { left: side, right: width - pageWidth - side, top, bottom, width: pageWidth, height: Math.max(0, height - top - bottom) };
}
