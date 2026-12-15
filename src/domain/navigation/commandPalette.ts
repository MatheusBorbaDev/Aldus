/**
 * Paleta de comandos (A1, 09/12/2026): um índice curado dos lugares do app, buscável por nome, sinônimo e descrição.
 * Curado de propósito: poucos destinos, cada um com um caminho que existe hoje; nada de abrir a tela errada no primeiro resultado.
 * A busca é determinística (mesma consulta, mesma ordem) e não sai do aparelho.
 */

export type PaletteGroup = "Ler" | "Estudar" | "Organizar" | "Conta" | "Ajuda" | "Administração";
export type PaletteRequirement = "admin" | "community" | "schools" | "classes" | "android";

export interface PaletteDestination {
  id: string;
  title: string;
  description: string;
  group: PaletteGroup;
  href: string;
  keywords: readonly string[];
  requires?: PaletteRequirement;
}

export interface PaletteAccess {
  admin: boolean;
  community: boolean;
  schools: boolean;
  classes: boolean;
  android: boolean;
}

export const PALETTE_GROUP_ORDER: readonly PaletteGroup[] = ["Ler", "Estudar", "Organizar", "Conta", "Ajuda", "Administração"];

export const PALETTE_DESTINATIONS: readonly PaletteDestination[] = [
  { id: "library", title: "Biblioteca", description: "Seus livros, coleções e importação", group: "Ler", href: "/library", keywords: ["livros", "estante", "importar", "epub", "pdf", "inicio"] },
  { id: "discover", title: "Descobrir", description: "Vitrine do catálogo e Sortear um livro", group: "Ler", href: "/search", keywords: ["vitrine", "sortear", "sugestoes", "indicacao", "procurar"] },
  { id: "catalog", title: "Catálogo de livros", description: "Buscar um livro pelo título ou autor", group: "Ler", href: "/catalog", keywords: ["buscar livro", "autor", "titulo"] },
  { id: "sources", title: "Minhas bibliotecas", description: "Catálogos OPDS e fontes que você adicionou", group: "Ler", href: "/sources", keywords: ["fontes", "opds", "catalogos", "drive"] },
  { id: "device-books", title: "Livros do aparelho", description: "Pastas do Android e importação em lote", group: "Ler", href: "/import/device", keywords: ["pastas", "importar", "arquivos", "celular"], requires: "android" },
  { id: "today", title: "Hoje", description: "Sua leitura e suas revisões deste dia", group: "Ler", href: "/today", keywords: ["painel", "dia", "tempo", "sequencia", "continuar"] },
  { id: "diary", title: "Diário de leitura", description: "Calendário, sessões e meta do ano", group: "Ler", href: "/diary", keywords: ["calendario", "sessoes", "meta", "sequencia", "historico"] },
  { id: "stats", title: "Estatísticas de leitura", description: "Tempo, sequência e livros concluídos", group: "Ler", href: "/stats", keywords: ["numeros", "graficos", "tempo", "paginas"] },
  { id: "study", title: "Estudo", description: "Decks de flashcards e revisão", group: "Estudar", href: "/study", keywords: ["flashcards", "cartoes", "decks", "revisar"] },
  { id: "study-today", title: "Revisões de hoje", description: "A fila do dia entre todos os decks", group: "Estudar", href: "/study/today", keywords: ["hoje", "revisao", "fila", "flashcards", "srs"] },
  { id: "deck-import", title: "Importar flashcards", description: "De uma planilha, do Anki ou do Quizlet", group: "Estudar", href: "/decks/import", keywords: ["csv", "anki", "quizlet", "deck", "importar", "planilha"] },
  { id: "mock-exam", title: "Simulado", description: "Uma prova com os seus flashcards", group: "Estudar", href: "/study/exam", keywords: ["prova", "vestibular", "teste", "questoes", "cronometro"] },
  { id: "vocabulary", title: "Vocabulário", description: "Palavras que você consultou em Definir", group: "Estudar", href: "/study/vocabulary", keywords: ["palavras", "dicionario", "definir", "significado"] },
  { id: "entities", title: "Personagens e conceitos", description: "Fichas suas sobre os livros, com os trechos", group: "Estudar", href: "/study/entities", keywords: ["personagens", "conceitos", "fichas", "literatura", "vestibular"] },
  { id: "annotations", title: "Todas as anotações", description: "Grifos e notas de todos os livros; exportar", group: "Estudar", href: "/annotations", keywords: ["grifos", "notas", "destaques", "marcacoes", "exportar", "readwise"] },
  { id: "vestibular", title: "Leituras de vestibular", description: "As obras que cada vestibular pede", group: "Estudar", href: "/vestibular", keywords: ["enem", "fuvest", "obras", "lista"] },
  { id: "battle", title: "Batalha", description: "Partida de flashcards", group: "Estudar", href: "/battle", keywords: ["jogo", "duelo", "competir"] },
  { id: "classes", title: "Turmas", description: "Suas turmas na escola", group: "Estudar", href: "/schools", keywords: ["escola", "professor", "alunos", "classe"], requires: "classes" },
  { id: "teacher", title: "Para professores", description: "Pedir acesso de professor", group: "Estudar", href: "/schools/teacher", keywords: ["escola", "professor", "docente"], requires: "schools" },
  { id: "community", title: "Comunidade", description: "Perfil, pessoas, clubes e fóruns", group: "Organizar", href: "/community", keywords: ["clubes", "forum", "amigos", "perfil", "pessoas"], requires: "community" },
  { id: "goodreads", title: "Importar do Goodreads", description: "Trazer sua estante por arquivo CSV", group: "Organizar", href: "/import/goodreads", keywords: ["csv", "estante", "importar"] },
  { id: "sync", title: "Sincronização", description: "Estado da sincronização entre aparelhos", group: "Organizar", href: "/preferences?section=sync", keywords: ["sincronizar", "nuvem", "aparelhos", "backup"] },
  { id: "app-theme", title: "Tema do aplicativo", description: "Claro, escuro e paleta de cores", group: "Organizar", href: "/preferences?section=appearance", keywords: ["escuro", "claro", "cores", "aparencia", "modo noturno"] },
  { id: "comfort", title: "Conforto durante a leitura", description: "Sinais de movimento durante a leitura", group: "Organizar", href: "/preferences?section=comfort", keywords: ["movimento", "carro", "onibus", "sensores"], requires: "android" },
  { id: "notices", title: "Avisos", description: "Sincronização, importações e revisões do dia", group: "Conta", href: "/notices", keywords: ["notificacoes", "alertas", "sino", "importacao", "pendencias"] },
  { id: "account-hub", title: "Conta", description: "Todos os ajustes da sua conta", group: "Conta", href: "/settings", keywords: ["ajustes", "configuracoes", "preferencias"] },
  { id: "account", title: "Minha conta", description: "Perfil, nome de usuário e e-mail", group: "Conta", href: "/account", keywords: ["perfil", "usuario", "email"] },
  { id: "edit-profile", title: "Editar perfil", description: "Nome, foto e apresentação", group: "Conta", href: "/account/edit-profile", keywords: ["foto", "nome", "bio"] },
  { id: "change-password", title: "Trocar senha", description: "Definir uma nova senha", group: "Conta", href: "/account/change-password", keywords: ["senha", "seguranca"] },
  { id: "plan", title: "Meu Plano", description: "Plano, limites e armazenamento", group: "Conta", href: "/plan", keywords: ["pro", "assinatura", "cota", "armazenamento"] },
  { id: "export", title: "Exportar", description: "Grifos e notas, lista da biblioteca, tempo de leitura, flashcards e organização", group: "Conta", href: "/export", keywords: ["exportar", "baixar", "backup", "csv", "markdown", "pdf", "word", "goodreads", "readwise"] },
  { id: "diagnostics", title: "Diagnóstico", description: "Versão, sincronização e espaço, para copiar ao suporte", group: "Ajuda", href: "/diagnostics", keywords: ["diagnostico", "relatorio", "suporte", "versao", "problema", "copiar"] },
  { id: "support", title: "Ajuda e feedback", description: "Relatar um problema ou sugerir algo", group: "Ajuda", href: "/support", keywords: ["ajuda", "suporte", "erro", "problema", "sugestao", "bug"] },
  { id: "beta", title: "O que esperar desta beta", description: "Limites e novidades da beta", group: "Ajuda", href: "/beta", keywords: ["beta", "novidades", "teste"] },
  { id: "privacy-data", title: "Privacidade e Dados", description: "Seus dados, exportação e exclusão", group: "Ajuda", href: "/legal/data", keywords: ["privacidade", "lgpd", "dados", "excluir conta"] },
  { id: "legal", title: "Legal e informações", description: "Termos, privacidade e licenças", group: "Ajuda", href: "/legal", keywords: ["termos", "politica", "licencas", "direitos"] },
  { id: "version", title: "Versão do aplicativo", description: "Versão e build para relatar problemas", group: "Ajuda", href: "/legal/version", keywords: ["versao", "build", "atualizacao"] },
  { id: "admin", title: "Aldus Admin", description: "Painel de administração", group: "Administração", href: "/admin", keywords: ["administracao", "painel", "moderacao", "contas"], requires: "admin" },
];

