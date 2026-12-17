/**
 * Cartão de figura do PDF (15/12/2026, Estudo 2.0 ideia L3): um recorte de uma página do PDF Original com partes cobertas, para
 * lembrar o que falta num diagrama ou num mapa. Tudo fica neste aparelho: a imagem vai no próprio cartão, como as imagens
 * anexadas; as partes, em frações da imagem. Não entra na Batalha, no simulado nem nos arquivos de deck.
 */
import type { PdfFigureImage, PdfFigureRegion } from "@/src/domain/reader/pdfFigure";
import {
  FLASHCARD_LIMITS, Flashcard, FlashcardOcclusion, FlashcardSnapshot, flashcardKind, isFigureImage, newFlashcardSource, validFlashcardFigure,
} from "@/src/domain/types/flashcards";

export const FIGURE_LIMITS = Object.freeze({
  areas: FLASHCARD_LIMITS.maxAreas,
  /** Menor lado de uma parte ou de um recorte, em fração da imagem: abaixo disso foi um toque, não um arraste. */
  minSide: 0.02,
  /** Cartões de figura por conta neste aparelho: cada um leva a imagem dentro do estudo, que é regravado a cada revisão. */
  cards: 40,
  /** Soma das imagens de figura da conta neste aparelho, em caracteres (cerca de 12 MB). */
  totalChars: 12_000_000,
  prompt: 240,
  note: 2_000,
});

export const FIGURE_DEFAULT_PROMPT = "O que está coberto na figura?";
/** Página inteira, quando a pessoa não recorta. */
export const FULL_FIGURE: PdfFigureRegion = Object.freeze({ x: 0, y: 0, width: 1, height: 1 });

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Retângulo entre o ponto onde o arraste começou e onde terminou (frações), cortado na figura; `null` se for pequeno demais. */
export function rectBetween(start: { x: number; y: number }, end: { x: number; y: number }, minSide: number = FIGURE_LIMITS.minSide): FlashcardOcclusion | null {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return null;
  const x0 = clamp(Math.min(start.x, end.x)), x1 = clamp(Math.max(start.x, end.x));
  const y0 = clamp(Math.min(start.y, end.y)), y1 = clamp(Math.max(start.y, end.y));
  if (x1 - x0 < minSide || y1 - y0 < minSide) return null;
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  return { x: round(x0), y: round(y0), width: round(Math.min(x1 - x0, 1 - x0)), height: round(Math.min(y1 - y0, 1 - y0)) };
}

/** Mais uma parte coberta; acima do limite, explica. */
export function withArea(areas: readonly FlashcardOcclusion[], area: FlashcardOcclusion): FlashcardOcclusion[] {
  if (areas.length >= FIGURE_LIMITS.areas) throw new Error(`Cubra até ${FIGURE_LIMITS.areas} partes numa figura.`);
  return [...areas, area];
}

export const withoutArea = (areas: readonly FlashcardOcclusion[], index: number): FlashcardOcclusion[] => areas.filter((_, at) => at !== index);

/** Tamanho do número de cada parte, em pixels, no verso do cartão e no editor. */
export const FIGURE_BADGE = Object.freeze({ width: 22, height: 18 });

type PixelBox = { left: number; top: number; right: number; bottom: number };
// Encostar não é sobrepor; a folga absorve o arredondamento das frações.
const overlaps = (a: PixelBox, b: PixelBox) => a.left < b.right - 0.01 && b.left < a.right - 0.01 && a.top < b.bottom - 0.01 && b.top < a.bottom - 0.01;

/**
 * Onde fica o número de cada parte, em pixels da figura mostrada (`width` x `height`): fora de todas as partes e dos números
 * já postos (acima, à esquerda, abaixo ou à direita da parte), para não esconder o começo da resposta no verso (17/12/2026).
 * Sem lugar livre dentro da figura, fica no canto de dentro da própria parte (`inside`).
 */
