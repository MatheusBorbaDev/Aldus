import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { StoredChapter } from "@/src/domain/entities/LibraryBook";
import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import { ReaderPalette } from "@/src/theme/tokens";
import type { PdfWordFound, PdfWordRequest } from "@/src/domain/reader/pdfWord";
import type { PdfFigureImage, PdfFigureRequest } from "@/src/domain/reader/pdfFigure";
import { EpubPageViewerProps, EpubNavigationRequest, EpubPageInfo, ReaderDesktopInput, ReaderScrollRequest, ReaderStudyRequest, ReaderStudyResult } from "@/src/presentation/components/EpubPageViewerProps";
import { PdfPageMode } from "@/src/presentation/components/PdfPageViewerProps";
import { PdfFitMode, PdfReadingMode } from "@/src/domain/types/pdfReader";
import { PdfPageViewer } from "@/src/presentation/components/PdfPageViewer";
import { EpubPageViewer } from "@/src/presentation/components/EpubPageViewer";
import { ReaderContent } from "@/src/presentation/components/ReaderContent";
import { ReadingTouchZones } from "@/src/presentation/components/reader/ReadingTouchZones";
import { epubDiagnosticConsole as console } from "@/src/utils/epubOpenMetrics";

export interface DocumentReaderAdapterProps {
  mimeType: string;
  filePath: string | null;
  chapters: StoredChapter[];
  pdfPage: number;
  pdfPageMode: PdfPageMode;
  pdfFitMode: PdfFitMode;
  pdfZoom: number;
  pdfRotation: number;
  /** Rolagem contínua do PDF Original: sem zonas de toque; o toque do documento mostra os controles. */
  pdfFlow?: "paged" | "scroll";
  onPdfScrollPage?: (pageNumber: number) => void;
  pdfReadingMode: PdfReadingMode;
  pdfReflowChapters: StoredChapter[];
  epubPage: number;
  initialRestorePending?: boolean;
  restoreTargetReady?: boolean;
  restoreTextAnchor?: EpubPageViewerProps["restoreTextAnchor"];
  epubNavigationRequest?: EpubNavigationRequest | null;
  settings: {
    fontSize: number;
    fontFamily: string;
    fontFace?: string | null;
    marginSize: number;
    lineHeight?: number;
    paragraphSpacing?: number;
    maxWidth?: number;
    alignment?: "left" | "justify";
    allowTextSelection?: boolean;
    palette: ReaderPalette;
    theme: string;
    /** `background-image` da página (textura de papel) calculado para o fundo ativo; ausente = sem textura. */
    pageSurfaceImage?: string;
    pageTurn?: "none" | "slide" | "flip";
    readingFlow?: "paged" | "scroll";
    spread?: boolean;
  };
  onPdfTotalPages: (count: number) => void;
  /** PDF Original (30/11/2026): palavra sob o toque longo, para definir e traduzir. */
  pdfWordRequest?: PdfWordRequest | null;
  onPdfWord?: (id: number, found: PdfWordFound | null) => void;
  /** Cartão de figura (15/12/2026): imagem de uma página do PDF Original, desenhada à parte. */
  pdfFigureRequest?: PdfFigureRequest | null;
  onPdfFigure?: (id: number, image: PdfFigureImage | null) => void;
  onEpubPageInfo: (info: EpubPageInfo) => void;
  onProgressChange: (progress: number) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onToggleControls: () => void;
  studyRequest?: ReaderStudyRequest | null;
  onStudyResult?: (result: ReaderStudyResult) => void;
  studyHighlights?: Highlight[];
  studySelecting?: boolean;
  panelOpen?: boolean;
  /** Pressionar e segurar sobre o texto (só EPUB): abre o pop-up de grifo com a palavra. */
  onLongPressText?: (x: number, y: number) => void;
  /** Arrastar depois do toque longo na faixa das zonas de toque; enquanto o gesto dura as zonas continuam montadas. */
  onDragText?: (x: number, y: number, final: boolean, moved: boolean) => void;
  textGesture?: boolean;
  onZoneLongPressText?: (x: number, y: number) => void;
  /** PC (30/11/2026): mouse e teclado. Ausente (celular, tablet, Android) = tudo como antes. */
  desktop?: { letters: boolean } | null;
  /** Teclas do leitor no site; false com outra tela aberta por cima dele (auditoria 08/12/2026, M1). */
  keyboard?: boolean;
  onDesktopInput?: (input: ReaderDesktopInput) => void;
  scrollRequest?: ReaderScrollRequest | null;
  /** PC: duas páginas do PDF Original lado a lado, quando cabem; o visualizador diz quantas está mostrando. */
  pdfSpread?: boolean;
  onPdfVisiblePages?: (pages: 1 | 2) => void;
}

