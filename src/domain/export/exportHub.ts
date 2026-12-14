/**
 * Hub "Exportar" (plano Bitlab, Onda 2, B3; 10/12/2026): um lugar que diz o que pode sair do Aldus, em que formato e quanto, antes de
 * gerar: grifos, lista da biblioteca, tempo de leitura (14/12/2026) e organização.
 * NÃO INVENTAR DADOS: contagem ainda não lida é `null` ("Contando…"), nunca zero.
 */
const countLabel = (count: number, one: string, many: string) => `${count.toLocaleString("pt-BR")} ${Math.abs(count) === 1 ? one : many}`;

export type ExportHubId = "highlights" | "library" | "reading" | "decks" | "organization";

export interface ExportHubInput {
  /** `null` enquanto lê; erro de leitura vem em `failed`. */
  highlights: { books: number; highlights: number; notes: number; bookmarkNotes: number } | null;
  libraryBooks: number | null;
  /** Tempo medido da conta; `since` quando o limite guardado no aparelho já cortou o começo. */
  reading: { days: number; books: number; since: number | null } | null;
  /** Decks do estudo local da conta; ausente quando a conta não tem flashcards. */
  decks?: { decks: number; cards: number } | null;
  signedIn: boolean;
  failed?: Partial<Record<ExportHubId, string>>;
}

export interface ExportHubItem {
  id: ExportHubId;
  title: string;
  description: string;
  formats: string[];
  /** O que vai sair, contado; `null` enquanto conta. */
  summary: string | null;
  /** Motivo de não dar para exportar agora; `null` quando dá. */
  blocked: string | null;
  action: string;
}

export function exportHubItems(input: ExportHubInput): ExportHubItem[] {
  const h = input.highlights, failed = input.failed ?? {};
  const highlightsSummary = h ? [countLabel(h.books, "livro", "livros"), countLabel(h.highlights, "grifo", "grifos"),
    countLabel(h.notes, "nota", "notas"), ...(h.bookmarkNotes ? [countLabel(h.bookmarkNotes, "nota de marcador", "notas de marcador")] : [])].join(" · ") : null;
  const libraryCount = input.libraryBooks, reading = input.reading;
  return [
    {
      id: "highlights", title: "Grifos e notas", action: "Escolher formato e exportar",
      description: "Todos os livros num arquivo só. Para um livro, use Exportar no caderno do livro.",
      formats: ["Markdown", "CSV (Readwise)", "Texto", "Word", "PDF"],
      summary: highlightsSummary,
      blocked: failed.highlights ?? (h && !h.highlights && !h.bookmarkNotes ? "Nenhum grifo ou nota de marcador ainda." : null),
    },
    {
      id: "library", title: "Lista da biblioteca", action: "Exportar CSV",
      description: "Título, autor, data de entrada, situação, coleções e sua nota e resenha. Nenhum arquivo de livro.",
      formats: ["CSV (Goodreads)"],
      summary: libraryCount === null ? null : countLabel(libraryCount, "livro", "livros"),
      blocked: failed.library ?? (libraryCount === 0 ? "A biblioteca está vazia." : null),
    },
    {
      id: "reading", title: "Tempo de leitura", action: "Exportar planilha",
      description: "Uma linha por dia e livro, com o tempo que o Aldus mediu. Abre no Excel e no Planilhas Google.",
      formats: ["CSV"],
      summary: !input.signedIn || !reading ? null : [countLabel(reading.days, "dia com leitura", "dias com leitura"), countLabel(reading.books, "livro", "livros"),
        ...(reading.since === null ? [] : [`desde ${new Date(reading.since).toLocaleDateString("pt-BR")}`])].join(" · "),
      blocked: !input.signedIn ? "Entre na conta para exportar o tempo de leitura." : failed.reading ?? (reading?.days === 0 ? "Nenhuma leitura medida ainda." : null),
    },
    ...(input.signedIn && input.decks !== undefined ? [{
      id: "decks" as const, title: "Flashcards", action: "Escolher o deck no Estudo",
      description: "Um deck por vez, pela tela dele: planilha que volta para o Aldus, ou texto para o Anki e o Quizlet.",
      formats: ["CSV", "Texto (Anki, Quizlet)"],
      summary: input.decks ? [countLabel(input.decks.decks, "deck", "decks"), countLabel(input.decks.cards, "flashcard", "flashcards")].join(" · ") : null,
      blocked: failed.decks ?? (input.decks?.cards === 0 ? "Nenhum flashcard ainda." : null),
    }] : []),
    {
      id: "organization", title: "Organização da biblioteca", action: "Abrir exportação dos dados",
      description: "Metadados editados, favoritos, coleções, tags, série e estado de leitura. Sem arquivos, progresso ou anotações.",
      formats: ["JSON"],
      summary: libraryCount === null ? null : `${countLabel(libraryCount, "livro", "livros")} na biblioteca`,
      blocked: failed.organization ?? (input.signedIn ? null : "Entre na conta para exportar a organização."),
    },
  ];
}
