/**
 * Atalhos do leitor no PC (30/11/2026, tarefa 7). Uma só tabela para a página, para o documento do livro e para a tela de ajuda.
 * As teclas de uma letra, número ou sinal podem ser desligadas (WCAG 2.1.4: quem usa comando de voz pode dispará-las sem querer);
 * as demais, inclusive F1 (ajuda) e Ctrl+F (busca), continuam valendo.
 */
export type ReaderShortcut =
  | "next" | "previous" | "down" | "up" | "escape" | "search" | "contents" | "markings" | "highlight" | "help"
  | "wordNext" | "wordPrevious" | "grow" | "shrink"
  | "color1" | "color2" | "color3" | "color4" | "color5";

export interface ReaderKey { key: string; shift: boolean; ctrl: boolean; alt: boolean; meta: boolean; repeat?: boolean }

export interface ReaderShortcutContext {
  /** EPUB e Leitura Livre: têm busca e grifos. */
  text: boolean;
  /** Seta para baixo e para cima movem o texto em vez de virar a página. */
  vertical: boolean;
  /** Pop-up aberto: `text` com um trecho grifável, `word` só com uma palavra (PDF Original). */
  selection: "text" | "word" | null;
  /** Atalhos de uma letra ligados. */
  letters: boolean;
}

export function readerShortcut({ key, shift, ctrl, alt, meta, repeat }: ReaderKey, context: ReaderShortcutContext): ReaderShortcut | null {
  if (alt) return null;
  if (ctrl || meta) return context.text && !shift && !repeat && key.toLowerCase() === "f" ? "search" : null;
  if (key === "Escape") return repeat ? null : "escape";
  if (key === "F1") return repeat || shift ? null : "help";

  if (context.selection) {
    if (context.selection !== "text") return null;
    if (key === "ArrowRight") return shift ? "grow" : "wordNext";
    if (key === "ArrowLeft") return shift ? "shrink" : "wordPrevious";
    if (!context.letters || repeat) return null;
    if (/^[1-5]$/.test(key)) return `color${key}` as ReaderShortcut;
    return key.toLowerCase() === "g" ? "color1" : null;
  }

  if (key === " ") return shift ? "previous" : "next";
  if (!shift) {
    if (key === "ArrowRight" || key === "PageDown") return "next";
    if (key === "ArrowLeft" || key === "PageUp") return "previous";
    if (key === "ArrowDown") return context.vertical ? "down" : "next";
    if (key === "ArrowUp") return context.vertical ? "up" : "previous";
  }
  if (!context.letters || repeat) return null;
  // "?" e "/" dependem do teclado: vale o caractere, com ou sem Shift.
  if (key === "?") return "help";
  if (key === "/") return context.text ? "search" : null;
  if (shift) return null;
  switch (key.toLowerCase()) {
    case "s": return "contents";
    case "m": return "markings";
    case "g": return context.text ? "highlight" : null;
    default: return null;
  }
}

export interface ShortcutHelp { keys: string[]; text: string; /** Some quando os atalhos de uma letra estão desligados. */ letter?: boolean; onlyText?: boolean }

export const READER_SHORTCUT_HELP: ReadonlyArray<{ title: string; items: ReadonlyArray<ShortcutHelp> }> = [
  { title: "Ler", items: [
    { keys: ["→", "Espaço", "Page Down"], text: "Avançar" },
    { keys: ["←", "Shift + Espaço", "Page Up"], text: "Voltar" },
    { keys: ["↓", "↑"], text: "Mover o texto na rolagem e no PDF Original; nas outras páginas, virar" },
    { keys: ["Esc"], text: "Fechar a seleção; sem seleção, mostrar ou esconder os menus (sair do foco)" },
  ] },
  { title: "Encontrar", items: [
    { keys: ["Ctrl + F"], text: "Buscar no livro", onlyText: true },
    { keys: ["/"], text: "Buscar no livro", letter: true, onlyText: true },
    { keys: ["S"], text: "Abrir ou fechar o painel lateral", letter: true },
    { keys: ["M"], text: "Abrir as marcações", letter: true },
  ] },
  { title: "Grifar", items: [
    { keys: ["G"], text: "Começar pela primeira palavra da página", letter: true, onlyText: true },
    { keys: ["→", "←"], text: "Com um trecho escolhido, ir para outra palavra", onlyText: true },
    { keys: ["Shift + →", "Shift + ←"], text: "Aumentar ou diminuir o trecho", onlyText: true },
    { keys: ["1 a 5"], text: "Grifar em amarelo, verde, azul, rosa ou roxo", letter: true, onlyText: true },
  ] },
  { title: "Ajuda", items: [
    { keys: ["F1"], text: "Mostrar estes atalhos" },
    { keys: ["?"], text: "Mostrar estes atalhos", letter: true },
  ] },
];
