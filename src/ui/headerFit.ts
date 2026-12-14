/**
 * Título do cabeçalho e barra de abas com texto ampliado (plano Bitlab, Onda 3, C1; 14/12/2026). Medido no navegador: a 390 px, com
 * quatro botões ao lado, "Biblioteca" quebrava em "Bibliotec/a"; com o texto a 200%, a barra de abas cortava os nomes.
 */

/** Largura média de uma letra em relação ao tamanho da fonte, com folga. */
const SERIF_LETTER = 0.54, SANS_LETTER = 0.6;

export interface HeaderFit { fontSize: number; /** Os botões vão para a linha de baixo. */ stacked: boolean }

/**
 * Tamanho em que a palavra mais comprida do título cabe inteira. `beside`: largura que sobra ao lado dos botões; sem medida (0), nada
 * muda. Reduz até 65% do tamanho; abaixo disso, os botões descem em vez de o título encolher mais. `fontScale` é a ampliação do sistema.
 */
export function fitHeaderTitle({ title, fontSize, fontScale, beside }: { title: string; fontSize: number; fontScale: number; beside: number }): HeaderFit {
  const longest = Math.max(0, ...title.split(/\s+/).map(word => word.length));
  if (beside <= 0 || !longest) return { fontSize, stacked: false };
  const fits = beside / (longest * SERIF_LETTER * Math.max(1, fontScale));
  if (fits >= fontSize) return { fontSize, stacked: false };
  return fits >= fontSize * 0.65 ? { fontSize: Math.floor(fits), stacked: false } : { fontSize, stacked: true };
}

/**
 * Nome da aba na barra de baixo: acompanha a ampliação do sistema até onde o nome mais comprido cabe na sua fração da tela. A barra
 * não rola e não quebra linha, então passar disso só cortaria o nome; o ícone e o nome falado continuam inteiros.
 */
export function tabLabelSize({ width, fontScale, tabs, longest }: { width: number; fontScale: number; tabs: number; longest: number }): number {
  const room = (width / tabs - 2) / (longest * SANS_LETTER);
  return Math.round(Math.max(10, Math.min(12 * Math.max(1, fontScale), room, 16)) * 10) / 10;
}
