/**
 * O que cada configuração do painel faz no app (02/12/2026, decisão do dono): quatro passaram a valer; as outras ficam só guardadas,
 * e o painel diz isso em vez de prometer um efeito que não existe.
 */
const EFFECTS: Record<string, string> = {
  "app.notice": "Aparece nos Ajustes de quem tem conta.",
  "operation.maintenance_notice": "Aparece numa faixa no topo das telas principais (Biblioteca, Descobrir, Estudo, Comunidade e Conta), no site e no celular. Apague o texto para tirar a faixa.",
  "app.policy_notice": "Aparece numa faixa no topo das telas principais, com um link para a Política de Privacidade. Cada pessoa pode fechar; um texto novo aparece de novo. Apague o texto para tirar.",
  "operation.supported_version": "Número do APK, como 22 (o v21 é 21). Quem tiver um APK mais antigo vê um aviso para atualizar; o app não é bloqueado. No site não aparece. Deixe vazio para não avisar.",
  "features.community_enabled": "Desativada, a Comunidade some do app e do site para todos, ao abrir ou voltar ao app. Nada é apagado: ao ativar, tudo volta como estava.",
};

export const settingEffect = (key: string): string => EFFECTS[key] ?? "Sem efeito no app por enquanto: a configuração só fica guardada.";

/** O servidor só aceita a versão mínima vazia ou como número do APK; o painel avisa antes de enviar. */
export const settingValueProblem = (key: string, value: string | boolean): string | null =>
  key === "operation.supported_version" && typeof value === "string" && value.trim() !== "" && !/^[1-9]\d{0,5}$/.test(value.trim())
    ? "Use só o número do APK, como 22." : null;
