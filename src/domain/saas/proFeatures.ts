/**
 * Recursos do Pro (decisão do dono, 03/12/2026): mais livros e espaço na nuvem, estatísticas detalhadas, temas e fontes extras e o selo
 * de apoiador. Ainda não há cobrança (só depois dos 50 primeiros usuários); até lá, decisão A1: os recursos Pro ficam liberados para todos
 * e aparecem marcados como "Pro, grátis no beta". Ler e importar livros são sempre grátis. Para cobrar, basta desligar esta chave e ligar
 * o recurso ao plano da conta (`AccountPlanSnapshot`).
 */
export const PRO_FREE_DURING_BETA = true;
export const PRO_BETA_LABEL = "Pro, grátis no beta";

/** O recurso Pro está aberto para esta conta: durante o beta, para todos; depois, só para quem tem o Pro. */
export function proFeatureOpen(hasPro: boolean): boolean {
  return PRO_FREE_DURING_BETA || hasPro;
}
