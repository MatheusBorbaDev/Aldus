/**
 * Foto de perfil que o app pode carregar (30/11/2026). Só as fotos hospedadas pelo Google (login com Google): carregar uma imagem de
 * outro endereço entregaria a quem o controla o IP de cada pessoa que abre o perfil. Nos outros casos aparece a inicial do nome.
 */
export function trustedAvatar(value: unknown): string | null {
  return typeof value === "string" && value.length <= 2048 && /^https:\/\/lh[3-6]\.googleusercontent\.com\/[^\s\\]+$/.test(value) ? value : null;
}
