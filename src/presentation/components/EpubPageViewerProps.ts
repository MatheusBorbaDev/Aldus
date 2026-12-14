import { StoredChapter } from "@/src/domain/entities/LibraryBook";
import { TextReadingAnchor } from "@/src/domain/types/readingAnchor";
import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import type { ReaderKey } from "@/src/domain/reader/readerShortcuts";
import { ReaderNavigationOrigin } from "@/src/utils/readerNavigationDiagnostics";

/** `studySelectAt`: pressionar e segurar em (x, y) do documento seleciona a palavra; `studyDragTo`: o dedo arrastado estende o trecho até (x, y) (`final` ao soltar); `studyAdjust`: aumenta/diminui o trecho pelas pontas ou pega a frase. */
export type ReaderStudyAdjust = "growStart" | "growEnd" | "shrinkStart" | "shrinkEnd" | "sentence";
export interface ReaderStudyRequest { id: number; type: "studyCapture" | "studyNavigate" | "studySelection" | "studySelectAt" | "studyAdjust" | "studyDragTo" | "studyMouseSelection" | "studyKeyboardWord" | "studySearch" | "studySearchGo"; anchor?: TextReadingAnchor; enabled?: boolean; x?: number; y?: number; op?: ReaderStudyAdjust | "first" | "next" | "previous" | "shrink"; final?: boolean; /** Busca no livro: o termo, ou onde está o trecho escolhido na lista. */ query?: string; section?: number; start?: number; end?: number }
export interface ReaderStudyResult { id: number; type: "study"; status: "captured" | "exact" | "relocated" | "ambiguous" | "missing" | "error" | "rendered" | "unsupported" | "searched" | "found"; anchor?: TextReadingAnchor; /** Trecho legível (quebras de linha entre parágrafos e linhas); a âncora guarda o texto cru. */ text?: string; /** Palavra ou expressão curta: a frase do livro em volta e onde ela começa (Vocabulário). */ sentence?: { text: string; at: number } | null; pageNumber?: number; message?: string; missing?: number; ambiguous?: number; total?: number; results?: BookSearchMatch[] }
/** Um trecho achado na busca do livro: `section` é a ordem do capítulo no documento; posições no texto desse capítulo. */
export interface BookSearchMatch { section: number; chapterId: string; start: number; end: number; before: string; match: string; after: string }
export interface BookSearch { query: string; status: "searching" | "done" | "error"; total: number; results: Array<BookSearchMatch & { chapterTitle: string | null }>; /** Trecho aberto por último. */ opened: number | null; message?: string }

/** PC (30/11/2026): o que o mouse e o teclado fizeram dentro do documento do livro. */
export type ReaderDesktopInput =
  | { event: "turn"; direction: -1 | 1 }
  | { event: "menus" | "select" | "dismiss" }
  | { event: "place"; low: boolean }
  | ({ event: "key" } & ReaderKey);
/** PC: rolar o texto (rolagem) ou a página ampliada (PDF Original). `by` em pontos ou em telas; no PDF em páginas, na borda vira a página. */
export interface ReaderScrollRequest { id: number; by: number; unit: "px" | "screen" }

export interface EpubPageInfo {
  pageNumber: number;
  totalPages: number;
  chapterIndex: number;
  chapterTitle: string;
  layoutReady?: boolean;
  readingAnchor?: TextReadingAnchor | null;
  anchorRestoreStatus?: "exact" | "relocated" | "missing" | "ambiguous" | null;
  operationId?: number;
  origin?: ReaderNavigationOrigin;
  currentPage?: number;
  targetPage?: number;
  chapterLocations?: Array<{ chapterIndex: number; pageNumber: number; title: string }>;
}

export type EpubNavigationRequest = {
  id: number;
  origin?: ReaderNavigationOrigin;
} & ({ direction: -1 | 1; pageNumber?: never } | { pageNumber: number; direction?: never });

export interface EpubPageViewerProps {
  chapters: StoredChapter[];
  pageNumber: number;
  initialRestorePending?: boolean;
  restoreTargetReady?: boolean;
  restoreTextAnchor?: TextReadingAnchor | null;
  navigationRequest?: EpubNavigationRequest | null;
  fontSize: number;
  fontFamily: string;
  /** @font-face embutido da fonte extra escolhida (03/12/2026), ou null; chega à página à parte e não a recarrega. */
  fontFace?: string | null;
  marginSize: number;
  lineHeight?: number;
  paragraphSpacing?: number;
  maxWidth?: number;
  alignment?: "left" | "justify";
  allowTextSelection?: boolean;
  textColor: string;
  backgroundColor: string;
  /** Valor de `background-image` da página (textura de papel); `none` ou ausente desliga. Não remonta o documento. */
  pageSurfaceImage?: string;
  /** Virada de página já resolvida com o reduzir movimento do sistema (Fase D). Ausente = deslizar. */
  pageTurn?: "none" | "slide" | "flip";
  /** Rolagem contínua (Fase E): o livro numa coluna vertical. Ausente = páginas. */
  readingFlow?: "paged" | "scroll";
  /** PC: duas páginas lado a lado no modo página (só a Web usa). */
  spread?: boolean;
  /** PC (só a Web usa): mouse e teclado do documento. `letters`: atalhos de uma letra ligados. */
  desktop?: { letters: boolean } | null;
  onDesktopInput?: (input: ReaderDesktopInput) => void;
  scrollRequest?: ReaderScrollRequest | null;
  /** Na rolagem, toque sem arrastar e pressionar e segurar chegam do documento (não há zonas de toque por cima). */
  onDocumentTap?: () => void;
  onDocumentLongPress?: (x: number, y: number) => void;
  onPageInfo: (info: EpubPageInfo) => void;
  studyRequest?: ReaderStudyRequest | null;
  onStudyResult?: (result: ReaderStudyResult) => void;
  studyHighlights?: Highlight[];
}
