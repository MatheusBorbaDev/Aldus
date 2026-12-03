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
  // 03/12/2026: apoio e "Comprar".
  "app.support_url": "Link do apoio (Pix, Apoia.se, Catarse), começando com https://. Com ele preenchido, aparece \"Apoie o Aldus\" em Conta, no site e no celular. Apague para tirar o botão.",
  "commerce.amazon_affiliate_tag": "Seu código de afiliado da Amazon, como aldus-20. Ele entra na busca do botão \"Comprar\" (em Organizar livro). Vazio: a busca abre sem código.",
};

export const settingEffect = (key: string): string => EFFECTS[key] ?? "Sem efeito no app por enquanto: a configuração só fica guardada.";

/** O servidor só aceita a versão mínima vazia ou como número do APK; o painel avisa antes de enviar. */
export const settingValueProblem = (key: string, value: string | boolean): string | null => {
  if (typeof value !== "string" || value.trim() === "") return null;
  const text = value.trim();
  if (key === "operation.supported_version" && !/^[1-9]\d{0,5}$/.test(text)) return "Use só o número do APK, como 22.";
  if (key === "app.support_url" && !/^https:\/\/\S+$/.test(text)) return "Use o link completo, começando com https://.";
  if (key === "commerce.amazon_affiliate_tag" && !/^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(text)) return "Use só letras, números e hífen, como aldus-20.";
  return null;
};