/**
 * Universal Hybrid Document Reader Adapter Factory.
 * Determines document format (PDF vs EPUB) and dispatches to optimized
 * platform-specific renderers (Web canvas / Mobile WebView) while providing
 * unified Instagram Stories-style touch & keyboard navigation zones.
 */
export function DocumentReaderAdapter({
  mimeType,
  filePath,
  chapters,
  pdfPage,
  pdfPageMode,
  pdfFitMode,
  pdfZoom,
  pdfRotation,
  pdfFlow = "paged",
  onPdfScrollPage,
  pdfReadingMode,
  pdfReflowChapters,
  epubPage,
  initialRestorePending,
  restoreTargetReady,
  restoreTextAnchor,
  epubNavigationRequest,
  settings,
  onPdfTotalPages,
  pdfWordRequest,
  onPdfWord,
  pdfFigureRequest,
  onPdfFigure,
  onEpubPageInfo,
  onProgressChange,
  onPreviousPage,
  onNextPage,
  onToggleControls,
  studyRequest,
  onStudyResult,
  studyHighlights,
  studySelecting,
  panelOpen,
  onLongPressText,
  onDragText,
  textGesture,
  onZoneLongPressText,
  desktop = null,
  keyboard = true,
  onDesktopInput,
  scrollRequest,
  pdfSpread,
  onPdfVisiblePages,
}: DocumentReaderAdapterProps) {
  const renderCount = useRef(0);
  // Aviso de site atualizado no PDF Original (Web): sem as zonas de toque por cima, o botão Recarregar recebe o clique (auditoria
  // 08/12/2026, M35); tocar fora dele mostra os controles, pelo próprio visualizador.
  const [pdfReloadPrompt, setPdfReloadPrompt] = useState(false);
  const previousEpubProps = useRef<{
    chapters: StoredChapter[];
    epubPage: number;
    navigationRequest?: EpubNavigationRequest | null;
    onEpubPageInfo: (info: EpubPageInfo) => void;
    fontSize: number;
    fontFamily: string;
    marginSize: number;
    textColor: string;
    backgroundColor: string;
  } | null>(null);
  renderCount.current += 1;
  const isPdf =
    mimeType === "application/pdf" ||
    (filePath ? /\.pdf$/i.test(filePath) : false);

  const isEpub =
    mimeType === "application/epub+zip" ||
    (filePath ? /\.epub$/i.test(filePath) : false) ||
    (!isPdf && chapters.length > 0);

  const epubChapters = isPdf ? pdfReflowChapters : chapters;
  const currentEpubProps = {
    chapters: epubChapters,
    epubPage,
    navigationRequest: epubNavigationRequest,
    onEpubPageInfo,
    fontSize: settings.fontSize,
    fontFamily: settings.fontFamily,
    marginSize: settings.marginSize,
    textColor: settings.palette.text,
    backgroundColor: settings.palette.background,
  };
  const previous = previousEpubProps.current;
  const changedEpubProps = previous
    ? Object.keys(currentEpubProps).filter((key) => !Object.is(
        currentEpubProps[key as keyof typeof currentEpubProps],
        previous[key as keyof typeof previous]
      ))
    : ["initial"];
  previousEpubProps.current = currentEpubProps;
  console.log(`[FORENSIC:DocumentReaderAdapter] t=${performance.timeOrigin + performance.now()} render #${renderCount.current} mime=${mimeType} isEpub=${isEpub} isPdf=${isPdf} epubPage=${epubPage} changedEpubProps=${changedEpubProps.join(",")}`);

  useEffect(() => {
    console.log(`[FORENSIC:DocumentReaderAdapter] t=${performance.timeOrigin + performance.now()} mount`);
    return () => {
      console.log(`[FORENSIC:DocumentReaderAdapter] t=${performance.timeOrigin + performance.now()} unmount`);
    };
  }, []);

  return (
    <View testID="reader-document" style={styles.container}>
      {isPdf && pdfReadingMode === "original" && filePath ? (
        <View style={styles.pdfViewport}>
          <PdfPageViewer
            uri={filePath}
            pageNumber={pdfPage}
            pageMode={pdfPageMode}
            fitMode={pdfFitMode}
            zoom={pdfZoom}
            rotation={pdfRotation}
            onTotalPages={onPdfTotalPages}
            flow={pdfFlow}
            onScrollPage={onPdfScrollPage}
            onTap={onToggleControls}
            onLongPress={onLongPressText}
            wordRequest={pdfWordRequest}
            onWord={onPdfWord}
            figureRequest={pdfFigureRequest}
            onFigure={onPdfFigure}
            desktop={desktop !== null}
            spread={pdfSpread}
            onVisiblePages={onPdfVisiblePages}
            onTurn={direction => direction > 0 ? onNextPage() : onPreviousPage()}
            wheelTurns={!panelOpen}
            scrollRequest={scrollRequest}
            onReloadPrompt={setPdfReloadPrompt}
          />
        </View>
      ) : isEpub || (isPdf && pdfReadingMode === "reflow") ? (
        <View style={styles.epubViewport}>
          <EpubPageViewer
            chapters={epubChapters}
            pageNumber={epubPage}
            initialRestorePending={initialRestorePending}
            restoreTargetReady={restoreTargetReady}
            restoreTextAnchor={restoreTextAnchor}
            navigationRequest={epubNavigationRequest}
            fontSize={settings.fontSize}
            fontFamily={settings.fontFamily}
            fontFace={settings.fontFace ?? null}
            marginSize={settings.marginSize}
            lineHeight={settings.lineHeight}
            paragraphSpacing={settings.paragraphSpacing}
            maxWidth={settings.maxWidth}
            alignment={settings.alignment}
            allowTextSelection={settings.allowTextSelection}
            textColor={settings.palette.text}
            backgroundColor={settings.palette.background}
            pageSurfaceImage={settings.pageSurfaceImage}
            pageTurn={settings.pageTurn}
            readingFlow={settings.readingFlow}
            spread={settings.spread}
            desktop={desktop}
            onDesktopInput={onDesktopInput}
            scrollRequest={scrollRequest}
            onDocumentTap={onToggleControls}
            onDocumentLongPress={onLongPressText}
            onPageInfo={onEpubPageInfo}
            studyRequest={studyRequest}
            onStudyResult={onStudyResult}
            studyHighlights={studyHighlights}
          />
        </View>
      ) : (
        <ReaderContent
          chapters={chapters}
          onProgressChange={onProgressChange}
        />
      )}

      {/* Unified touch zones overlay: Left 30% prev, Center 40% toggle, Right 30% next */}
      {!(desktop && !(isPdf && pdfReadingMode === "original")) && !studySelecting && (!panelOpen || textGesture) && !(isPdf && pdfReadingMode === "original" && (pdfFlow === "scroll" || pdfReloadPrompt)) && !((isEpub || (isPdf && pdfReadingMode === "reflow")) && settings.readingFlow === "scroll") ? <ReadingTouchZones
        onPreviousPage={onPreviousPage}
        onNextPage={onNextPage}
        onToggleControls={onToggleControls}
        onLongPressText={onZoneLongPressText ?? onLongPressText}
        onDragText={onDragText}
        desktop={desktop !== null}
        keyboard={keyboard}
      /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: "100%",
    height: "100%",
    position: "relative",
    overflow: "hidden",
  },
  pdfViewport: {
    flex: 1,
    width: "100%",
    height: "100%",
    paddingHorizontal: 0,
  },
  epubViewport: {
    flex: 1,
    width: "100%",
    height: "100%",
    paddingHorizontal: 0,
  },
});
