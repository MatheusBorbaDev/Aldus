/**
 * Ajuda de cada tela (A2 do plano Bitlab, 09/12/2026): "o que esta tela faz" e o caminho recomendado, onde a dúvida aparece.
 * Cada frase foi conferida no código da tela em 09/12; ao mudar a tela, mude a ajuda junto (o teste confere os rótulos citados).
 * Texto público: muda só com o OK do dono. Nada aqui sai do aparelho.
 */
import { foldText } from "@/src/domain/navigation/commandPalette";

export type HelpKey = "general" | "library" | "discover" | "study" | "annotations" | "account" | "admin";

export interface HelpTopic {
  key: HelpKey;
  title: string;
  /** Uma linha: para que serve a tela. */
  purpose: string;
  /** O caminho recomendado, em ordem. */
  steps: readonly string[];
  /** Destinos da paleta (ids) que a ajuda oferece abrir. */
  related: readonly string[];
  /** Rótulos que a tela precisa ter para a ajuda continuar verdadeira (conferidos no teste). */
  mentions: readonly string[];
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    key: "library",
    title: "Biblioteca",
    purpose: "Seus livros, com busca, filtros e coleções. É daqui que cada livro abre.",
    steps: [
      "Toque em + para importar um arquivo, conectar o Google Drive, adicionar uma biblioteca por link ou buscar um livro no catálogo.",
      "Busque por título, autor, série ou coleção. Os botões logo abaixo filtram por situação, como Lendo ou Concluídos.",
      "Toque num livro para abrir. A leitura volta de onde você parou.",
      "Em ⋯ ficam Selecionar livros, Coleções, Diário de leitura, Estatísticas de leitura e Todas as anotações.",
    ],
    related: ["diary", "stats", "annotations", "sources"],
    mentions: ["Adicionar livros", "Mais opções da biblioteca", "Importar arquivo", "Conectar Google Drive", "Adicionar biblioteca por link", "Buscar qualquer livro", "Selecionar livros", "Coleções", "Diário de leitura", "Estatísticas de leitura", "Todas as anotações", "Buscar por título, autor, série ou coleção", "Lendo", "Concluídos"],
  },
  {
    key: "discover",
    title: "Descobrir",
    purpose: "Qualquer livro, só as informações: busque, sorteie e guarde na Biblioteca mesmo sem o arquivo.",
    steps: [
      "Busque por título, autor ou ISBN.",
      "Sem saber o que ler? Navegue pelas prateleiras ou toque em Sortear um livro.",
      "Na ficha, diga como você tem o livro (físico, e-book de outra loja ou audiolivro) e se quer ler, está lendo ou já leu. Ele entra na Biblioteca sem arquivo.",
      "Só o texto buscado ou a categoria escolhida sai do aparelho.",
    ],
    related: ["library", "sources"],
    mentions: ["Título, autor ou ISBN", "Sortear um livro", "Como você tem este livro?", "Só o texto buscado ou a categoria escolhida sai do aparelho."],
  },
  {
    key: "study",
    title: "Estudo",
    purpose: "Revise o que você leu com flashcards, no seu ritmo.",
    steps: [
      "Quando há revisões, Revisar abre a fila do dia com os flashcards de todos os decks.",
      "Novo deck cria um deck. Criar flashcard adiciona um cartão a um deck.",
      "Em Seus livros, cada livro tem um caderno com grifos, flashcards e capítulos.",
      "Mais ferramentas traz Gerar do livro (rascunhos a partir dos capítulos, sem IA) e Batalha.",
      "Leituras de vestibular mostra as obras que cada prova pede.",
    ],
    related: ["study-today", "vestibular", "annotations"],
    mentions: ["Revisar", "Novo deck", "Criar flashcard", "Seus livros", "Mais ferramentas", "Gerar do livro", "sem IA", "Batalha", "Leituras de vestibular"],
  },
  {
    key: "annotations",
    title: "Todas as anotações",
    purpose: "Grifos, notas e marcadores de todos os livros num lugar só.",
    steps: [
      "Busque em trechos, notas e nomes de livros.",
      "Em Mostrar, escolha Tudo, Fixados, Grifos ou Marcadores.",
      "Toque numa anotação para abrir o livro dela.",
      "Exportar grifos e notas gera um arquivo de todos os livros: Markdown, CSV para o Readwise, texto simples, Word ou PDF.",
      "Para exportar só algumas, marque as que quer e toque em Exportar marcadas. No celular, toque antes em Selecionar.",
    ],
    related: ["library", "study"],
    mentions: ["Buscar em trechos, notas e livros", "Mostrar", "Tudo", "Fixados", "Grifos", "Marcadores", "Exportar grifos e notas", "Exportar marcadas", "Selecionar"],
  },
  {
    key: "account",
    title: "Conta",
    purpose: "Sua conta e plano, a leitura e a aparência, as fontes de livros e a privacidade.",
    steps: [
      "Minha conta e Meu Plano ficam no topo.",
      "Sincronização mostra o estado da biblioteca entre os seus aparelhos.",
      "Tema do aplicativo muda as cores do app. Preferências do leitor mudam o livro.",
      "Ajuda e feedback envia um problema ou uma sugestão. Privacidade e Dados fica no fim.",
    ],
    related: ["sync", "app-theme", "support", "privacy-data", "version"],
    mentions: ["Minha conta", "Meu Plano", "Sincronização", "Tema do aplicativo", "Preferências do leitor", "Ajuda e feedback", "Privacidade e Dados"],
  },
  {
    key: "admin",
    title: "Aldus Admin",
    purpose: "O painel de quem administra o Aldus. O servidor confere a permissão a cada consulta.",
    steps: [
      "Escolha a seção no menu: Usuários, Visão Geral, Métricas e as demais.",
      "Em Usuários, busque a conta e abra a visão completa para agir.",
      "Auditoria lista as operações administrativas por período.",
    ],
    related: ["version"],
    mentions: ["Usuários", "Visão Geral", "Métricas", "Auditoria"],
  },
  {
    key: "general",
    title: "Como se localizar no Aldus",
    purpose: "Atalhos para achar qualquer tela e a ajuda de cada uma.",
    steps: [
      "Ir para leva a qualquer tela: no PC, Ctrl+K (Cmd+K no Mac) ou o botão na barra lateral; no celular, o botão no topo de Descobrir.",
      "O botão ? no topo de uma tela abre a ajuda dela. No PC, a tecla F1 faz o mesmo.",
      "Dentro do livro, no PC, a tecla ? mostra os atalhos de leitura.",
    ],
    related: ["support", "beta"],
    mentions: [],
  },
];