/** Minúsculas e sem acentos, para "estatistica" achar "Estatísticas". */
export function foldText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
}

export function allowedDestinations(access: PaletteAccess, destinations: readonly PaletteDestination[] = PALETTE_DESTINATIONS): PaletteDestination[] {
  return destinations.filter(destination => !destination.requires || access[destination.requires]);
}

/** Pontuação de uma consulta já dobrada; 0 = não aparece. Título vale mais que sinônimo, que vale mais que descrição. */
function score(destination: PaletteDestination, query: string): number {
  const title = foldText(destination.title);
  if (title === query) return 100;
  if (title.startsWith(query)) return 90;
  const words = title.split(" ");
  if (words.some(word => word.startsWith(query))) return 80;
  if (title.includes(query)) return 70;
  const keywords = destination.keywords.map(foldText);
  if (keywords.some(keyword => keyword === query || keyword.startsWith(query))) return 60;
  if (keywords.some(keyword => keyword.includes(query))) return 50;
  const description = foldText(destination.description);
  if (description.split(" ").some(word => word.startsWith(query))) return 40;
  // Várias palavras ("exportar grifos"): todas precisam aparecer em algum lugar do destino.
  const terms = query.split(" ");
  if (terms.length > 1) {
    const haystack = [title, description, ...keywords].join(" ");
    if (terms.every(term => haystack.includes(term))) return 30;
  }
  return 0;
}

