/**
 * Regras da tela "Código do autenticador" do Admin (TOTP, 01/12/2026). A exigência continua no servidor, com as mesmas regras: aqui só fica mais
 * fácil configurar e digitar. A chave e o QR code nunca são guardados, registrados nem enviados a outro serviço.
 */

export const FACTOR_NAME = 'Aldus Admin';

export interface AuthenticatorFactor { id: string; factor_type: string; status: string; friendly_name?: string }

/** O que foi digitado no campo: só números e espaços valem. Um texto com letras costuma ser a chave, e dela nunca se tiram números. */
export function readCode(value: string): { code: string; isKey: boolean } {
  const text = value.trim();
  if (/\p{L}/u.test(text)) return { code: '', isKey: true };
  return { code: text.replace(/\D/g, '').slice(0, 6), isKey: false };
}

export const isCode = (code: string): boolean => /^\d{6}$/.test(code);

/** A chave em grupos de quatro, mais fácil de digitar no aplicativo. */
export const groupKey = (key: string): string => key.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ');

/** O autenticador que já funciona. */
export const activeFactor = (factors: AuthenticatorFactor[]): string =>
  factors.find(factor => factor.factor_type === 'totp' && factor.status === 'verified')?.id ?? '';

/** Configurações do Admin que ficaram pela metade. Só elas podem ser apagadas; um autenticador que funciona nunca entra aqui. */
export const unfinishedFactors = (factors: AuthenticatorFactor[]): string[] =>
  factors.filter(factor => factor.factor_type === 'totp' && factor.status === 'unverified' && !!factor.friendly_name?.startsWith(FACTOR_NAME)).map(factor => factor.id);

/**
 * O QR code que o próprio Supabase devolve (SVG). Ele vem sem codificar, e um "#" de cor cortaria a imagem no navegador. Aparece só como imagem:
 * nenhum script dele roda. `null` quando não é um SVG; nesse caso, a tela mostra a chave.
 */
export function qrImage(value: string | null | undefined): string | null {
  const svg = (value ?? '').replace(/^data:image\/svg\+xml[^,]*,/i, '').trim();
  return /^(?:<\?xml[^>]*>\s*)?(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(svg) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}

/** Só um endereço do tipo "autenticador" pode ser aberto pelo botão. */
export const isAuthenticatorLink = (value: string | null | undefined): value is string => /^otpauth:\/\/totp\//i.test(value ?? '');

/** Mensagem para quem usa, sem detalhes técnicos. */
export function verifyMessage(error: { code?: string; status?: number } | null | undefined): string {
  // Sem o motivo na resposta, 422 nesta etapa é o código recusado: não é problema de internet.
  if (error?.code === 'mfa_verification_failed' || error?.code === 'mfa_challenge_expired' || (!error?.code && error?.status === 422)) {
    return 'Código errado ou vencido. Espere o próximo aparecer no aplicativo e tente de novo. Se continuar, confira se a data e a hora do celular estão no automático.';
  }
  if (error?.status === 429 || error?.code === 'over_request_rate_limit') return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  return 'Não foi possível verificar agora. Confira a internet e tente de novo. Nada foi liberado.';
}
