/**
 * Definir e traduzir o texto selecionado no leitor (30/11/2026, pedido do dono). Gratuito e sem chave: a definição abre o Wikcionário
 * em português; a tradução abre o Google Tradutor no site e é feita no aparelho (ML Kit) no Android. Só o texto selecionado sai do
 * app; o contexto em volta dele serve apenas para adivinhar o idioma aqui mesmo e nunca entra num endereço.
 */
export type LookupLanguage = "pt" | "en" | "es";

export const LOOKUP_LANGUAGES: ReadonlyArray<{ value: LookupLanguage; label: string }> = [
  { value: "pt", label: "Português" },
  { value: "en", label: "Inglês" },
  { value: "es", label: "Espanhol" },
];
export const DEFAULT_TRANSLATE_TO: LookupLanguage = "pt";
export const DEFINE_MAX_WORDS = 4;
export const DEFINE_MAX_CHARS = 80;
export const TRANSLATE_MAX_CHARS = 300;

export type LookupText = { ok: true; text: string } | { ok: false; message: string };

export function isLookupLanguage(value: unknown): value is LookupLanguage {
  return value === "pt" || value === "en" || value === "es";
}

export function lookupLanguageLabel(value: LookupLanguage): string {
  return LOOKUP_LANGUAGES.find(item => item.value === value)?.label ?? value;
}

/** Tira hífens invisíveis e espaços de largura zero dos livros e junta as linhas. */
function plain(value: string): string {
  return value.normalize("NFC").replace(/[­​-‍⁠﻿]/g, "").replace(/\s+/g, " ").trim();
}

/** Palavra ou expressão curta, sem a pontuação das pontas ("casa," vira "casa"). */
export function definitionText(value: string): LookupText {
  const text = plain(value).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (!text) return { ok: false, message: "Selecione uma palavra para ver a definição." };
  if (text.length > DEFINE_MAX_CHARS || text.split(" ").length > DEFINE_MAX_WORDS) {
    return { ok: false, message: `Para definir, selecione uma palavra ou expressão de até ${DEFINE_MAX_WORDS} palavras.` };
  }
  return { ok: true, text };
}

/** Trecho curto; a pontuação fica, porque muda o sentido. */
export function translationText(value: string): LookupText {
  const text = plain(value);
  if (!/[\p{L}\p{N}]/u.test(text)) return { ok: false, message: "Selecione uma palavra ou um trecho para traduzir." };
  if (text.length > TRANSLATE_MAX_CHARS) return { ok: false, message: `Para traduzir, selecione um trecho de até ${TRANSLATE_MAX_CHARS} caracteres.` };
  return { ok: true, text };
}

/** "Ir" abre o verbete mesmo com maiúscula de começo de frase; sem verbete, mostra a busca. */
export function definitionUrl(text: string): string {
  return `https://pt.wiktionary.org/w/index.php?title=Especial:Pesquisar&go=Ir&search=${encodeURIComponent(text)}`;
}

export function translationUrl(text: string, target: LookupLanguage): string {
  return `https://translate.google.com/?sl=auto&tl=${target}&op=translate&text=${encodeURIComponent(text)}`;
}

// Palavras muito comuns que só existem (ou quase só) em um dos três idiomas.
const COMMON: Record<LookupLanguage, ReadonlySet<string>> = {
  pt: new Set("o os um uma não são em do da dos das no na nos nas ao à às pelo pela com mas mais muito também isso ele ela eles você seu sua meu minha foi era é e ou quando já até depois havia tinha".split(" ")),
  en: new Set("the of and to in is was were it that he she his her they you for with on at by not but be are have had this from which would there what when my".split(" ")),
  es: new Set("el los las un una unos y en del al lo con pero más muy también eso él ella ellos usted su mi fue era es o cuando ya hasta después había tenía no por qué sin".split(" ")),
};

/** Idioma provável pelo texto em volta da seleção, calculado aqui. Na dúvida (pouco texto ou empate), `null`: não inventa. */
export function guessLanguage(context: string): LookupLanguage | null {
  const words = plain(context).toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const scores = LOOKUP_LANGUAGES.map(({ value }) => ({ value, score: words.filter(word => COMMON[value].has(word)).length }));
  for (const word of words) {
    if (/[ãõç]|lh|nh/.test(word)) scores[0].score += 1;
    if (/[ñ]/.test(word)) scores[2].score += 2;
  }
  scores.sort((a, b) => b.score - a.score);
  return scores[0].score >= 2 && scores[0].score > scores[1].score ? scores[0].value : null;
}

/** Idioma de origem usado no aparelho quando não deu para adivinhar; a pessoa pode trocar em "De". */
export function sourceLanguage(context: string, target: LookupLanguage): LookupLanguage {
  return guessLanguage(context) ?? (target === "pt" ? "en" : "pt");
}
