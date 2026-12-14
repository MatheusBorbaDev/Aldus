/**
 * Recursos que dependem da migração `20261130180000_community_moderation.sql` (denunciar clube, ver o convite antes de entrar e a fila de
 * denúncias do Admin). Ligados em 30/11/2026, depois de o dono autorizar e de a migração ser aplicada e conferida no servidor.
 * Desligados, o app não chama nada disso; o que a migração mudou no servidor continua valendo.
 */
export const COMMUNITY_MODERATION_ENABLED = true;

/**
 * Editar o clube. Depende da migração `20261214180000_community_edit_club.sql`, autorizada pelo dono, aplicada e conferida no
 * servidor em 14/12/2026 (histórico `20261214175645`): ligado.
 */
export const COMMUNITY_CLUB_EDIT_ENABLED: boolean = true;

/**
 * Mostrar o próprio trecho só com permissão e deixar quem criou o clube sair sem apagá-lo. Dependem da migração
 * `20261201120000_community_reading_together.sql`, autorizada pelo dono, aplicada e conferida no servidor em 01/12/2026.
 * Trocar ":on" por ":off" esconde a interface, mas não desfaz a migração.
 * O texto é único de propósito: o teste com duas contas usa o mesmo export que vai ao ar e só troca este valor.
 */
const READING_TOGETHER: string = "community-reading-together:on";
export const COMMUNITY_READING_TOGETHER_ENABLED = READING_TOGETHER.endsWith(":on");
