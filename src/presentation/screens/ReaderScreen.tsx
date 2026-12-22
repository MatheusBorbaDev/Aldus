import { MotionCuesOverlay } from "@/src/presentation/components/MotionCuesOverlay";
import { StudyBookmarksPanel } from "@/src/presentation/components/StudyBookmarksPanel";
import { ReadingAnchor, TextReadingAnchor, parseReadingAnchor } from "@/src/domain/types/readingAnchor";
import { decodeReaderLocation, encodeReaderLocation } from "@/src/domain/types/readerLocation";
import { BookSearch, ReaderDesktopInput, ReaderScrollRequest, ReaderStudyRequest, ReaderStudyResult } from "@/src/presentation/components/EpubPageViewerProps";
import { Highlight } from "@/src/domain/repositories/HighlightRepository";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { latestWriteTracker } from "@/src/core/utils/latestWrite";
import { useNativeReaderBrightness } from "@/src/presentation/hooks/useNativeReaderBrightness";
import { useReadingTimeLeft } from "@/src/presentation/hooks/useChapterTimeLeft";
import { openSystemDoNotDisturb, useReadingSession } from "@/src/presentation/hooks/useReadingSession";
import { ReadingMilestonesModal } from "@/src/presentation/components/reader/ReadingMilestonesModal";
import { FocusCardModal } from "@/src/presentation/components/reader/FocusCardModal";
import { MilestonePlan, milestoneLabel, milestoneScheduleText } from "@/src/domain/reader/readingMilestones";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { ReaderFeedbackBanner } from "@/src/presentation/components/reader/ReaderFeedbackBanner";
import { HighlightSelectionPopup } from "@/src/presentation/components/reader/HighlightSelectionPopup";
import { QuoteCardModal } from "@/src/presentation/components/reader/QuoteCardModal";
import { readableQuote } from "@/src/domain/reader/quoteCard";
import { ReaderLookup } from "@/src/presentation/components/reader/ReaderLookup";
import { sentenceFromContext } from "@/src/domain/study/vocabulary";
import { DEFAULT_TRANSLATE_TO } from "@/src/domain/reader/textLookup";
import { PdfWordFound, pdfWordMessage, PdfWordRequest } from "@/src/domain/reader/pdfWord";
import { anchorChapterTitle, createStudyHighlight, highlightsForReaderMode } from "@/src/domain/usecases/StudyHighlights";
import { studyColorNames } from "@/src/presentation/components/StudyPanelControls";
import type { HighlightColor } from "@/src/domain/repositories/HighlightRepository";
import type { ReaderStudyAdjust } from "@/src/presentation/components/EpubPageViewerProps";

import { readableBookTitle } from "@/src/presentation/services/bookDisplay";

/** Confirmação passageira: some sozinha. Avisos de falha/âncora continuam até o leitor fechar. */
const REFLOW_READY_MESSAGE = "Leitura livre pronta.";
const PREVIEW_NOT_FOUND_MESSAGE = "Leitura livre pronta. O trecho em que você parou na prévia não foi localizado com segurança no livro completo; a leitura começa do início.";
const TRANSIENT_FEEDBACK_MS = 4000;
const PDF_SETTINGS_SAVE_ERROR = "Não foi possível salvar os ajustes deste PDF. Eles valem até você fechar o livro.";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { typography } from "@/src/ui/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  estimateCharactersPerPage,
  estimatePageNumber,
  estimateTotalPages,
} from "@/src/core/utils/pagination";
import { DEFAULT_READER_BRIGHTNESS, useReaderSettings } from "@/src/presentation/contexts/ReaderSettingsContext";
import { useReaderStore } from "@/src/presentation/stores/readerStore";
import { ReaderControls } from "@/src/presentation/components/ReaderControls";
import { ReaderSettingsPanel } from "@/src/presentation/components/ReaderSettingsPanel";
import { DocumentReaderAdapter } from "@/src/presentation/components/reader/DocumentReaderAdapter";
import { documentSafeInsets, readerFeedbackTop } from "@/src/presentation/components/reader/ReaderGeometry";
import { comfortableTextWidth, webPageLight, desktopReaderFrame, desktopReaderLayout, dimColor } from "@/src/presentation/layout/desktopReaderFrame";
import { readerUiDiagnostic, ReaderUiContext } from "@/src/utils/readerUiDiagnostics";
import { readerNavigationDiagnostic, ReaderNavigationOrigin } from "@/src/utils/readerNavigationDiagnostics";
import { EpubNavigationRequest, EpubPageInfo } from "@/src/presentation/components/EpubPageViewerProps";
import { getPdfPageMode, PdfPageMode } from "@/src/presentation/components/PdfPageViewerProps";
import { PdfModeChooser } from "@/src/presentation/components/PdfModeChooser";
import { PdfReflowProcessor } from "@/src/presentation/components/PdfReflowProcessor";
import { reflowProgressLabel } from "@/src/presentation/components/PdfReflowProcessorProps";
import { PdfReflowPreviewReader } from "@/src/presentation/components/reader/PdfReflowPreviewReader";
import type { PdfReflowPreview } from "@/src/data/local/pdfReflowPreview";
import { previewReadingAnchor } from "@/src/domain/reader/reflowPreviewAnchor";
import { toStoredReflowChaptersAsync } from "@/src/data/local/PdfReflowDocumentBuilder";
import { isValidatedReflowDocumentAsync } from "@/src/data/local/pdfReflowQuality";
import { throwIfAborted } from "@/src/core/utils/cancellation";
import {
  defaultPdfReaderSettings,
  PDF_REFLOW_PROCESSOR_VERSION,
  PdfReaderSettings,
  PdfReaderTheme,
  PdfReadingMode,
  PdfReflowDocument,
} from "@/src/domain/types/pdfReader";
import { appThemeTokens, fontFamilies, pdfReaderThemes, readerChromePalette } from "@/src/theme/tokens";
import { useReaderFontFace } from "@/src/presentation/services/readerFonts";
import { pdfFailureMessage } from "@/src/domain/reader/pdfFailure";
import { paperTextureCss } from "@/src/domain/reader/paperTexture";
import { effectivePageTurn } from "@/src/domain/reader/pageTurn";
import { useReduceMotion } from "@/src/presentation/hooks/useReduceMotion";
import { useAppPaletteName } from "@/src/presentation/contexts/AppThemeContext";
import { appDependencies } from "@/src/presentation/services/dependencies";
import { LibraryBook, StoredChapter } from "@/src/domain/entities/LibraryBook";
import { useFormFactor } from "@/src/presentation/layout/useFormFactor";
import { DESKTOP_SHEET_WIDTH, sideTabs } from "@/src/presentation/layout/desktopSheet";
import { ReaderShortcut } from "@/src/domain/reader/readerShortcuts";
import { useReaderMenuFocus, useReaderShortcuts } from "@/src/presentation/hooks/useReaderShortcuts";
import { ReaderShortcutsModal } from "@/src/presentation/components/reader/ReaderShortcutsModal";
import { ReaderSidePanel } from "@/src/presentation/components/reader/ReaderSidePanel";
import { ReaderFocusStyles } from "@/src/presentation/components/reader/ReaderFocusStyles";
import { PassageFlashcardComposer, StudyPassage } from "@/src/presentation/components/flashcards/PassageFlashcardComposer";
import { FigureCardComposer } from "@/src/presentation/components/flashcards/FigureCardComposer";
import { usePdfFigure } from "@/src/presentation/hooks/usePdfFigure";
import { takeReaderJump } from "@/src/presentation/services/readerJump";
import { highlightPlacementNotice } from "@/src/presentation/i18n/ptBR";
import { shareMessage } from "@/src/presentation/services/exportFile";
import {
  epubDiagnosticConsole as console,
  markEpubOpenEvent,
  markEpubOpenSpanEnd,
  markEpubOpenSpanStart,
} from "@/src/utils/epubOpenMetrics";
import { failureMessage } from "@/src/domain/errors/failure";

interface Props {
  bookId: string;
  /** A posição deste livro foi restaurada e já está no `progress` do leitor (auditoria 08/12/2026, M4): o aviso de posição passa a comparar com ela. */
  onPositionRestored?: (bookId: string) => void;
  /** false com outra tela aberta por cima do leitor (auditoria 08/12/2026, M1 a M3): o documento fica como está, sem teclas. */
  focused?: boolean;
}

/** Abaixo disso, mesmo no PC, cada página ficaria estreita demais para duas colunas confortáveis. */
export const SPREAD_MIN_WIDTH = 1100;

/** PC: largura do painel com sumário, grifos e marcadores. */
const SIDE_PANEL_WIDTH = 340;
const SHORTCUT_COLORS: Record<string, HighlightColor> = { color1: "yellow", color2: "green", color3: "blue", color4: "pink", color5: "purple" };