export function figureBadgePositions(areas: readonly FlashcardOcclusion[], width: number, height: number, badge: { width: number; height: number } = FIGURE_BADGE): { left: number; top: number; inside: boolean }[] {
  const { width: w, height: h } = badge;
  const boxes: PixelBox[] = areas.map(area => {
    const left = area.x * width, top = area.y * height;
    return { left, top, right: left + area.width * width, bottom: top + area.height * height };
  });
  const placed: PixelBox[] = [];
  return boxes.map(box => {
    const spots: [number, number][] = [
      [box.left, box.top - h], [box.left - w, box.top], [box.left, box.bottom], [box.right, box.top],
      [box.right - w, box.top - h], [box.right - w, box.bottom], [box.left - w, box.bottom - h], [box.right, box.bottom - h],
    ];
    for (const [left, top] of spots) {
      const spot = { left, top, right: left + w, bottom: top + h };
      if (left < -0.01 || top < -0.01 || spot.right > width + 0.01 || spot.bottom > height + 0.01) continue;
      if (boxes.some(other => overlaps(spot, other)) || placed.some(other => overlaps(spot, other))) continue;
      placed.push(spot);
      return { left, top, inside: false };
    }
    return { left: box.left, top: box.top, inside: true };
  });
}

/** Cartões de figura da conta neste aparelho e o espaço que as imagens deles ocupam. */
export function figureUsage(snapshot: Pick<FlashcardSnapshot, "cards">): { cards: number; chars: number } {
  const figures = snapshot.cards.filter(card => flashcardKind(card) === "occlusion");
  return { cards: figures.length, chars: figures.reduce((sum, card) => sum + (card.imageUrl?.length ?? 0), 0) };
}

/** Por que não dá para criar mais um cartão de figura (ou `null`, se dá). `extraChars`: a imagem do novo cartão, quando já se sabe. */
export function figureLimitMessage(snapshot: Pick<FlashcardSnapshot, "cards">, extraChars = 0): string | null {
  const usage = figureUsage(snapshot);
  if (usage.cards >= FIGURE_LIMITS.cards) return `Você já tem ${FIGURE_LIMITS.cards} cartões de figura neste aparelho. Exclua algum para criar outro.`;
  if (usage.chars + extraChars > FIGURE_LIMITS.totalChars) return "As figuras já ocupam todo o espaço reservado a elas neste aparelho. Exclua algum cartão de figura ou recorte uma parte menor.";
  return null;
}

export interface FigureCardInput {
  id: string;
  deckId: string;
  book: { id: string; title: string };
  page: number;
  image: PdfFigureImage;
  areas: readonly FlashcardOcclusion[];
  prompt: string;
  note: string;
  now: number;
}

/** O cartão pronto para revisar hoje, com a página de origem para "Ver no livro". */
export function figureFlashcard(input: FigureCardInput): Flashcard {
  const prompt = input.prompt.replace(/\s+/g, " ").trim(), note = input.note.trim();
  if (prompt.length > FIGURE_LIMITS.prompt) throw new Error(`Use até ${FIGURE_LIMITS.prompt} caracteres na pergunta.`);
  if (note.length > FIGURE_LIMITS.note) throw new Error("Use até 2.000 caracteres na nota.");
  if (!isFigureImage(input.image.dataUrl)) throw new Error("A figura ficou grande demais para guardar. Recorte uma parte menor da página.");
  const figure = { width: input.image.width, height: input.image.height, page: input.page, areas: input.areas.map(area => ({ ...area })) };
  if (!validFlashcardFigure(figure)) throw new Error(input.areas.length ? "Alguma parte coberta saiu da figura. Desfaça e desenhe de novo." : "Cubra pelo menos uma parte da figura.");
  const statement = prompt || FIGURE_DEFAULT_PROMPT;
  return {
    id: input.id,
    deckId: input.deckId,
    kind: "occlusion",
    title: `Figura da página ${input.page}`,
    statement,
    explanation: note,
    imageUrl: input.image.dataUrl,
    figure,
    front: statement,
    back: note,
    difficulty: "MEDIUM",
    tags: ["figura"],
    status: "approved",
    interval: 1,
    repetition: 0,
    easeFactor: 2.5,
    dueAt: input.now,
    source: newFlashcardSource({ kind: "manual", bookId: input.book.id, sourcePage: input.page, anchor: { version: 1, kind: "pdf-page", sourcePage: input.page } }),
    createdAt: input.now,
    updatedAt: input.now,
  };
}
