/**
 * Para onde voltar depois de entrar (auditoria 08/12/2026, B31). "Abrir com Aldus" sem sessão levava ao login e o arquivo se
 * perdia: a tela de importação guarda aqui o seu endereço, e a entrada da conta (`AccountEntry`) vai para ele em vez da Biblioteca.
 * Só na memória desta execução: a permissão de leitura do arquivo recebido não sobrevive ao app fechado, e nada vai para o disco.
 * Quem chega ao destino o consome.
 */
let pending: string | null = null;

export function rememberAfterLogin(route: string): void { pending = route; }
export function afterLoginRoute(): string | null { return pending; }
export function clearAfterLogin(route?: string): void { if (route === undefined || pending === route) pending = null; }