/**
 * Sem consulta: os recentes primeiro (na ordem de uso), depois os demais na ordem curada.
 * Com consulta: por pontuação; no empate, recentes antes e depois a ordem curada. Nunca reordena ao acaso.
 */
export function searchDestinations(query: string, destinations: readonly PaletteDestination[], recentIds: readonly string[] = []): PaletteDestination[] {
  const folded = foldText(query);
  const recentRank = (id: string) => { const index = recentIds.indexOf(id); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
  const curated = (id: string) => destinations.findIndex(destination => destination.id === id);
  if (!folded) {
    return [...destinations].sort((a, b) => recentRank(a.id) - recentRank(b.id) || curated(a.id) - curated(b.id));
  }
  return destinations
    .map(destination => ({ destination, points: score(destination, folded) }))
    .filter(entry => entry.points > 0)
    .sort((a, b) => b.points - a.points || recentRank(a.destination.id) - recentRank(b.destination.id) || curated(a.destination.id) - curated(b.destination.id))
    .map(entry => entry.destination);
}

export const PALETTE_RECENT_LIMIT = 5;

/** O destino aberto vai para o topo; sem repetição; só ids conhecidos; no máximo cinco. */
export function rememberRecent(recentIds: readonly string[], id: string, known: readonly PaletteDestination[] = PALETTE_DESTINATIONS): string[] {
  const valid = new Set(known.map(destination => destination.id));
  if (!valid.has(id)) return recentIds.filter(entry => valid.has(entry)).slice(0, PALETTE_RECENT_LIMIT);
  return [id, ...recentIds.filter(entry => entry !== id && valid.has(entry))].slice(0, PALETTE_RECENT_LIMIT);
}

/** A busca de livros só aparece com duas letras ou mais, como na barra lateral; o texto vai para a URL do catálogo, cortado em 200. */
export function catalogSearchHref(query: string): { pathname: "/catalog"; params: { q: string } } | null {
  const text = query.trim();
  return text.length >= 2 ? { pathname: "/catalog", params: { q: text.slice(0, 200) } } : null;
}

/** Ctrl+K no Windows/Linux, Cmd+K no Mac; sem Shift/Alt, para não roubar outros atalhos. */
export function isPaletteShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey?: boolean; altKey?: boolean }): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k";
}
