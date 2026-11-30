/**
 * Recursos que dependem da migração `20261130180000_community_moderation.sql` (denunciar clube, ver o convite antes de entrar e a fila de
 * denúncias do Admin). Ligados em 30/11/2026, depois de o dono autorizar e de a migração ser aplicada e conferida no servidor.
 * Desligados, o app não chama nada disso; o que a migração mudou no servidor continua valendo.
 */
export const COMMUNITY_MODERATION_ENABLED = true;