export function helpTopic(key: HelpKey): HelpTopic {
  return HELP_TOPICS.find(topic => topic.key === key) ?? HELP_TOPICS.find(topic => topic.key === "general")!;
}

/** Qual ajuda o F1 abre em cada rota (segmentos do expo-router). Telas sem ajuda própria abrem a geral. */
export function helpKeyForRoute(segments: readonly string[]): HelpKey {
  const route = segments.filter(segment => !segment.startsWith("("));
  switch (route[0]) {
    case "library": return "library";
    case "search": return "discover";
    case "study": return route.length === 1 ? "study" : "general";
    case "annotations": return "annotations";
    case "settings": return "account";
    case "admin": return "admin";
    default: return "general";
  }
}

/** Busca na ajuda de todas as telas, sem acento; a tela atual vem primeiro, as demais na ordem do índice. */
export function searchHelp(query: string, current: HelpKey, topics: readonly HelpTopic[] = HELP_TOPICS): HelpTopic[] {
  const folded = foldText(query);
  const ordered = [...topics].sort((a, b) => Number(b.key === current) - Number(a.key === current));
  if (!folded) return ordered;
  const terms = folded.split(" ");
  return ordered.filter(topic => {
    const haystack = foldText([topic.title, topic.purpose, ...topic.steps].join(" "));
    return terms.every(term => haystack.includes(term));
  });
}

/** F1, sem modificadores. */
export function isHelpShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey?: boolean; shiftKey?: boolean }): boolean {
  return event.key === "F1" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}
