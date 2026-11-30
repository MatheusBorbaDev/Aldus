/**
 * Apresentação dos trechos e dos spoilers (redesign de 30/11/2026). Quem decide o que cada pessoa pode ver continua sendo o servidor;
 * aqui ficam só os nomes, as escolhas iniciais e os avisos. Nada compara leitores.
 */

/** Nome de um trecho. Os que ainda não foram alcançados ficam sem nome até a pessoa pedir: o nome pode contar o que acontece. */
export function milestoneName(milestones: string[], index: number, reached: number, revealed = false): string {
  if (index < 1 || index > milestones.length) return "Ainda não comecei";
  return index <= reached || revealed ? milestones[index - 1] : `Trecho ${index} de ${milestones.length}`;
}

/** O que muda ao marcar outro trecho; `null` quando nada muda. */
export function milestoneChange(reached: number, next: number): string | null {
  if (next === reached) return null;
  if (next > reached + 1) return `Você vai avançar ${next - reached} trechos de uma vez. Todas as conversas até lá serão mostradas, inclusive o que elas contam da história.`;
  if (next > reached) return "As conversas deste trecho serão mostradas. Elas podem contar o que acontece nele.";
  return next === 0
    ? "Todas as conversas do clube ficarão ocultas para você até você avançar de novo. Nada é apagado."
    : "As conversas dos trechos seguintes ficarão ocultas para você até você avançar de novo. Nada é apagado.";
}

/** O trecho atual primeiro; depois os anteriores, do mais recente ao mais antigo. Nunca os próximos. */
export function readableMilestones(reached: number): number[] {
  return Array.from({ length: Math.max(0, reached) }, (_, index) => reached - index);
}

export const MIN_PARTS = 2;
export const MAX_PARTS = 12;

/**
 * Nomes dos trechos ao mudar a quantidade: mantém o que a pessoa escreveu e completa com "Parte N". O app não sabe os capítulos da
 * edição de cada um e não inventa nenhum.
 */
export function resizeParts(parts: string[], count: number): string[] {
  const size = Math.min(MAX_PARTS, Math.max(MIN_PARTS, Math.round(count)));
  return Array.from({ length: size }, (_, index) => parts[index] ?? `Parte ${index + 1}`);
}

/** Data e hora no aparelho da pessoa, sem "há 3 minutos": ninguém precisa responder depressa. */
export function postDate(value: number): string {
  const date = new Date(value), pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} às ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const HIDDEN_TITLE = "Tópico com spoiler";

/** Endereço de volta recebido por parâmetro: só páginas da própria Comunidade. */
export function communityParent(value: unknown, fallback: string): string {
  return typeof value === "string" && /^\/community(?:\/(?:forums|people|(?:club|thread)\/[0-9a-f-]{36}))?$/i.test(value) ? value : fallback;
}
