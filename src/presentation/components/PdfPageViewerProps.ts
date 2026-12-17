import type { ReaderScrollRequest } from "@/src/presentation/components/EpubPageViewerProps";
import { PdfFitMode } from "@/src/domain/types/pdfReader";
import type { PdfFlow } from "@/src/domain/reader/pdfScroll";
import type { PdfWordFound, PdfWordRequest } from "@/src/domain/reader/pdfWord";
import type { PdfFigureImage, PdfFigureRequest } from "@/src/domain/reader/pdfFigure";

export type PdfPageMode = "single" | "double";

export function getPdfPageMode(fileName: string): PdfPageMode {
  return fileName.toLowerCase() === "weber-etica.pdf" ? "double" : "single";
}

export interface PdfPageViewerProps {
  uri: string;
  pageNumber: number;
  pageMode: PdfPageMode;
  fitMode: PdfFitMode;
  zoom: number;
  rotation: number;
  onTotalPages: (totalPages: number) => void;
  /** Rolagem contínua (Fase E). Ausente = página a página. */
  flow?: PdfFlow;
  /** Página no topo da tela quando a rolagem para (só na rolagem contínua). */
  onScrollPage?: (pageNumber: number, offset: number) => void;
  /** Toque sem arrastar sobre a página (só na rolagem contínua, onde não há zonas de toque). */
  onTap?: () => void;
  /** Pressionar e segurar na rolagem contínua ou, nas páginas, fora das zonas de toque: ponto em coordenadas do visualizador. */
  onLongPress?: (x: number, y: number) => void;
  /** Pedido da palavra no ponto (x, y) do visualizador; a resposta traz o mesmo `id`. `null` = não deu para ler a página. */
  wordRequest?: PdfWordRequest | null;
  onWord?: (id: number, found: PdfWordFound | null) => void;
  /** Imagem de uma página (ou de um recorte) para o cartão de figura (15/12/2026); a resposta traz o mesmo `id`. `null` = não deu. */
  figureRequest?: PdfFigureRequest | null;
  onFigure?: (id: number, image: PdfFigureImage | null) => void;
  /** PC (30/11/2026, só a Web usa): barras de rolagem só quando precisa, roda do mouse e setas. */
  desktop?: boolean;
  /** PC: tenta mostrar duas páginas lado a lado; `onVisiblePages` diz quantas couberam. */
  spread?: boolean;
  onVisiblePages?: (pages: 1 | 2) => void;
  /** PC: a roda ou as setas chegaram à borda da página. */
  onTurn?: (direction: -1 | 1) => void;
  wheelTurns?: boolean;
  scrollRequest?: ReaderScrollRequest | null;
  /** O aviso de site atualizado (Web) ou de falha ao abrir (Android) está na tela; o leitor tira as zonas de toque de cima do botão (auditoria 08/12/2026, M35). */
  onReloadPrompt?: (shown: boolean) => void;
}