export function ReaderScreen({ bookId, onPositionRestored, focused = true }: Props) {
  const renderCount = useRef(0);
  const positionRestored = useRef(onPositionRestored);
  positionRestored.current = onPositionRestored;
  const reflowModeGeneration = useRef(0);
  const reflowPublication = useRef<AbortController | null>(null);
  const reflowSourceSignature = useRef<string | null>(null);
  useEffect(() => { reflowModeGeneration.current++; reflowSourceSignature.current = null; return () => { reflowModeGeneration.current++; reflowPublication.current?.abort(); reflowSourceSignature.current = null; }; }, [bookId]);
  renderCount.current++;
  const insets = useSafeAreaInsets();
  const settings = useReaderSettings();
  const { width, height } = useWindowDimensions();
  // PC (23/11/2026): com a janela larga, o modo página mostra duas páginas lado a lado, como um livro aberto.
  const desktopReader = useFormFactor() === "desktop";
  const { progress, controlsVisible, setProgress, setControlsVisible, toggleControls } = useReaderStore();
  const [readerPanel, setReaderPanel] = useState<"appearance" | "contents" | "search" | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [studyVisible, setStudyVisible] = useState(false);
  // PC (23/11/2026): o painel aberto encaixa ao lado e o livro abre espaço, sem texto coberto; ao mudar a largura o documento volta
  // ao trecho do topo (não ao número da página). Duas páginas só quando ainda cabem ao lado do painel.
  // 30/11/2026: no PC o sumário abre no painel lateral, que continua aberto durante a leitura (com grifos e marcadores).
  const sidePanelOpen = desktopReader && (settings.desktopPanel ?? "closed") !== "closed";
  const dockLeft = sidePanelOpen ? SIDE_PANEL_WIDTH : 0;
  const dockRight = desktopReader && (readerPanel !== null || studyVisible) ? DESKTOP_SHEET_WIDTH : 0;
  // 25/11/2026 (dono): no PC dá para escolher uma página centralizada em vez do livro aberto.
  const spreadFits = desktopReader && width - dockLeft - dockRight >= SPREAD_MIN_WIDTH;
  const spreadPages = spreadFits && (settings.desktopPages ?? "two") === "two";
  const [popupOnTop, setPopupOnTop] = useState(false);
  const [shortcutsVisible, setShortcutsVisible] = useState(false);
  const [scrollRequest, setScrollRequest] = useState<ReaderScrollRequest | null>(null);
  const [pdfVisiblePages, setPdfVisiblePages] = useState<1 | 2>(1);
  const [studyAnchor, setStudyAnchor] = useState<ReadingAnchor | null>(null);
  const [studyRequest, setStudyRequest] = useState<ReaderStudyRequest | null>(null);
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyFeedback, setStudyFeedback] = useState<string | null>(null);
  const [studySelecting, setStudySelecting] = useState(false);
  const studySelectionIntent = useRef(false);
  const [studySelectionCaptured, setStudySelectionCaptured] = useState(false);
  // Pop-up do grifo (Fase B): aberto por pressionar e segurar ou ao terminar a seleção arrastando. Enquanto aberto, a seleção do
  // documento continua armada (as alças recapturam) e os toques de página ficam suspensos.
  // Toque longo nas zonas de toque ainda com o dedo na tela: as zonas seguem montadas para o arraste chegar ao documento.
  const [textGesture, setTextGesture] = useState(false);
  const [selectionPopup, setSelectionPopup] = useState<{ anchor: TextReadingAnchor | null; text?: string | null; sentence?: ReaderStudyResult["sentence"]; error: string | null; busy: boolean; pdfWord?: PdfWordFound | null; original?: boolean } | null>(null);
  // PDF Original: palavra sob o toque longo (só definir e traduzir). Uma resposta de pedido antigo ou de pop-up fechado é ignorada.
  const [pdfWordRequest, setPdfWordRequest] = useState<PdfWordRequest | null>(null);
  const pdfWordId = useRef<number | null>(null);
  // Cartão de figura (15/12/2026): página do PDF Original em que o editor foi aberto; a imagem vem do visualizador, desenhada à parte.
  const pdfFigure = usePdfFigure();
  const [figurePage, setFigurePage] = useState<number | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  // "Estudar este trecho" (Estudo 2.0, fase 2): o editor de flashcards só é montado enquanto há um trecho escolhido.
  const [flashcardPassage, setFlashcardPassage] = useState<StudyPassage | null>(null);
  // "Ver no livro": a navegação veio de um flashcard; um trecho não encontrado avisa com o texto do flashcard e abre o painel.
  const flashcardJump = useRef(false);
  const [quoteCard, setQuoteCard] = useState<string | null>(null);
  const handlePdfWord = useCallback((id: number, found: PdfWordFound | null) => {
    if (pdfWordId.current !== id) return;
    setSelectionPopup({ anchor: null, original: true, pdfWord: found?.word ? found : null, error: found?.word ? null : pdfWordMessage(found), busy: false });
  }, []);
  const popupIntent = useRef(false);
  const [studyHighlights, setStudyHighlights] = useState<Highlight[]>([]);
  const [studyRenderFeedback, setStudyRenderFeedback] = useState<string | null>(null);
  const [studyStorageError, setStudyStorageError] = useState<string | null>(null);
  const reloadHighlights = useCallback(async () => { setStudyHighlights(await appDependencies.highlightRepository.listByBookId(bookId)); setStudyStorageError(null); }, [bookId]);
  useEffect(() => { let active = true; setStudyHighlights([]); appDependencies.highlightRepository.listByBookId(bookId).then(values => { if (active) { setStudyHighlights(values); setStudyStorageError(null); } }).catch(e => { if (active) setStudyStorageError(failureMessage(e, "Não foi possível carregar os grifos.")); }); return () => { active = false; }; }, [bookId]);
  useEffect(() => { popupIntent.current = false; pdfWordId.current = null; setPdfWordRequest(null); setFigurePage(null); setSelectionPopup(null); setSelectionNotice(null); setQuoteCard(null); }, [bookId]);
  useEffect(() => { studySequence.current++; studySelectionIntent.current = false; setStudySelectionCaptured(false); setStudyAnchor(null); setStudyRequest(null); setStudyVisible(false); setStudySelecting(false); setStudyLoading(false); setStudyFeedback(null); setStudyRenderFeedback(null); }, [bookId]);
  const studySequence = useRef(0);
  // Busca no livro (14/12/2026): lista de trechos pelo mesmo canal das marcações; `bookSearchRequest` é o último pedido feito por ela.
  const [bookSearchText, setBookSearchText] = useState("");
  const [bookSearch, setBookSearch] = useState<BookSearch | null>(null);
  const bookSearchRequest = useRef(0);
  const handleStudyResult = useCallback((result: ReaderStudyResult) => {
    if (result.id === -1) {
      setStudyRenderFeedback(result.status === "unsupported" || result.status === "error" ? result.message ?? "Grifos visuais indisponíveis neste motor." : highlightPlacementNotice(result.missing ?? 0, result.ambiguous ?? 0));
      return;
    }
    if (result.id !== studySequence.current) return;
    if (result.id === bookSearchRequest.current) {
      if (result.status === "found") { setReaderPanel(null); setControlsVisible(false); return; }
      setBookSearch(current => current && (result.status === "searched"
        ? { ...current, status: "done", total: result.total ?? 0, results: (result.results ?? []).map(item => ({ ...item, chapterTitle: null })), message: undefined }
        : { ...current, status: current.status === "searching" ? "error" : current.status, message: result.message ?? "Não foi possível ir a este trecho." }));
      return;
    }
    setStudyLoading(false);
    if (popupIntent.current && (result.status === "captured" || result.status === "error")) {
      let anchor: TextReadingAnchor | null = null;
      try { const parsed = result.anchor ? parseReadingAnchor(result.anchor) : null; anchor = parsed && parsed.kind === "epub-text" ? parsed : null; } catch { anchor = null; }
      setStudySelecting(false);
      setSelectionPopup(current => result.status === "captured" && anchor ? { anchor, text: typeof result.text === "string" ? result.text : null, sentence: result.sentence ?? null, error: null, busy: false }
        : { anchor: current?.anchor ?? null, error: result.message ?? "Não foi possível selecionar este trecho.", busy: false });
      return;
    }
    if (result.status === "captured" && result.anchor) {
      try { setStudyAnchor(parseReadingAnchor(result.anchor)); setStudySelectionCaptured(studySelectionIntent.current); setStudyFeedback(null); setStudySelecting(false); setStudyVisible(true); setStudyRequest({ id: result.id, type: "studySelection", enabled: false }); }
      catch { setStudyFeedback("A localização recebida não é válida. Capture novamente."); }
    } else if (result.status === "exact" || result.status === "relocated") {
      flashcardJump.current = false;
      setStudyVisible(false); setStudyFeedback(null);
    } else if (flashcardJump.current) {
      // Trecho de um flashcard que não pôde ser localizado com segurança: o leitor fica onde está e o aviso aparece no painel.
      flashcardJump.current = false;
      setStudyFeedback(result.status === "ambiguous" ? "Há mais de um trecho igual a este neste livro. O leitor não foi movido."
        : result.status === "missing" ? "Este trecho não foi encontrado nesta edição. O leitor não foi movido." : result.message ?? "Não foi possível localizar este trecho.");
      setStudyVisible(true);
    } else setStudyFeedback(result.status === "ambiguous" ? "Há mais de um trecho correspondente. A nota permanece disponível; o leitor não foi movido." : result.status === "missing" ? "O trecho não foi encontrado nesta edição. A nota permanece disponível." : result.message ?? "Não foi possível localizar o trecho.");
  }, []);
  useEffect(() => {
    if (!selectionPopup?.busy) return;
    const timer = setTimeout(() => setSelectionPopup(current => current?.busy ? { ...current, busy: false, error: "O leitor não respondeu. Tente de novo." } : current), 5000);
    return () => clearTimeout(timer);
  }, [selectionPopup?.busy]);
  useEffect(() => {
    if (!selectionNotice) return;
    const timer = setTimeout(() => setSelectionNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [selectionNotice]);
  useEffect(() => {
    if (!studyLoading) return;
    const timer = setTimeout(() => { setStudyLoading(false); setStudyFeedback("O leitor não respondeu. Aguarde o carregamento e tente novamente."); }, 5000);
    return () => clearTimeout(timer);
  }, [studyLoading, studyRequest]);
  const [chapters, setChapters] = useState<StoredChapter[]>([]);
  const [bookTitle, setBookTitle] = useState("The Quiet Hour");
  const [bookMimeType, setBookMimeType] = useState("application/epub+zip");
  const [bookFilePath, setBookFilePath] = useState<string | null>(null);
  const [currentBook, setCurrentBook] = useState<LibraryBook | null>(null);
  const [pdfSettingsBookId, setPdfSettingsBookId] = useState<string | null>(null);
  const [chapterTitle, setChapterTitle] = useState("Abrindo livro...");
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [pdfPageMode, setPdfPageMode] = useState<PdfPageMode>("single");
  const [pdfReaderSettings, setPdfReaderSettings] = useState<PdfReaderSettings | null>(null);
  // Livro cuja última gravação dos ajustes do PDF falhou (aviso no painel; os ajustes seguem valendo em memória). Onda 5.
  const [pdfSettingsSaveFailedBookId, setPdfSettingsSaveFailedBookId] = useState<string | null>(null);
  const trackPdfSettingsSave = useMemo(() => latestWriteTracker(failed => setPdfSettingsSaveFailedBookId(failed ? bookId : null)), [bookId]);
  const [pdfReflowDocument, setPdfReflowDocument] = useState<PdfReflowDocument | null>(null);
  const [pdfReflowChapters, setPdfReflowChapters] = useState<StoredChapter[]>([]);
  const [reflowRestoreState, setReflowRestoreState] = useState<"inactive" | "pending" | "applying">("inactive");
  const [restoreTextAnchor, setRestoreTextAnchor] = useState<TextReadingAnchor | null>(null);
  const persistedLocation = useRef<string | null>(null);
  // Página em que a âncora de texto guardada foi lida (B4).
  const anchorPage = useRef<number | null>(null);
  const lastProgressWrite = useRef<string | null>(null);
  const positionRestoreFailed = useRef(false);
  const [reflowPreparing, setReflowPreparing] = useState(false);
  const [reflowProgress, setReflowProgress] = useState({ currentPage: 0, totalPages: 0 });
  const [pdfModeChooserVisible, setPdfModeChooserVisible] = useState(false);
  const [reflowFeedback, setReflowFeedback] = useState<string | null>(null);
  // Start of the book while the Leitura Livre is prepared (18/11/2026): text only, never cached or saved as a position.
  const [reflowPreview, setReflowPreview] = useState<PdfReflowPreview | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewResume = useRef<string | null>(null);
  const previewAnchorRestore = useRef(false);
  const clearReflowPreview = useCallback(() => {
    setReflowPreview(null);
    setPreviewOpen(false);
    previewResume.current = null;
  }, []);
  const transientFeedback = reflowFeedback === REFLOW_READY_MESSAGE;
  useEffect(() => {
    if (!transientFeedback) return;
    const timer = setTimeout(() => setReflowFeedback(current => current === REFLOW_READY_MESSAGE ? null : current), TRANSIENT_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [transientFeedback]);
  const [epubPage, setEpubPageRaw] = useState(1);
  const setEpubPage = useCallback((page: number | ((prev: number) => number)) => {
    const invocationStack = new Error().stack?.split("\n").slice(1, 6).join(" | ");
    setEpubPageRaw((prev) => {
      const next = typeof page === 'function' ? page(prev) : page;
      if (next !== prev) console.log(`[FORENSIC:setEpubPage] t=${performance.timeOrigin + performance.now()} ${prev} -> ${next} invocationStack=${invocationStack}`);
      return next;
    });
  }, []);
  const [epubNavigationRequest, setEpubNavigationRequest] = useState<EpubNavigationRequest | null>(null);
  const epubNavigationRequestId = useRef(0);
  const requestedNavigationId = useRef(0);
  const acceptedNavigationId = useRef(0);
  const [requestedPage, setRequestedPage] = useState<number | null>(null);
  const [epubTotalPages, setEpubTotalPagesRaw] = useState(0);
  const setEpubTotalPages = useCallback((total: number | ((prev: number) => number)) => {
    const invocationStack = new Error().stack?.split("\n").slice(1, 6).join(" | ");
    setEpubTotalPagesRaw((prev) => {
      const next = typeof total === 'function' ? total(prev) : total;
      if (next !== prev) console.log(`[FORENSIC:setEpubTotalPages] t=${performance.timeOrigin + performance.now()} ${prev} -> ${next} invocationStack=${invocationStack}`);
      return next;
    });
  }, []);
  const [epubChapterIndex, setEpubChapterIndex] = useState(0);
  const [chapterLocations, setChapterLocations] = useState<NonNullable<EpubPageInfo["chapterLocations"]>>([]);
  const [bookError, setBookError] = useState<string | null>(null);
  const initialPdfProgress = useRef(0);
  const initialEpubProgress = useRef<number | null>(null);
  const reflowRestoreTarget = useRef<{ page: number; totalPages: number } | null>(null);
  const [bookStatus, setBookStatus] = useState<"loading" | "ready" | "error">("loading");
  const previousControlsVisible = useRef(controlsVisible);
  console.log(`[FORENSIC:ReaderScreen] t=${performance.timeOrigin + performance.now()} render #${renderCount.current} bookId=${bookId} status=${bookStatus} controlsVisible=${controlsVisible} epubPage=${epubPage} epubTotalPages=${epubTotalPages} progress=${progress} initialEpubProgress=${initialEpubProgress.current}`);

  const handleToggleControls = useCallback(() => {
    const before = useReaderStore.getState().controlsVisible;
    console.log(`[FORENSIC:toggleControls] t=${performance.timeOrigin + performance.now()} invoked before=${before} epubPage=${epubPage}`);
    toggleControls();
    const after = useReaderStore.getState().controlsVisible;
    readerNavigationDiagnostic("CONTROLS_TOGGLE", { operationId: requestedNavigationId.current, confirmedPage: epubPage, currentPage: epubPage, totalPages: epubTotalPages, requestedPage, controlsVisible: after, sliderDragging: false });
    console.log(`[FORENSIC:toggleControls] t=${performance.timeOrigin + performance.now()} returned after=${after} epubPage=${epubPage}`);
  }, [epubPage, epubTotalPages, requestedPage, toggleControls]);

  useEffect(() => {
    if (previousControlsVisible.current !== controlsVisible) {
      console.log(`[FORENSIC:controlsVisible] t=${performance.timeOrigin + performance.now()} ${previousControlsVisible.current} -> ${controlsVisible} epubPage=${epubPage}`);
      previousControlsVisible.current = controlsVisible;
    }
  }, [controlsVisible, epubPage]);

  useEffect(() => {
    console.log(`[FORENSIC:book-open-effect] t=${performance.timeOrigin + performance.now()} bookId=${bookId}`);
    setPdfPage(1);
    setPdfTotalPages(0);
    setPdfReaderSettings(null);
    setPdfSettingsBookId(null);
    setPdfReflowDocument(null);
    setReflowRestoreState("inactive");
    reflowRestoreTarget.current = null;
    setReflowPreparing(false);
    setPdfModeChooserVisible(false);
    setReflowFeedback(null);
    setEpubPage(1);
    setEpubNavigationRequest(null);
    requestedNavigationId.current = 0;
    acceptedNavigationId.current = 0;
    setRequestedPage(null);
    setEpubTotalPages(0);
    setEpubChapterIndex(0);
    setChapterLocations([]);
    setBookSearchText("");
    setBookSearch(null);
    setReaderPanel(null);
    initialEpubProgress.current = null;
    setControlsVisible(false);
  }, [bookId, setControlsVisible]);

  useEffect(() => {
    let active = true;
    const downloadController=new AbortController();
    let objectUrl: string | null = null;
    setBookStatus("loading");
    setBookError(null);

    const initialReadStartedAt = markEpubOpenSpanStart("initial_book_and_chapter_read");
    void appDependencies.openBook.execute(bookId,downloadController.signal)
      .then(async (result) => {
        markEpubOpenSpanEnd("initial_book_and_chapter_read", initialReadStartedAt, {
          found: Boolean(result),
          storedChapterCount: result?.chapters.length ?? 0,
          processedChapterCache: Boolean(result?.chapters.length),
        });
        if (!active || !result) return result;
        if (
          result.book.filePath.startsWith("bundled-epub://") &&
          result.chapters.length === 0
        ) {
          const resolveStartedAt = markEpubOpenSpanStart("asset_resolution", {
            bookId: result.book.id,
            fileName: result.book.fileName,
          });
          const uri = await appDependencies.bundledEpubCatalog.resolveUri(result.book.id);
          markEpubOpenSpanEnd("asset_resolution", resolveStartedAt, {
            uriScheme: uri.split(":", 1)[0],
          });
          await appDependencies.epubImporter.importFromUri(
            uri,
            result.book.fileName,
            undefined,
            result.book.id
          );
          const secondReadStartedAt = markEpubOpenSpanStart("second_book_and_chapter_read");
          const reopened = await appDependencies.openBook.execute(bookId);
          markEpubOpenSpanEnd("second_book_and_chapter_read", secondReadStartedAt, {
            found: Boolean(reopened),
            storedChapterCount: reopened?.chapters.length ?? 0,
          });
          return reopened;
        }
        return result;
      })
      .then(async (result) => {
        if (!active) return;
        if (!result) {
          setBookError("Livro não encontrado na biblioteca.");
          setBookStatus("error");
          return;
        }

        let filePath = result.book.filePath;
        if (filePath.startsWith("web-epub://")) {
          if (Platform.OS !== "web") throw new Error("O EPUB salvo no navegador não está disponível neste dispositivo.");
          const file = await appDependencies.webBookFileStore.get(result.book.id);
          if (!file) throw new Error("O arquivo EPUB salvo neste navegador não foi encontrado.");
          // Saiu do leitor enquanto o arquivo era lido: a limpeza já rodou e não liberaria este endereço (auditoria 08/12/2026, B3).
          if (!active) return;
          objectUrl = URL.createObjectURL(file);
          filePath = objectUrl;
        } else if (filePath.startsWith("bundled-pdf://")) {
          filePath = await appDependencies.bundledPdfCatalog.resolveUri(result.book.id);
        } else if (filePath.startsWith("web-pdf://")) {
          if (Platform.OS !== "web") throw new Error("O PDF salvo no navegador não está disponível neste dispositivo.");
          const file = await appDependencies.webBookFileStore.get(result.book.id);
          if (!file) throw new Error("O arquivo PDF salvo neste navegador não foi encontrado.");
          // Saiu do leitor enquanto o arquivo era lido: a limpeza já rodou e não liberaria este endereço (auditoria 08/12/2026, B3).
          if (!active) return;
          objectUrl = URL.createObjectURL(file);
          filePath = objectUrl;
        }

        if (!active) return;

        const isPdfBook = result.book.mimeType === "application/pdf";
        const isEpubBook = result.book.mimeType === "application/epub+zip";
        persistedLocation.current = result.progress?.cfiPosition ?? null;
        anchorPage.current = null;
        lastProgressWrite.current = null;
        positionRestoreFailed.current = false;
        let restoredProgress =
          result.progress?.percentage ?? (isPdfBook || isEpubBook ? 0 : 0.38);
        console.log(`[FORENSIC:restoreProgress] t=${performance.timeOrigin + performance.now()} bookId=${result.book.id} progress=${restoredProgress} epub=${isEpubBook}`);
        let startsInReflow = false;

        if (isPdfBook) {
          const savedSettings = await appDependencies.pdfReaderSettings.get(result.book.id);
          if (!active) return;
          const nextSettings = {
            ...defaultPdfReaderSettings,
            layout: getPdfPageMode(result.book.fileName),
            ...savedSettings,
          };
          restoredProgress = nextSettings.mode === "reflow"
            ? nextSettings.reflowProgress ?? restoredProgress
            : nextSettings.originalProgress ?? restoredProgress;
          setPdfReaderSettings(nextSettings);
          setPdfPageMode(nextSettings.layout);
          setPdfModeChooserVisible(!savedSettings);
          setPdfReflowDocument(null);
          setPdfReflowChapters([]);
          setReflowPreparing(false);
          setReflowFeedback(null);

          if (savedSettings?.mode === "reflow") {
            startsInReflow = true;
            const sourceSignature = await getPdfSourceSignature(result.book, downloadController.signal);
            if (!active) return;
            reflowSourceSignature.current = sourceSignature;
            const cached = await appDependencies.pdfReflowCache
              .findByBookId(result.book.id)
              .catch(() => null);
            if (!active) return;
            if (
              cached &&
              cached.processorVersion === PDF_REFLOW_PROCESSOR_VERSION &&
              cached.sourceSignature === sourceSignature &&
              await isValidatedReflowDocumentAsync(cached.document, downloadController.signal) &&
              cached.document.classification !== "image-based"
            ) {
              const prepared = await toStoredReflowChaptersAsync(result.book.id, cached.document, downloadController.signal);
              if (!active) return;
              setPdfReflowChapters(prepared);
              setPdfReflowDocument(cached.document);
            } else if (cached && cached.processorVersion === PDF_REFLOW_PROCESSOR_VERSION && cached.sourceSignature === sourceSignature && cached.document.classification === "image-based") {
              const originalSettings = { ...nextSettings, mode: "original" as const };
              restoredProgress = originalSettings.originalProgress ?? result.progress?.percentage ?? 0;
              setPdfReaderSettings(originalSettings);
              setReflowFeedback("O Reflow requer OCR para este PDF. O arquivo original continua disponível.");
              startsInReflow = false;
            } else {
              setReflowPreparing(true);
            }
          }
          setPdfSettingsBookId(result.book.id);
        } else {
          setPdfReaderSettings(null);
          setPdfSettingsBookId(null);
          setPdfReflowDocument(null);
          setPdfModeChooserVisible(false);
          setReflowPreparing(false);
        }
        setCurrentBook(result.book);
        setRestoreTextAnchor(decodeReaderLocation(persistedLocation.current, isEpubBook ? "epub" : "pdf-reflow"));

        initialPdfProgress.current = restoredProgress;
        initialEpubProgress.current = isEpubBook || startsInReflow ? restoredProgress : null;
        setReflowRestoreState(isEpubBook || startsInReflow ? "pending" : "inactive");
        reflowRestoreTarget.current = null;

        setPdfPage(1);
        setPdfTotalPages(0);
        setEpubPage(1);
        setEpubTotalPages(0);
        setBookTitle(readableBookTitle(result.book));
        setBookMimeType(result.book.mimeType);
        setPdfPageMode(getPdfPageMode(result.book.fileName));
        setBookFilePath(filePath);
        setChapters(result.chapters);
        setChapterTitle(result.chapters[0]?.title ?? "Documento");
        setProgress(restoredProgress);
        setBookStatus("ready");
        positionRestored.current?.(bookId);
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setBookError(
          failureMessage(failure, "Não foi possível carregar o arquivo deste livro.")
        );
        setBookStatus("error");
      });

    return () => {
      active = false;
      downloadController.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [bookId, setProgress]);

  const totalCharacters = useMemo(
    () => chapters.reduce((total, chapter) => total + chapter.characterCount, 0),
    [chapters]
  );

  const isEpub = bookMimeType === "application/epub+zip";
  const isPdf = bookMimeType === "application/pdf";
  const pdfReadingMode: PdfReadingMode = pdfReaderSettings?.mode ?? "original";
  const isReflowPdf = isPdf && pdfReadingMode === "reflow";
  // Grifos (18/11/2026): EPUB e Leitura Livre usam o mesmo documento; cada modo mostra só os seus. PDF Original não grifa.
  const textReader = isEpub || isReflowPdf;
  const highlightMode = isReflowPdf ? "pdf-reflow" as const : "epub" as const;
  const modeHighlights = useMemo(() => textReader ? highlightsForReaderMode(studyHighlights, highlightMode) : undefined, [textReader, highlightMode, studyHighlights]);
  const readerChapterItems = useMemo(() => {
    const source = isEpub ? chapters : isReflowPdf ? pdfReflowChapters : [];
    const seenTitles = new Set<string>();
    return source.flatMap((chapter, index) => {
      const title = chapter.title.trim() || `Capítulo ${index + 1}`;
      const normalizedTitle = title.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
      if (seenTitles.has(normalizedTitle)) return [];
      seenTitles.add(normalizedTitle);
      return [{ index, title }];
    });
  }, [chapters, isEpub, isReflowPdf, pdfReflowChapters]);

  useEffect(() => {
    if (!isPdf || !pdfReaderSettings || pdfSettingsBookId !== bookId) return;
    trackPdfSettingsSave(appDependencies.pdfReaderSettings.save(bookId, pdfReaderSettings));
  }, [bookId, isPdf, pdfReaderSettings, pdfSettingsBookId, trackPdfSettingsSave]);

  const handlePdfSettingsChange = useCallback((nextSettings: PdfReaderSettings) => {
    // Única/Dupla recarrega o PDF com outra contagem de páginas (auditoria 08/12/2026, M5): a página restaurada é a da leitura atual,
    // não a da abertura.
    if (nextSettings.mode === "original" && nextSettings.originalProgress !== null) initialPdfProgress.current = nextSettings.originalProgress;
    setPdfReaderSettings(nextSettings);
    setPdfPageMode(nextSettings.layout);
  }, []);

  const returnToOriginal = useCallback((message?: string) => {
    reflowPublication.current?.abort();
    clearReflowPreview();
    const originalProgress = pdfReaderSettings?.originalProgress ?? initialPdfProgress.current;
    initialPdfProgress.current = originalProgress;
    setProgress(originalProgress);
    setReflowPreparing(false);
    setReflowRestoreState("inactive");
    reflowRestoreTarget.current = null;
    initialEpubProgress.current = null;
    setPdfReflowDocument(null);
    setPdfReflowChapters([]);
    setPdfReaderSettings(current => ({ ...(current ?? defaultPdfReaderSettings), mode: "original" }));
    if (message) setReflowFeedback(message);
  }, [pdfReaderSettings, setProgress, clearReflowPreview]);

  const handlePdfModeChange = useCallback(async (mode: PdfReadingMode) => {
    reflowPublication.current?.abort();
    const preparation = new AbortController();
    reflowPublication.current = preparation;
    reflowSourceSignature.current = null;
    const generation = ++reflowModeGeneration.current;
    setEpubNavigationRequest(null);
    setRequestedPage(null);
    requestedNavigationId.current = 0;
    acceptedNavigationId.current = 0;
    setPdfModeChooserVisible(false);
    setReflowFeedback(null);
    clearReflowPreview();
    const nextSettings = { ...(pdfReaderSettings ?? defaultPdfReaderSettings), mode };
    setPdfReaderSettings(nextSettings);
    if (mode === "original" || !currentBook) {
      initialEpubProgress.current = null;
      setReflowRestoreState("inactive");
      reflowRestoreTarget.current = null;
      const originalProgress = nextSettings.originalProgress ?? progress;
      initialPdfProgress.current = originalProgress;
      setProgress(originalProgress);
      setPdfPage((current) => (current > 0 ? current : 1));
      setReflowPreparing(false);
      setPdfReflowDocument(null);
      return;
    }
    const reflowProgress = nextSettings.reflowProgress ?? progress;
    setRestoreTextAnchor(decodeReaderLocation(persistedLocation.current, "pdf-reflow"));
    initialEpubProgress.current = reflowProgress;
    setReflowRestoreState("pending");
    reflowRestoreTarget.current = null;
    setProgress(reflowProgress);
    setEpubPage(1);
    setEpubTotalPages(0);

    try {
      const sourceSignature = await getPdfSourceSignature(currentBook, preparation.signal);
      if (generation !== reflowModeGeneration.current || preparation.signal.aborted) return;
      reflowSourceSignature.current = sourceSignature;
      const cached = await appDependencies.pdfReflowCache.findByBookId(currentBook.id).catch(() => null);
      if (generation !== reflowModeGeneration.current) return;
      if (cached && cached.processorVersion === PDF_REFLOW_PROCESSOR_VERSION &&
          cached.sourceSignature === sourceSignature &&
          await isValidatedReflowDocumentAsync(cached.document, preparation.signal)) {
        if (cached.document.classification === "image-based") {
          returnToOriginal("O Reflow requer OCR para este PDF. O arquivo original continua disponível.");
        } else {
          const prepared = await toStoredReflowChaptersAsync(currentBook.id, cached.document, preparation.signal);
          if (generation !== reflowModeGeneration.current || preparation.signal.aborted) return;
          setPdfReflowChapters(prepared);
          setPdfReflowDocument(cached.document);
        }
        setReflowPreparing(false);
        return;
      }
      setPdfReflowDocument(null);
      setPdfReflowChapters([]);
      setReflowProgress({ currentPage: 0, totalPages: 0 });
      setReflowPreparing(true);
    } catch {
      if (!preparation.signal.aborted && generation === reflowModeGeneration.current) {
        returnToOriginal("Não foi possível abrir o cache Reflow. O PDF Original continua disponível.");
      }
    }
  }, [currentBook, pdfReaderSettings, pdfTotalPages, progress, returnToOriginal, clearReflowPreview]);

  const handleReflowProgress = useCallback((nextProgress: { currentPage: number; totalPages: number }) => {
    setReflowProgress(nextProgress);
  }, []);

  // Only for a book read from the start: a saved position is never replaced by the opening pages.
  const handleReflowPreview = useCallback((preview: PdfReflowPreview) => {
    if (restoreTextAnchor || (initialEpubProgress.current ?? 0) > 0) return;
    previewResume.current = null;
    setReflowPreview(preview);
  }, [restoreTextAnchor]);

  const handleReflowComplete = useCallback(async (document: PdfReflowDocument, signal?: AbortSignal, validated = false) => {
    const generation = reflowModeGeneration.current;
    const publication = new AbortController();
    reflowPublication.current?.abort();
    reflowPublication.current = publication;
    const abort = () => publication.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    try {
      // The processor validates before handing over (validated): a second pass over 2 million characters cost ~20 s on the Redmi.
      if (!(validated || await isValidatedReflowDocumentAsync(document, publication.signal)) || document.classification === "image-based" || document.characterCount < 1 || document.chapters.length === 0) {
        returnToOriginal(document.classification === "image-based" ? "O Reflow requer OCR para este PDF. Você voltou ao PDF Original." : "O texto extraído não pôde ser validado. Você voltou ao PDF Original.");
        return;
      }
      if (!currentBook) throw new Error("O livro não está mais disponível.");
      const sourceSignature = reflowSourceSignature.current ?? await getPdfSourceSignature(currentBook, publication.signal);
      const prepared = await toStoredReflowChaptersAsync(currentBook.id, document, publication.signal);
      await appDependencies.pdfReflowCache.save({
        id: currentBook.id,
        sourceSignature,
        processorVersion: PDF_REFLOW_PROCESSOR_VERSION,
        document,
        updatedAt: Date.now(),
      }, publication.signal);
      throwIfAborted(publication.signal);
      if (generation !== reflowModeGeneration.current) return;
      // Continue from the paragraph at the top of the preview, located by its text in the complete book (never by a page number).
      const resume = previewResume.current;
      const resumeAnchor = resume ? previewReadingAnchor(currentBook.id, document, resume) : null;
      clearReflowPreview();
      if (resumeAnchor) {
        previewAnchorRestore.current = true;
        setRestoreTextAnchor(resumeAnchor);
      }
      setPdfReflowChapters(prepared);
      setPdfReflowDocument(document);
      setPdfReaderSettings(current => ({ ...(current ?? defaultPdfReaderSettings), mode: "reflow" }));
      setReflowFeedback(resume && !resumeAnchor ? PREVIEW_NOT_FOUND_MESSAGE : REFLOW_READY_MESSAGE);
      setReflowPreparing(false);
    } catch (error) {
      if (!publication.signal.aborted && generation === reflowModeGeneration.current) {
        returnToOriginal("Não foi possível confirmar o cache da leitura livre. O PDF Original e o cache anterior foram preservados.");
        throw error;
      }
    } finally { signal?.removeEventListener("abort", abort); }
  }, [currentBook, pdfReaderSettings, returnToOriginal, clearReflowPreview]);

  const handleReflowError = useCallback((message: string) => {
    reflowModeGeneration.current++;
    // PDF WEB 04 (03/12/2026): o motivo sai em português; o inglês do pdf.js (também o do Android) nunca aparece.
    returnToOriginal(`Não foi possível preparar este PDF para leitura livre. Você voltou ao PDF Original. ${pdfFailureMessage(message, "")}`.trim());
  }, [returnToOriginal]);

  const handleCancelReflow = useCallback(() => {
    reflowModeGeneration.current++;
    returnToOriginal();
  }, [returnToOriginal]);

  useEffect(() => {
    // Com outra tela por cima (M2), o voltar do Android é dela, não cancela a preparação da Leitura Livre.
    if (Platform.OS === "web" || !reflowPreparing || !focused) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (previewOpen) setPreviewOpen(false); else handleCancelReflow();
      return true;
    });
    return () => listener.remove();
  }, [reflowPreparing, previewOpen, handleCancelReflow, focused]);

  // Pop-up do grifo aberto: o voltar do Android fecha o pop-up, não o livro (auditoria 08/12/2026, B13).
  const closePopupRef = useRef<() => void>(() => undefined);
  const popupOpen = selectionPopup !== null;
  useEffect(() => {
    if (Platform.OS === "web" || !popupOpen || !focused) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { closePopupRef.current(); return true; });
    return () => listener.remove();
  }, [popupOpen, focused]);

  const handleToggleFullscreen = useCallback(() => {
    if (Platform.OS !== "web") return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }, []);

  const charactersPerPage = estimateCharactersPerPage({
    totalCharacters,
    width,
    height,
    fontSize: settings.fontSize,
    lineHeight: settings.fontSize * 1.65,
    margin: settings.marginSize,
  });

  const totalPages = estimateTotalPages(totalCharacters, charactersPerPage);
  const appPaletteName = useAppPaletteName();
  const reduceMotion = useReduceMotion();
  const pageTurn = effectivePageTurn(settings.pageTurn ?? "slide", reduceMotion);
  // "Automático" também vale para o PDF; o tema salvo do PDF não muda.
  const pdfTheme = (selected: PdfReaderTheme) => (settings.resolveTheme ? settings.resolveTheme(selected) : selected) as PdfReaderTheme;
  const activePalette = isPdf && pdfReaderSettings
    ? readerChromePalette(pdfReaderThemes[pdfTheme(pdfReaderSettings.theme)], appPaletteName)
    : settings.palette;
  // Site (30/11/2026 no PC, 14/12/2026 no celular): a luminosidade escurece a página toda, e não só o texto (no Sépia inicial o contraste
  // caía para 3,2:1), e quem nunca mexeu nela lê sem escurecer.
  const pageLight = Platform.OS === "web" ? webPageLight(settings.brightness, settings.useSystemBrightness, DEFAULT_READER_BRIGHTNESS) : 1;
  const textWidth = (chosen: number, fontSize: number) => desktopReader ? comfortableTextWidth(fontSize, chosen) : chosen;
  // Fonte extra (03/12/2026): o arquivo embutido chega à página à parte; enquanto carrega, vale a reserva (serifada ou sem serifa).
  const readerFontFace = useReaderFontFace(isReflowPdf && pdfReaderSettings ? fontFamilies[pdfReaderSettings.font] : settings.fontFamily);
  const activeReaderSettings = isReflowPdf && pdfReaderSettings
    ? {
        fontSize: pdfReaderSettings.fontSize,
        fontFamily: fontFamilies[pdfReaderSettings.font],
        fontFace: readerFontFace,
        marginSize: pdfReaderSettings.margin,
        lineHeight: pdfReaderSettings.lineHeight,
        paragraphSpacing: pdfReaderSettings.paragraphSpacing,
        maxWidth: textWidth(pdfReaderSettings.maxWidth, pdfReaderSettings.fontSize),
        alignment: pdfReaderSettings.alignment,
        allowTextSelection: true,
        palette: activePalette,
        theme: pdfTheme(pdfReaderSettings.theme),
        pageSurfaceImage: paperTextureCss(settings.paperTexture ?? "none", activePalette.background, activePalette.text),
        pageTurn,
        readingFlow: settings.readingFlow ?? "paged",
        spread: spreadPages && (settings.readingFlow ?? "paged") === "paged",
      }
    : {
        fontSize: settings.fontSize,
        fontFamily: settings.fontFamily,
        fontFace: readerFontFace,
        marginSize: settings.marginSize,
        lineHeight: settings.lineHeight,
        paragraphSpacing: settings.paragraphSpacing,
        maxWidth: textWidth(settings.maxWidth, settings.fontSize),
        alignment: settings.alignment ?? "left",
        allowTextSelection: false,
        palette: activePalette,
        theme: settings.theme,
        pageSurfaceImage: paperTextureCss(settings.paperTexture ?? "none", activePalette.background, activePalette.text),
        pageTurn,
        readingFlow: settings.readingFlow ?? "paged",
        spread: spreadPages && (settings.readingFlow ?? "paged") === "paged",
      };

  const pageNumber = isPdf && !isReflowPdf
    ? pdfPage
    : isEpub || isReflowPdf
    ? epubPage
    : estimatePageNumber(progress * totalCharacters, totalCharacters, totalPages);

  // Ritmo por página e tempo para terminar o livro (EPUB e Leitura Livre, que têm páginas medidas). Só exibição; não toca posição nem documento.
  const timeLeftLabel = useReadingTimeLeft({ enabled: bookStatus === "ready" && (isEpub || isReflowPdf) && !studySelecting, page: epubPage, totalPages: epubTotalPages, userId: libraryAccountScope.userId });
  // Sessão de leitura medida e "Ler em foco por X min" (Fase 2). Só mede; não toca posição, documento nem progresso.
  const readingSession = useReadingSession({ bookId, format: isReflowPdf ? "reflow" : isPdf ? "pdf" : "epub", ready: bookStatus === "ready", page: pageNumber, visible: focused });
  const focusLabel = readingSession.focusLeft !== null ? `foco: ${readingSession.focusLeft} min` : null;
  // Marcos de leitura locais (FASE 5b): por conta e por livro, só neste aparelho; o rótulo some com as contagens.
  const [milestonePlan, setMilestonePlan] = useState<MilestonePlan | null>(null);
  const [milestonesVisible, setMilestonesVisible] = useState(false);
  const [focusCardVisible, setFocusCardVisible] = useState(false);
  useEffect(() => {
    let active = true; setMilestonePlan(null);
    const userId = libraryAccountScope.userId;
    if (userId) void appDependencies.readingMilestones.get(userId, bookId).then(plan => { if (active) setMilestonePlan(plan); }).catch(() => undefined);
    return () => { active = false; };
  }, [bookId]);
  const saveMilestones = useCallback((plan: MilestonePlan | null) => {
    const userId = libraryAccountScope.userId;
    setMilestonesVisible(false);
    if (!userId) { setReflowFeedback("Entre na sua conta para salvar marcos."); return; }
    void appDependencies.readingMilestones.set(userId, bookId, plan).then(() => setMilestonePlan(plan))
      .catch(() => setReflowFeedback("Não foi possível salvar os marcos deste livro."));
  }, [bookId]);
  const milestoneText = milestonePlan ? milestoneLabel(milestonePlan, progress) : null;
  const displayedTotalPages = isPdf && !isReflowPdf
    ? pdfTotalPages
    : isEpub || isReflowPdf
    ? epubTotalPages
    : totalPages;

  const handlePdfTotalPages = useCallback(
    (count: number) => {
      if (!Number.isFinite(count) || count <= 0) return;
      const restoredPage = Math.max(
        1,
        Math.min(
          count,
          Math.round(initialPdfProgress.current * Math.max(0, count - 1)) + 1
        )
      );
      setPdfTotalPages(count);
      setPdfPage(restoredPage);
      setProgress(count > 1 ? (restoredPage - 1) / (count - 1) : 0);
    },
    [setProgress]
  );

  // Outra tela aberta por cima do leitor (auditoria 08/12/2026, M2): o brilho do sistema volta; de volta ao leitor, o dele volta.
  useNativeReaderBrightness({ bookId, ready: focused && bookStatus === "ready", brightness: settings.brightness, useSystemBrightness: settings.useSystemBrightness });

  const handleProgress = (nextProgress: number, origin: ReaderNavigationOrigin = "SLIDER_COMMIT") => {
    if (studySelecting) return;
    if (isEpub || isReflowPdf) {
      // O controle deslizante e o sumário também esperam a posição salva ser aplicada (auditoria 08/12/2026, M10).
      if (epubTotalPages < 1 || reflowRestoreState !== "inactive") return;
      const target = Math.max(1, Math.min(epubTotalPages, Math.round(nextProgress * (epubTotalPages - 1)) + 1));
      const id = ++epubNavigationRequestId.current;
      requestedNavigationId.current = id;
      setRequestedPage(target);
      setEpubNavigationRequest({ id, pageNumber: target, origin });
      readerNavigationDiagnostic(origin, { operationId: id, requestedPage: target,
        confirmedPage: epubPage, currentPage: epubPage, targetPage: target, totalPages: epubTotalPages,
        sliderDragging: false, controlsVisible });
      return;
    }
    setProgress(nextProgress);

    const pdfPageNumber =
      isPdf && !isReflowPdf && pdfTotalPages > 0
        ? Math.max(
            1,
            Math.min(
              pdfTotalPages,
              Math.round(nextProgress * Math.max(0, pdfTotalPages - 1)) + 1
            )
          )
        : null;

    if (pdfPageNumber !== null) setPdfPage(pdfPageNumber);

    const currentChapterId =
      (isReflowPdf ? pdfReflowChapters : chapters)[epubChapterIndex]?.id ??
      (isReflowPdf ? pdfReflowChapters : chapters)[0]?.id ??
      null;

    if (isPdf) {
      const progressKey = isReflowPdf ? "reflowProgress" : "originalProgress";
      setPdfReaderSettings(current => current ? { ...current, [progressKey]: nextProgress } : current);
    }
    void appDependencies.updateReadingProgress.execute({
        bookId,
        currentChapterId,
        cfiPosition: persistedLocation.current,
        percentage: nextProgress,
        pageNumber:
          pdfPageNumber ??
          (isEpub || isReflowPdf
            ? 1
            : estimatePageNumber(
                nextProgress * totalCharacters,
                totalCharacters,
                totalPages
              )),
      }).catch(() => console.log("[ReaderProgress] Failed to persist acknowledged position"));
  };

  const handleEpubPageInfo = useCallback((info: EpubPageInfo) => {
    const { readingAnchor: privateAnchor, ...diagnostic } = info;
    readerNavigationDiagnostic("VIEWER_CONFIRMATION", { ...diagnostic, confirmedPage: info.pageNumber, controlsVisible: useReaderStore.getState().controlsVisible });
    if (info.operationId !== undefined && info.operationId < acceptedNavigationId.current) return;
    if (info.operationId !== undefined) acceptedNavigationId.current = info.operationId;
    if (info.operationId !== undefined && info.operationId >= requestedNavigationId.current) {
      setRequestedPage(null);
    }
    console.log(`[FORENSIC:handleEpubPageInfo] received page=${info.pageNumber} total=${info.totalPages} layoutReady=${Boolean(info.layoutReady)} chapter=${info.chapterIndex} | closure:epubTotalPages=${epubTotalPages} initialEpubProgress=${initialEpubProgress.current} reflowRestoreState=${reflowRestoreState}`);

    if ((isEpub || isReflowPdf) && reflowRestoreState !== "inactive") {
      if (!info.layoutReady) {
        console.log(`[FORENSIC:reflowRestore] ignored provisional page info page=${info.pageNumber} total=${info.totalPages} state=${reflowRestoreState}`);
        return;
      }

      const anchorAcknowledged = restoreTextAnchor && info.origin === "RESTORE" && info.anchorRestoreStatus;
      if (restoreTextAnchor && !anchorAcknowledged) {
        // Only the dedicated restore ACK may release the saved textual intent.
        setEpubTotalPages(info.totalPages);
        const fallback = Math.max(0, Math.min(1, initialEpubProgress.current ?? 0));
        setEpubPage(Math.round(fallback * Math.max(0, info.totalPages - 1)) + 1);
        setReflowRestoreState("applying");
        return;
      }
      if (anchorAcknowledged) {
        if (info.anchorRestoreStatus === "missing" || info.anchorRestoreStatus === "ambiguous") {
          positionRestoreFailed.current = true;
          setStudyFeedback(previewAnchorRestore.current
            ? "O trecho em que você parou na prévia não pôde ser localizado com segurança no livro completo. Confira a posição antes de continuar."
            : "O trecho salvo não pôde ser localizado com segurança. A posição por progresso foi recuperada; confira a leitura antes de continuar.");
          setStudyVisible(true);
        }
        initialEpubProgress.current = null;
        reflowRestoreTarget.current = null;
        previewAnchorRestore.current = false;
        setReflowRestoreState("inactive");
      } else {
      const savedProgress = Math.max(0, Math.min(1, initialEpubProgress.current ?? 0));
      const restoredPage = Math.max(
        1,
        Math.min(info.totalPages, Math.round(savedProgress * Math.max(0, info.totalPages - 1)) + 1)
      );
      const previousTarget = reflowRestoreTarget.current;
      const targetChanged = !previousTarget || previousTarget.page !== restoredPage || previousTarget.totalPages !== info.totalPages;

      if (reflowRestoreState === "pending" || targetChanged) {
        reflowRestoreTarget.current = { page: restoredPage, totalPages: info.totalPages };
        setEpubTotalPages(info.totalPages);
        setEpubPage(restoredPage);
        setEpubChapterIndex(info.chapterIndex);
        if (info.chapterLocations) setChapterLocations(info.chapterLocations);
        if (info.chapterTitle) setChapterTitle(info.chapterTitle);
        console.log(`[FORENSIC:reflowRestore] applying savedProgress=${savedProgress} page=${restoredPage} total=${info.totalPages} iframePage=${info.pageNumber}`);
        setReflowRestoreState("applying");
        if (info.pageNumber !== restoredPage) return;
      } else if (
        info.pageNumber !== reflowRestoreTarget.current?.page ||
        info.totalPages !== reflowRestoreTarget.current?.totalPages
      ) {
        console.log(`[FORENSIC:reflowRestore] awaiting iframe acknowledgement target=${reflowRestoreTarget.current?.page}/${reflowRestoreTarget.current?.totalPages} received=${info.pageNumber}/${info.totalPages}`);
        return;
      }

      initialEpubProgress.current = null;
      reflowRestoreTarget.current = null;
      setReflowRestoreState("inactive");
      console.log(`[FORENSIC:reflowRestore] completed page=${info.pageNumber} total=${info.totalPages}`);
      }
    }

    setEpubTotalPages(info.totalPages);
    const page = info.pageNumber;

    setEpubPage(page);
    setEpubChapterIndex(info.chapterIndex);
    if (info.chapterLocations) setChapterLocations(info.chapterLocations);
    if (info.chapterTitle) setChapterTitle(info.chapterTitle);

    const nextProgress =
      info.totalPages > 1 ? (page - 1) / (info.totalPages - 1) : 0;
    setProgress(nextProgress);
    // Recontar as páginas (painel encaixado no PC, janela, fonte) não move a leitura: o mesmo trecho cai noutra página e noutro
    // percentual, e gravar isso mandava uma posição transitória à conta (teste no site, 22/12/2026). Só uma navegação grava.
    if (info.origin === "LAYOUT_RECALC" || info.origin === "SETTINGS_LAYOUT") return;

    const progressChapters = isReflowPdf ? pdfReflowChapters : chapters;
    const currentChapterId =
      progressChapters[info.chapterIndex]?.id ?? progressChapters[0]?.id ?? null;

    if (isPdf) {
      const progressKey = isReflowPdf ? "reflowProgress" : "originalProgress";
      setPdfReaderSettings(current => current ? { ...current, [progressKey]: nextProgress } : current);
    }
    if (positionRestoreFailed.current) {
      if (!info.operationId || ["RESTORE", "LAYOUT_RECALC", "SETTINGS_LAYOUT"].includes(info.origin ?? "")) return;
      positionRestoreFailed.current = false;
    }
    if (info.readingAnchor) {
      try { persistedLocation.current = encodeReaderLocation(isReflowPdf ? "pdf-reflow" : "epub", info.readingAnchor); anchorPage.current = page; } catch { return; }
    } else if (anchorPage.current !== null && page !== anchorPage.current) {
      // Página só de imagem, sem texto para ancorar (auditoria 08/12/2026, B4): a âncora antiga é de outra página e, ao reabrir,
      // levaria o livro para trás. Sem âncora, a posição salva é a porcentagem desta página.
      persistedLocation.current = null;
      anchorPage.current = null;
    }
    // UI/layout ACKs must not produce a new durable operation for the same position.
    const position = { bookId, currentChapterId, percentage: nextProgress, pageNumber: page, cfiPosition: persistedLocation.current };
    const writeKey = JSON.stringify(position);
    if (writeKey === lastProgressWrite.current) return;
    lastProgressWrite.current = writeKey;
    void appDependencies.updateReadingProgress.execute({
        bookId,
        currentChapterId,
        cfiPosition: persistedLocation.current,
        percentage: nextProgress,
        pageNumber: page,
      }).catch(() => { if (lastProgressWrite.current === writeKey) lastProgressWrite.current = null; console.log("[ReaderProgress] Failed to persist acknowledged position"); });
  }, [
    bookId,
    chapters,
    epubTotalPages,
    isPdf,
    isReflowPdf,
    reflowRestoreState,
    restoreTextAnchor,
    pdfReflowChapters,
    epubPage,
    setProgress,
  ]);

  const changePage = (nextPage: number, origin?: ReaderNavigationOrigin) => {
    if (studySelecting) return;
    // Enquanto a posição salva é aplicada (auditoria 08/12/2026, M10), virar a página é ignorado. A virada cancelava a restauração no
    // documento e o leitor ficava preso: não gravava a posição e grifos e "Ver no livro" ficavam bloqueados até reabrir o livro.
    if ((isEpub || isReflowPdf) && reflowRestoreState !== "inactive") return;
    const pageCount = isPdf && !isReflowPdf
      ? pdfTotalPages
      : isEpub || isReflowPdf
      ? epubTotalPages
      : totalPages;
    if (pageCount < 1) return;
    const page = Math.max(1, Math.min(pageCount, nextPage));
    if ((isEpub || isReflowPdf) && page !== epubPage) {
      const id = ++epubNavigationRequestId.current;
      requestedNavigationId.current = id;
      setRequestedPage(page);
      setEpubNavigationRequest({
        id,
        direction: page > epubPage ? 1 : -1,
        origin: origin ?? (page > epubPage ? "NEXT_PAGE" : "PREVIOUS_PAGE"),
      });
      return;
    }
    handleProgress(pageCount > 1 ? (page - 1) / (pageCount - 1) : 0);
  };

  const pdfSpread = desktopReader && isPdf && !isReflowPdf && settings.readingFlow !== "scroll" && (settings.desktopPdfPages ?? "one") === "two";
  const pdfStep = pdfSpread && pdfVisiblePages === 2 ? 2 : 1;
  // Com duas páginas, avança e volta pelo par que está na tela, sem pular nem repetir nenhuma.
  const turnPage = (direction: -1 | 1, origin?: ReaderNavigationOrigin) => {
    const from = pdfStep === 2 && pageNumber % 2 === 0 ? pageNumber - 1 : pageNumber;
    if (pdfStep === 2 && direction > 0 && from + 2 > pdfTotalPages) return;
    changePage(from + direction * pdfStep, origin);
  };

  const handleBookSearch = () => {
    const query = bookSearchText.trim();
    if (!query) return;
    bookSearchRequest.current = ++studySequence.current;
    setBookSearch({ query, status: "searching", total: 0, results: [], opened: null });
    setStudyRequest({ id: bookSearchRequest.current, type: "studySearch", query });
  };
  // Abre o trecho: o documento vira a página e o marca; a resposta fecha o painel, e a lista continua lá para o próximo.
  const openSearchMatch = (index: number) => {
    const match = bookSearch?.results[index];
    if (!match) return;
    bookSearchRequest.current = ++studySequence.current;
    setBookSearch(current => current && { ...current, opened: index, message: undefined });
    setStudyRequest({ id: bookSearchRequest.current, type: "studySearchGo", section: match.section, start: match.start, end: match.end });
  };
  const namedSearch = useMemo(() => {
    const titles = new Map((isReflowPdf ? pdfReflowChapters : chapters).map(chapter => [chapter.id, chapter.title.trim()]));
    return bookSearch && { ...bookSearch, results: bookSearch.results.map(item => ({ ...item, chapterTitle: titles.get(item.chapterId) || null })) };
  },
    [bookSearch, chapters, isReflowPdf, pdfReflowChapters]);
  useEffect(() => {
    if (bookSearch?.status !== "searching") return;
    const timer = setTimeout(() => setBookSearch(current => current?.status === "searching" ? { ...current, status: "error", message: "O leitor não respondeu. Espere o livro abrir e busque de novo." } : current), 15000);
    return () => clearTimeout(timer);
  }, [bookSearch?.status]);

  const navigateToReaderChapter = (chapterIndex: number) => {
    const location = chapterLocations.find((item) => item.chapterIndex === chapterIndex);
    if (!location || epubTotalPages < 1) return;
    const targetPage = Math.min(epubTotalPages, location.pageNumber);
    handleProgress(epubTotalPages > 1 ? (targetPage - 1) / (epubTotalPages - 1) : 0, "CONTENTS");
    setReaderPanel(null);
  };

  const runShortcut = useRef<(shortcut: ReaderShortcut) => void>(() => undefined);
  const runDesktopInput = useRef<(input: ReaderDesktopInput) => void>(() => undefined);
  const windowOpen = readerPanel !== null || studyVisible || shortcutsVisible || quoteCard !== null || milestonesVisible || focusCardVisible
    || (pdfModeChooserVisible && isPdf) || reflowPreparing || previewOpen || figurePage !== null;
  const letters = settings.letterShortcuts ?? true;
  const desktopKey = useReaderShortcuts({
    enabled: focused && desktopReader && bookStatus === "ready" && !windowOpen,
    context: {
      text: textReader, letters,
      vertical: settings.readingFlow === "scroll" || (isPdf && !isReflowPdf),
      selection: selectionPopup ? selectionPopup.original ? "word" : "text" : null,
    },
    run: useCallback((shortcut: ReaderShortcut) => runShortcut.current(shortcut), []),
  });
  const handleDesktopInput = useCallback((input: ReaderDesktopInput) => runDesktopInput.current(input), []);
  const desktopInput = useMemo(() => desktopReader ? { letters } : null, [desktopReader, letters]);
  useReaderMenuFocus(desktopReader && bookStatus === "ready", controlsVisible && !studySelecting, useCallback(() => setControlsVisible(true), [setControlsVisible]));
  useEffect(() => { setShortcutsVisible(false); setScrollRequest(null); setPdfVisiblePages(1); }, [bookId]);

  // "Ver no livro" (Estudo 2.0, fase 2): só depois que o livro abriu e a posição salva foi restaurada, vai uma vez ao trecho
  // pedido pelo flashcard, pelo mesmo caminho de um grifo do painel (aviso quando o trecho some ou se repete).
  const readyForJump = textReader ? reflowRestoreState === "inactive" && epubTotalPages > 0 : isPdf && pdfTotalPages > 0;
  // O pedido é pego quando o leitor deste livro abre, não quando termina de carregar: um livro grande que leva minutos para abrir
  // não perde mais o trecho sem aviso (auditoria 08/12/2026, B2). Sair do leitor antes de ficar pronto descarta o pedido.
  const pendingJump = useRef<{ bookId: string; anchor: ReadingAnchor } | null>(null);
  // Antes dos retornos de "carregando" e "erro": a ordem dos hooks não pode mudar entre renderizações.
  useEffect(() => {
    const anchor = takeReaderJump(bookId);
    pendingJump.current = anchor ? { bookId, anchor } : null;
  }, [bookId]);
  useEffect(() => {
    if (!readyForJump) return;
    const request = pendingJump.current;
    if (!request || request.bookId !== bookId) return;
    pendingJump.current = null;
    const anchor = request.anchor;
    if (anchor.kind === "epub-text" && !textReader) {
      setStudyFeedback("Este trecho é da Leitura Livre. Abra a Leitura Livre para ir até ele.");
      setStudyVisible(true);
      return;
    }
    flashcardJump.current = anchor.kind === "epub-text";
    navigateToAnchor(anchor);
  }, [readyForJump, bookId]);
  // Sair do leitor tira a tela da pilha. Com push, ele ficava montado por trás da Biblioteca: o voltar reabria uma cópia antiga que
  // gravava posição velha, e atalhos, brilho e sessão continuavam ligados (auditoria 08/12, G1). Sem a Biblioteca na pilha, troca a tela.
  const leaveReader = () => router.dismissTo("/(tabs)/library");

  if (bookStatus === "loading") {
    return (
      <View
        style={[
          styles.center,
          {
            backgroundColor: settings.palette.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <ActivityIndicator size="large" color={settings.palette.accent} />
        <Text style={{ color: settings.palette.secondaryText, marginTop: 14 }}>
          Abrindo livro...
        </Text>
      </View>
    );
  }

  if (bookStatus === "error") {
    return (
      <View
        style={[
          styles.center,
          {
            backgroundColor: settings.palette.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <Text style={{ ...typography.body, color: settings.palette.text, fontWeight: "600" }}>
          {bookError ?? "Não foi possível abrir este livro."}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={leaveReader}
          style={styles.backButton}
        >
          <Text style={{ color: settings.palette.accent, fontWeight: "600" }}>
            Voltar à biblioteca
          </Text>
        </Pressable>
      </View>
    );
  }

  const closeSelectionPopup = () => {
    popupIntent.current = false; setSelectionPopup(null); setTextGesture(false);
    if (pdfWordId.current !== null) { pdfWordId.current = null; setPdfWordRequest(null); return; }
    setStudyRequest({ id: ++studySequence.current, type: "studySelection", enabled: false });
  };
  closePopupRef.current = closeSelectionPopup;
  const selectTextAt = textReader ? (x: number, y: number) => {
    if (studyVisible || readerPanel || selectionPopup) return;
    popupIntent.current = true; studySelectionIntent.current = false; setStudyFeedback(null);
    setSelectionPopup({ anchor: null, error: null, busy: true });
    setStudyRequest({ id: ++studySequence.current, type: "studySelectAt", x, y });
  } : undefined;
  const selectPdfWordAt = isPdf && !isReflowPdf ? (x: number, y: number) => {
    if (studyVisible || readerPanel || selectionPopup) return;
    pdfWordId.current = ++studySequence.current;
    setSelectionPopup({ anchor: null, original: true, error: null, busy: true });
    setPdfWordRequest({ id: pdfWordId.current, x, y });
  } : undefined;
  const selectTextFromZone = selectTextAt ? (x: number, y: number) => {
    if (studyVisible || readerPanel || selectionPopup) return;
    setTextGesture(true); selectTextAt(x, y);
  } : undefined;
  // Arrastar depois do toque longo estende o trecho; ao soltar, o documento responde ao mesmo pedido com o trecho final.
  const dragTextTo = textReader ? (x: number, y: number, final: boolean, moved: boolean) => {
    if (final) setTextGesture(false);
    if (!popupIntent.current || !moved) return;
    setStudyRequest({ id: studySequence.current, type: "studyDragTo", x, y, final });
    if (final) setSelectionPopup(current => current ? { ...current, busy: true, error: null } : current);
  } : undefined;
  const adjustSelection = (op: ReaderStudyAdjust) => {
    const anchor = selectionPopup?.anchor; if (!anchor || selectionPopup?.busy) return;
    setSelectionPopup({ anchor, error: null, busy: true });
    setStudyRequest({ id: ++studySequence.current, type: "studyAdjust", anchor, op });
  };
  // Texto para definir e traduzir; as vizinhanças só servem para adivinhar o idioma no aparelho.
  const lookupAnchor = selectionPopup?.anchor, lookupWord = selectionPopup?.pdfWord;
  const lookupText = lookupAnchor ? { text: readableQuote(lookupAnchor.quote, selectionPopup?.text), context: `${lookupAnchor.prefix}${lookupAnchor.quote}${lookupAnchor.suffix}` }
    : lookupWord?.word ? { text: lookupWord.word, context: lookupWord.context } : null;
  // Vocabulário: a frase vem do leitor; no PDF Original, do texto em volta da palavra.
  const lookupSentence = selectionPopup?.sentence ?? null;
  // Capítulo do trecho pela âncora (B10); o título da tela só quando o capítulo não está na lista.
  const shownChapter = chapterTitle && chapterTitle !== "Abrindo livro..." ? chapterTitle : null;
  const chapterOf = (anchor: TextReadingAnchor) => anchorChapterTitle(anchor, isReflowPdf ? pdfReflowChapters : chapters, shownChapter);
  // Cartões de foco e de marcos: no site sem Web Share, o texto é copiado e a pessoa é avisada (B12).
  const shareCard = (text: string) => {
    void shareMessage(text).then(result => { if (result === "copied") setReflowFeedback("Texto copiado. Cole onde quiser compartilhar."); })
      .catch(error => setReflowFeedback(failureMessage(error, "Não foi possível compartilhar.")));
  };
  const saveSelection = async (color: HighlightColor) => {
    const anchor = selectionPopup?.anchor; if (!anchor || selectionPopup?.busy) return;
    setSelectionPopup({ anchor, error: null, busy: true });
    try {
      await appDependencies.highlightRepository.save(createStudyHighlight({ bookId, anchor, chapterTitle: chapterOf(anchor) ?? "", color, mode: highlightMode }));
      closeSelectionPopup(); setSelectionNotice(`Grifo salvo em ${studyColorNames[color].toLowerCase()}.`);
      await reloadHighlights().catch(() => undefined);
    } catch (error) {
      // Rascunho preservado: o trecho continua no pop-up para tentar de novo.
      setSelectionPopup({ anchor, error: failureMessage(error, "Não foi possível salvar o grifo."), busy: false });
    }
  };
  const noteSelection = () => {
    const anchor = selectionPopup?.anchor; if (!anchor) return;
    closeSelectionPopup();
    studySelectionIntent.current = true; setStudyAnchor(anchor); setStudySelectionCaptured(true); setStudyFeedback(null); setStudyVisible(true);
  };
  const navigateToAnchor = (anchor: ReadingAnchor) => {
    if (anchor.kind === "pdf-page") {
      if (!isPdf || isReflowPdf || anchor.sourcePage > pdfTotalPages) { setStudyFeedback("Esta página fonte não está disponível neste modo ou arquivo."); return; }
      handleProgress(pdfTotalPages > 1 ? (anchor.sourcePage - 1) / (pdfTotalPages - 1) : 0); setStudyFeedback(null); setStudyVisible(false); return;
    }
    // A text location (Leitura Livre) cannot be shown in the PDF Original.
    if (!textReader) { setStudyFeedback("Este marcador é um trecho da Leitura Livre. Abra a Leitura Livre para ir até ele."); return; }
    setStudyLoading(true); setStudyRequest({ id: ++studySequence.current, type: "studyNavigate", anchor });
  };
  const studySelection = () => {
    const anchor = selectionPopup?.anchor; if (!anchor || selectionPopup?.busy) return;
    const text = readableQuote(anchor.quote, selectionPopup?.text);
    closeSelectionPopup();
    setFlashcardPassage({ anchor, text, chapterTitle: chapterOf(anchor) });
  };
  const openMarkings = () => { studySelectionIntent.current = false; setStudySelectionCaptured(false); setStudyVisible(true); setStudyAnchor(null); setStudyFeedback(null); };
  const desktopTabs = sideTabs(readerChapterItems.length > 0, textReader);
  const desktopPanel = settings.desktopPanel ?? "closed";
  const desktopTab = desktopTabs.find(tab => tab === desktopPanel) ?? desktopTabs[0];
  const toggleSidePanel = () => { setStudyFeedback(null); settings.setDesktopPanel?.(sidePanelOpen ? "closed" : desktopTabs[0]); };
  // Trecho escolhido com o mouse ou pelo teclado: mesmo pop-up e mesma gravação do toque longo.
  const askSelection = (request: Pick<ReaderStudyRequest, "type" | "op" | "anchor">) => {
    popupIntent.current = true; studySelectionIntent.current = false; setStudyFeedback(null);
    setSelectionPopup(current => ({ anchor: current?.anchor ?? null, text: current?.text, error: null, busy: true }));
    setStudyRequest({ id: ++studySequence.current, ...request });
  };
  const moveText = (amount: number, unit: "px" | "screen") => setScrollRequest(current => ({ id: (current?.id ?? 0) + 1, by: amount, unit }));
  runShortcut.current = shortcut => {
    const scrolling = settings.readingFlow === "scroll";
    switch (shortcut) {
      case "next": case "previous": {
        const direction = shortcut === "next" ? 1 : -1;
        if (scrolling) moveText(direction * 0.9, "screen"); else turnPage(direction);
        return;
      }
      case "down": moveText(90, "px"); return;
      case "up": moveText(-90, "px"); return;
      case "escape":
        if (selectionPopup) closeSelectionPopup();
        else if (studySelecting) { popupIntent.current = false; setStudySelecting(false); setStudyRequest({ id: ++studySequence.current, type: "studySelection", enabled: false }); }
        else handleToggleControls();
        return;
      case "search": if (textReader) setReaderPanel("search"); return;
      case "contents": toggleSidePanel(); return;
      case "markings": openMarkings(); return;
      case "help": setShortcutsVisible(true); return;
      case "highlight": if (!selectionPopup) askSelection({ type: "studyKeyboardWord", op: "first" }); return;
      case "wordNext": case "wordPrevious": case "shrink":
        if (selectionPopup?.anchor && !selectionPopup.busy) askSelection({ type: "studyKeyboardWord", op: shortcut === "shrink" ? "shrink" : shortcut === "wordNext" ? "next" : "previous", anchor: selectionPopup.anchor });
        return;
      case "grow": adjustSelection("growEnd"); return;
      default: void saveSelection(SHORTCUT_COLORS[shortcut]);
    }
  };
  runDesktopInput.current = input => {
    if (input.event === "key") { desktopKey(input); return; }
    if (input.event === "place") { setPopupOnTop(input.low); return; }
    if (windowOpen) return;
    if (input.event === "turn") { if (!selectionPopup) turnPage(input.direction); }
    else if (input.event === "menus") { if (!selectionPopup && !studySelecting) handleToggleControls(); }
    else if (input.event === "select") { if (!selectionPopup && !studySelecting) askSelection({ type: "studyMouseSelection" }); }
    else if (selectionPopup) closeSelectionPopup();
  };
  // PC: EPUB e Leitura Livre numa folha centralizada com margem (o PDF Original tem seu próprio enquadramento).
  const desktopSheet = desktopReader && (isEpub || isReflowPdf)
    ? desktopReaderFrame({ width: width - dockLeft - dockRight, height, layout: desktopReaderLayout(settings.readingFlow ?? "paged", settings.desktopPages ?? "two", spreadFits),
        text: { width: activeReaderSettings.maxWidth, margin: activeReaderSettings.marginSize } })
    : null;
  const readerDocument = (
    <View style={[styles.documentSurface, documentSafeInsets(Platform.OS, insets), dockLeft || dockRight ? { left: dockLeft, right: dockRight } : null,
      desktopSheet ? [styles.desktopSheet, { left: dockLeft + desktopSheet.left, right: dockRight + desktopSheet.right, top: desktopSheet.top, bottom: desktopSheet.bottom, backgroundColor: activePalette.background }] : null,
      pageLight < 1 ? { filter: `brightness(${pageLight})` } as ViewStyle : null]}>
      {!(isReflowPdf && !pdfReflowDocument) ? <DocumentReaderAdapter
        mimeType={bookMimeType}
        filePath={bookFilePath}
        chapters={chapters}
        pdfPage={pdfPage}
        pdfPageMode={settings.readingFlow === "scroll" ? "single" : pdfReaderSettings?.layout ?? pdfPageMode}
        pdfFitMode={pdfReaderSettings?.fitMode ?? "page"}
        pdfZoom={pdfReaderSettings?.zoom ?? 1}
        pdfRotation={pdfReaderSettings?.rotation ?? 0}
        pdfFlow={settings.readingFlow === "scroll" ? "scroll" : "paged"}
        onPdfScrollPage={page => { if (pdfTotalPages > 0 && page !== pdfPage) handleProgress(pdfTotalPages > 1 ? (page - 1) / (pdfTotalPages - 1) : 0); }}
        pdfReadingMode={pdfReadingMode}
        pdfReflowChapters={pdfReflowChapters}
        epubPage={epubPage}
        initialRestorePending={(isEpub || isReflowPdf) && reflowRestoreState !== "inactive"}
        restoreTargetReady={(isEpub || isReflowPdf) && reflowRestoreState === "applying"}
        restoreTextAnchor={restoreTextAnchor}
        epubNavigationRequest={epubNavigationRequest}
        settings={activeReaderSettings}
        onPdfTotalPages={handlePdfTotalPages}
        onEpubPageInfo={handleEpubPageInfo}
        onProgressChange={handleProgress}
        onPreviousPage={() => turnPage(-1, "TOUCH_ZONE")}
        onNextPage={() => turnPage(1, "TOUCH_ZONE")}
        onToggleControls={handleToggleControls}
        studyRequest={studyRequest}
        onStudyResult={handleStudyResult}
        studySelecting={studySelecting}
        panelOpen={readerPanel !== null || studyVisible || selectionPopup !== null}
        onLongPressText={selectTextAt ?? selectPdfWordAt}
        pdfWordRequest={pdfWordRequest}
        onPdfWord={handlePdfWord}
        pdfFigureRequest={pdfFigure.request}
        onPdfFigure={pdfFigure.onFigure}
        onZoneLongPressText={selectTextFromZone}
        onDragText={dragTextTo}
        textGesture={textGesture}
        desktop={desktopInput}
        keyboard={focused}
        onDesktopInput={handleDesktopInput}
        scrollRequest={scrollRequest}
        pdfSpread={pdfSpread}
        onPdfVisiblePages={setPdfVisiblePages}
        studyHighlights={modeHighlights}
      /> : null}
    </View>
  );
  const readerControlProps = {
    hideReadingCounts: settings.hideReadingCounts,
    timeLeftLabel: [timeLeftLabel, focusLabel, milestoneText].filter(Boolean).join(" · ") || null,
    requestedPage,
    operationId: requestedNavigationId.current,
    diagnosticContext: { mode: isPdf ? (isReflowPdf ? "reflow" : "original") : "epub", controlsVisible, reflowPreparing, feedback: Boolean(reflowFeedback) } as ReaderUiContext,
    visible: controlsVisible && !studySelecting,
    title: bookTitle,
    chapterTitle,
    progress,
    pageNumber,
    totalPages: displayedTotalPages,
    accent: activePalette.accent,
    text: activePalette.text,
    secondaryText: activePalette.secondaryText,
    background: activePalette.background,
    onBack: leaveReader,
    onSettings: () => setReaderPanel("appearance"),
    onHeaderHeight: setHeaderHeight,
    onSearch: isEpub || isReflowPdf ? () => setReaderPanel("search") : undefined,
    onContents: desktopReader ? toggleSidePanel : readerChapterItems.length > 0 ? () => setReaderPanel("contents") : undefined,
    contentsLabel: desktopReader ? sidePanelOpen ? "Fechar o painel lateral" : "Abrir o painel lateral: sumário, grifos e marcadores" : undefined,
    onShortcuts: desktopReader ? () => setShortcutsVisible(true) : undefined,
    onStudy: isEpub || isPdf ? openMarkings : undefined,
    onProgressChange: handleProgress,
    onPagePrevious: () => turnPage(-1),
    onPageNext: () => turnPage(1),
  };
  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: dimColor(activePalette.background, pageLight) },
      ]}
    >
      {/* Outra tela aberta por cima do leitor (auditoria 08/12/2026, M2): a barra de status volta a ser a dela. */}
      {focused ? <StatusBar
        barStyle={["dark", "black"].includes(pdfReaderSettings ? pdfTheme(pdfReaderSettings.theme) : settings.theme) ? "light-content" : "dark-content"}
      /> : null}

      <View style={styles.reader}>
        {isReflowPdf ? (
          <ReaderControls
            {...readerControlProps}
            layoutMode="overlay"
          >
            {readerDocument}
          </ReaderControls>
        ) : (
          <>
            {readerDocument}
            <ReaderControls {...readerControlProps} layoutMode="overlay" />
          </>
        )}

        {desktopReader ? <ReaderFocusStyles color={activePalette.accent} outside={activePalette.background} /> : null}
        {sidePanelOpen ? <ReaderSidePanel bookId={bookId} width={SIDE_PANEL_WIDTH} palette={activePalette}
          menusVisible={controlsVisible && !studySelecting}
          tabs={desktopTabs} tab={desktopTab} onTab={tab => { setStudyFeedback(null); settings.setDesktopPanel?.(tab); }} onClose={toggleSidePanel}
          chapters={readerChapterItems} chapterIndex={epubChapterIndex} onChapter={navigateToReaderChapter}
          highlights={modeHighlights ?? []} reloadKey={studyVisible} feedback={studyVisible ? null : studyFeedback}
          onNavigate={navigateToAnchor} onOpenMarkings={openMarkings} /> : null}
        {shortcutsVisible ? <ReaderShortcutsModal palette={activePalette} text={textReader} letters={letters} onLettersChange={value => settings.setLetterShortcuts?.(value)} onClose={() => setShortcutsVisible(false)} /> : null}

        <MotionCuesOverlay color={activePalette.text} />
        {studySelecting ? <View style={{ position: "absolute", bottom: Math.max(insets.bottom, 12) + 64, left: 16, right: 16, zIndex: 30, backgroundColor: activePalette.panel, padding: 12, borderRadius: 8 }}><Text style={{ color: activePalette.text }}>{Platform.OS === "web" ? "Arraste sobre o texto. Solte para escolher a cor." : "Toque e segure uma palavra. Ajuste a seleção e solte para escolher a cor."}</Text>{studyFeedback ? <Text accessibilityRole="alert" style={{ color: activePalette.text }}>{studyFeedback}</Text> : null}<Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }} onPress={() => { studySelectionIntent.current = false; setStudySelectionCaptured(false); setStudySelecting(false); setStudyVisible(true); setStudyRequest({ id: ++studySequence.current, type: "studySelection", enabled: false }); }}><Text style={{ color: activePalette.accent, paddingVertical: 10 }}>Cancelar seleção</Text></Pressable></View> : null}
        {selectionPopup ? <HighlightSelectionPopup quote={selectionPopup.anchor?.quote ?? selectionPopup.pdfWord?.word ?? null} markable={!selectionPopup.original}
          lookup={lookupText ? <ReaderLookup passage={currentBook ? { bookId: currentBook.id, bookTitle, sentence: lookupAnchor ? lookupSentence?.text ?? null : sentenceFromContext(lookupText.context, lookupText.text), at: lookupSentence?.at, chapterTitle: lookupAnchor ? chapterOf(lookupAnchor) : shownChapter, anchor: lookupAnchor ?? null } : null} text={lookupText.text} context={lookupText.context} target={settings.translateTo ?? DEFAULT_TRANSLATE_TO} busy={selectionPopup.busy} palette={activePalette} /> : null} error={selectionPopup.error} busy={selectionPopup.busy} palette={activePalette}
          desktop={desktopReader ? { left: dockLeft, right: dockRight, top: popupOnTop && !selectionPopup.original } : null} narrow={width < 440}
          bottom={Math.max(insets.bottom, 12) + 12} onColor={color => void saveSelection(color)} onAdjust={adjustSelection} onNote={noteSelection}
          onShare={() => { if (selectionPopup.anchor) setQuoteCard(readableQuote(selectionPopup.anchor.quote, selectionPopup.text)); }}
          onStudy={selectionPopup.anchor?.kind === "epub-text" ? studySelection : undefined} onCancel={closeSelectionPopup} /> : null}
        {flashcardPassage && currentBook ? <PassageFlashcardComposer passage={flashcardPassage} book={{ id: currentBook.id, title: bookTitle }}
          onClose={() => setFlashcardPassage(null)} onDone={message => setSelectionNotice(message)} /> : null}
        {figurePage !== null && currentBook && isPdf && !isReflowPdf ? <FigureCardComposer book={{ id: currentBook.id, title: bookTitle }} page={figurePage} totalPages={pdfTotalPages}
          render={pdfFigure.render} onClose={() => setFigurePage(null)} onDone={message => setSelectionNotice(message)} /> : null}
        {quoteCard !== null ? <QuoteCardModal quote={quoteCard} title={bookTitle} author={currentBook?.author ?? null} cover={currentBook?.coverImagePath ?? null} chapter={chapterTitle && chapterTitle !== "Abrindo livro..." ? chapterTitle : null} paletteName={appPaletteName ?? "classic"} palette={activePalette} onClose={() => setQuoteCard(null)} /> : null}
        {studyVisible && currentBook ? <StudyBookmarksPanel book={currentBook} capture={studyAnchor} chapterTitle={studyAnchor?.kind === "epub-text" ? chapterOf(studyAnchor) ?? chapterTitle : chapterTitle} loading={studyLoading} feedback={studyStorageError ?? studyFeedback ?? studyRenderFeedback}
          highlights={modeHighlights} highlightMode={highlightMode} onHighlightsSaved={reloadHighlights}
          selectionCaptured={studySelectionCaptured} onCaptureConsumed={() => { setStudySelectionCaptured(false); setStudyAnchor(null); }}
          onSelectText={textReader ? () => { popupIntent.current = true; studySelectionIntent.current = false; setStudySelectionCaptured(false); setStudyVisible(false); setStudySelecting(true); setStudyFeedback(null); setStudyAnchor(null); setStudyRequest({ id: ++studySequence.current, type: "studySelection", enabled: true }); } : undefined}
          onCapture={() => {
            studySelectionIntent.current = false; setStudySelectionCaptured(false); setStudyAnchor(null); setStudyFeedback(null);
            if (isPdf && !isReflowPdf) { setStudyAnchor({ version: 1, kind: "pdf-page", sourcePage: pdfPage }); return; }
            setStudyLoading(true); setStudyRequest({ id: ++studySequence.current, type: "studyCapture" });
          }}
          onNavigate={navigateToAnchor}
          onFigureCard={isPdf && !isReflowPdf ? () => { setStudyVisible(false); setFigurePage(pdfPage); } : undefined}
          onClose={() => setStudyVisible(false)} /> : null}

        {isPdf && reflowPreparing && bookFilePath ? (
          <PdfReflowProcessor
            uri={bookFilePath}
            onProgress={handleReflowProgress}
            onComplete={handleReflowComplete}
            onError={handleReflowError}
            onCancel={handleCancelReflow}
            onPreview={handleReflowPreview}
          />
        ) : null}
        {isPdf && reflowPreparing && reflowPreview && !previewOpen ? (
          <View pointerEvents="box-none" style={[styles.previewOffer, { bottom: insets.bottom + 28 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Abre as primeiras páginas enquanto o restante é preparado"
              onPress={() => setPreviewOpen(true)}
              style={styles.previewOfferButton}
            >
              <Text style={styles.previewOfferText}>Começar a ler o início</Text>
            </Pressable>
          </View>
        ) : null}
        {isPdf && reflowPreparing && reflowPreview && previewOpen ? (
          <PdfReflowPreviewReader
            preview={reflowPreview}
            palette={activePalette}
            fontSize={activeReaderSettings.fontSize}
            lineHeight={activeReaderSettings.lineHeight}
            progressLabel={reflowProgressLabel(reflowProgress)}
            topInset={insets.top}
            bottomInset={insets.bottom}
            onResumeText={text => { previewResume.current = text; }}
            onClose={() => setPreviewOpen(false)}
          />
        ) : null}

        {readingSession.summary ? (
          <ReaderFeedbackBanner
            message={readingSession.summary}
            transient={false}
            palette={activePalette}
            top={readerFeedbackTop(insets.top, controlsVisible && !studySelecting, headerHeight)}
            actionLabel={readingSession.lastFocus ? "Ver cartão" : "Fechar"}
            actionAccessibilityLabel={readingSession.lastFocus ? "Ver cartão de foco" : "Fechar resumo do foco"}
            onDismiss={() => { if (readingSession.lastFocus) setFocusCardVisible(true); readingSession.dismissSummary(); }}
          />
        ) : selectionNotice ? (
          <ReaderFeedbackBanner
            message={selectionNotice}
            transient
            palette={activePalette}
            top={readerFeedbackTop(insets.top, controlsVisible && !studySelecting, headerHeight)}
            onDismiss={() => setSelectionNotice(null)}
          />
        ) : reflowFeedback ? (
          <ReaderFeedbackBanner
            message={reflowFeedback}
            transient={transientFeedback}
            palette={activePalette}
            top={readerFeedbackTop(insets.top, controlsVisible && !studySelecting, headerHeight)}
            onDismiss={() => setReflowFeedback(null)}
            onLayout={event => readerUiDiagnostic("LAYOUT", "feedback", readerControlProps.diagnosticContext, event.nativeEvent.layout, { pointerEvents: "box-none", zIndex: 40 })}
          />
        ) : null}

        {focusCardVisible && readingSession.lastFocus ? <FocusCardModal
          userId={libraryAccountScope.userId}
          record={readingSession.lastFocus}
          title={bookTitle}
          hideCounts={settings.hideReadingCounts}
          palette={activePalette}
          onShare={text => shareCard(text)}
          onClose={() => { setFocusCardVisible(false); readingSession.clearLastFocus(); }}
        /> : null}

        {milestonesVisible ? <ReadingMilestonesModal
          visible
          title={bookTitle}
          plan={milestonePlan}
          progress={progress}
          hideCounts={settings.hideReadingCounts}
          palette={activePalette}
          onSave={saveMilestones}
          onShare={plan => shareCard(milestoneScheduleText(plan, bookTitle))}
          onClose={() => setMilestonesVisible(false)}
        /> : null}

        {/* Aa Typography & Theme Settings Modal */}
        <ReaderSettingsPanel
          visible={readerPanel !== null}
          panelMode={readerPanel ?? "appearance"}
          onClose={() => setReaderPanel(null)}
          onReadInFocus={(minutes?: number | null) => { setReaderPanel(null); setControlsVisible(false); readingSession.startFocus(minutes ?? null); }}
          focusMinutesLeft={readingSession.focusLeft}
          onEndFocus={readingSession.endFocus}
          focusSummaryEnabled={readingSession.summaryEnabled}
          onFocusSummaryChange={readingSession.setFocusSummaryEnabled}
          onOpenDoNotDisturb={Platform.OS === "android" ? () => { void openSystemDoNotDisturb(); } : undefined}
          onOpenMilestones={() => { setReaderPanel(null); setMilestonesVisible(true); }}
          pdfMode={isPdf ? pdfReadingMode : undefined}
          pdfSettings={isPdf ? pdfReaderSettings : null}
          onPdfModeChange={isPdf ? handlePdfModeChange : undefined}
          onPdfSettingsChange={isPdf ? handlePdfSettingsChange : undefined}
          pdfSettingsSaveError={isPdf && pdfSettingsSaveFailedBookId === bookId ? PDF_SETTINGS_SAVE_ERROR : null}
          onToggleFullscreen={isPdf && pdfReadingMode === "original" ? handleToggleFullscreen : undefined}
          pageNumber={pageNumber}
          totalPages={displayedTotalPages}
          onGoToPage={isPdf && !isReflowPdf ? changePage : undefined}
          chapterItems={readerChapterItems}
          chapterIndex={epubChapterIndex}
          onSelectChapter={readerChapterItems.length > 0 ? navigateToReaderChapter : undefined}
          searchText={isEpub || isReflowPdf ? bookSearchText : undefined}
          onSearchTextChange={isEpub || isReflowPdf ? setBookSearchText : undefined}
          onSearch={isEpub || isReflowPdf ? handleBookSearch : undefined}
          search={namedSearch}
          onOpenMatch={openSearchMatch}
        />
      </View>
      <PdfModeChooser
        visible={pdfModeChooserVisible && isPdf}
        onChoose={handlePdfModeChange}
        onCancel={() => handlePdfModeChange("original")}
      />
    </View>
  );
}

async function getPdfSourceSignature(book: LibraryBook, signal: AbortSignal): Promise<string> {
  return book.fileHash ?? appDependencies.privateBookFiles.localFingerprint(book.id, signal);
}

const styles = StyleSheet.create({
  // Over the dark preparation veil: same accent pair as its panel (dark theme of the app).
  previewOffer: { position: "absolute", left: 16, right: 16, zIndex: 31, alignItems: "center" },
  previewOfferButton: { minHeight: 48, borderRadius: 8, paddingHorizontal: 22, justifyContent: "center", backgroundColor: appThemeTokens.dark.accent },
  previewOfferText: { ...typography.body, color: appThemeTokens.dark.onAccent, fontWeight: "700", textAlign: "center" },
  screen: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  reader: {
    flex: 1,
    width: "100%",
    height: "100%",
    position: "relative",
  },
  documentSurface: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "transparent",
  },
  desktopSheet: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(127, 127, 127, 0.18)",
    overflow: "hidden",
    boxShadow: "0px 6px 28px rgba(0, 0, 0, 0.16)",
  },
  backButton: {
    marginTop: 16,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
});
