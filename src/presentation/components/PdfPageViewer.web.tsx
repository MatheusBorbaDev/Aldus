import { useEffect, useRef, useState } from "react";
import { pdfFailureMessage } from "@/src/domain/reader/pdfFailure";
import { needsReload, reloadPage, workerFailure } from "@/src/core/utils/appUpdate";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, ViewStyle } from "react-native";
import { typography } from "@/src/ui/tokens";
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
import { loadPdfJs } from "./pdfjsRuntime.web";
import { PdfPasswordPrompt } from "@/src/presentation/components/PdfPasswordPrompt";
import { useOptionalAppPalette } from "@/src/presentation/contexts/AppThemeContext";
import { createPasswordGate, PdfPasswordRequest } from "@/src/presentation/services/pdfPasswords";
import { PdfPageViewerProps } from "@/src/presentation/components/PdfPageViewerProps";
import { PDF_SCROLL_SOURCE } from "@/src/domain/reader/pdfScroll";
import { PDF_WORD_SOURCE, PdfWordFound } from "@/src/domain/reader/pdfWord";
import { PDF_FIGURE_SOURCE, PdfFigureRegion, readPdfFigureImage } from "@/src/domain/reader/pdfFigure";
import { WHEEL_TURN_SOURCE } from "@/src/domain/reader/wheelTurn";

type WheelTools = { wheelDelta: (event: WheelEvent) => number; createWheelTurner: (turn: (direction: -1 | 1) => void) => (event: WheelEvent, now: number) => void };
let loadedWheelTools: WheelTools | null = null;
const wheelTools = () => loadedWheelTools ??= new Function(`${WHEEL_TURN_SOURCE}; return { wheelDelta: wheelDelta, createWheelTurner: createWheelTurner };`)() as WheelTools;
/** PC: respiro em volta da página, que também guarda o lugar das barras de rolagem. */
const DESKTOP_GAP = 18;
/** Duas páginas só quando cada uma fica com pelo menos esta fração do tamanho que teria sozinha. */
const SPREAD_MIN_SCALE = 0.85;

type Scroller = { goTo: (page: number) => void; current: () => number; locate: (x: number, y: number) => { page: number; fx: number; fy: number } | null; destroy: () => void };
let scrollerFactory: ((options: Record<string, unknown>) => Promise<Scroller>) | null = null;
// Mesma fonte literal da WebView do Android; constante do próprio app.
const loadScroller = () => scrollerFactory ??= new Function(`${PDF_SCROLL_SOURCE}; return createPdfScroller;`)() as (options: Record<string, unknown>) => Promise<Scroller>;

interface PdfWordTools {
  pdfWordAt: (page: unknown, rotation: number, fx: number, fy: number) => Promise<PdfWordFound>;
  watchPdfPress: (target: HTMLElement, onPress: (x: number, y: number) => void) => () => void;
}
let loadedWordTools: PdfWordTools | null = null;
const wordTools = () => loadedWordTools ??= new Function(`${PDF_WORD_SOURCE}; return { pdfWordAt: pdfWordAt, watchPdfPress: watchPdfPress };`)() as PdfWordTools;
type RenderPdfFigure = (page: unknown, rotation: number, half: "left" | "right" | null, region: PdfFigureRegion | null, maxSide: number, maxChars: number) => Promise<unknown>;
let loadedFigure: RenderPdfFigure | null = null;
const renderFigure = () => loadedFigure ??= new Function(`${PDF_FIGURE_SOURCE}; return renderPdfFigure;`)() as RenderPdfFigure;

type PdfPage = Awaited<ReturnType<PDFDocumentProxy["getPage"]>>;

export function PdfPageViewer({ uri, pageNumber, pageMode, fitMode, zoom, rotation, onTotalPages, flow = "paged", onScrollPage, onTap, onLongPress, wordRequest, onWord, figureRequest, onFigure, desktop = false, spread = false, onVisiblePages, onTurn, wheelTurns = true, scrollRequest, onReloadPrompt }: PdfPageViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const secondRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<View>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<Scroller | null>(null);
  const scrollCallbacks = useRef({ onScrollPage, onTap, onLongPress, onWord, onFigure, onVisiblePages, onTurn, wheelTurns });
  scrollCallbacks.current = { onScrollPage, onTap, onLongPress, onWord, onFigure, onVisiblePages, onTurn, wheelTurns };
  const enteredBackwards = useRef(false);
  const scrolling = flow === "scroll";
  const totalPagesCallback = useRef(onTotalPages);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  // Documento ainda aberto. Ao trocar de arquivo ou de modo, o anterior é fechado antes de `document` mudar (um render depois):
  // sem esta conferência, a página era pedida ao documento fechado e o erro aparecia no lugar do próximo PDF (17/12/2026).
  const openDocument = useRef<PDFDocumentProxy | null>(null);
  // Aviso de erro e carregamento seguem o tema do app (18/12/2026); a página do PDF continua branca.
  const notice = useOptionalAppPalette();
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(true);
  // PDF WEB 04 (03/12/2026): o motivo em português (senha, danificado), centralizado e sem a página branca por trás.
  const [failure, setFailure] = useState<string | null>(null);
  const failed = failure !== null;
  const setFailed = (value: unknown) => setFailure(value === false ? null : pdfFailureMessage(value === true ? null : value, "Não foi possível abrir este PDF."));
  // PDF protegido: o documento espera a senha (14/12/2026).
  const [passwordRequest, setPasswordRequest] = useState<PdfPasswordRequest | null>(null);
  // Aviso de site atualizado (auditoria 08/12/2026, M35): o botão recarrega e o leitor tira as zonas de toque de cima dele.
  const reloadPrompt = needsReload(failure);
  const reloadPromptCallback = useRef(onReloadPrompt);
  reloadPromptCallback.current = onReloadPrompt;
  useEffect(() => {
    if (!reloadPrompt && !passwordRequest) return;
    const callback = reloadPromptCallback.current;
    callback?.(true);
    return () => callback?.(false);
  }, [reloadPrompt, passwordRequest]);

  useEffect(() => {
    totalPagesCallback.current = onTotalPages;
  }, [onTotalPages]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    setPasswordRequest(null);
    setDocument(null);
    const gate = createPasswordGate(uri, request => {
      if (active) setPasswordRequest({ ...request, answer: password => { setPasswordRequest(null); request.answer(password); } });
    });

    // pdf.js sob demanda (onda D1); mesma configuração de worker e documento de antes.
    let task: PDFDocumentLoadingTask | null = null;
    // O Worker criado para este documento é encerrado ao fechar ou trocar de livro; antes ficava vivo para sempre (B9).
    let worker: Worker | null = null;
    void loadPdfJs()
      .then(({ getDocument, GlobalWorkerOptions }) => {
        if (!active) return null;
        // Worker que não carrega (aba aberta antes de uma publicação): antes o pdf.js esperava por ele para sempre (M35).
        let workerFailed: Promise<never> | null = null;
        try {
          worker = new Worker(new URL("./pdfjs.worker.ts", import.meta.url));
          GlobalWorkerOptions.workerPort = worker;
          workerFailed = workerFailure(worker, "Não foi possível abrir este PDF.");
        } catch {
          // Fall back to PDF.js worker configuration; never to the port of a worker already terminated (B9).
          GlobalWorkerOptions.workerPort = null;
        }
        task = getDocument({
          url: uri,
          cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/",
          cMapPacked: true,
        });
        // 2 = senha recusada (PasswordResponses.INCORRECT_PASSWORD).
        task.onPassword = (answer: (password: string) => void, reason: number) => gate(answer, reason === 2);
        return workerFailed ? Promise.race([task.promise, workerFailed]) : task.promise;
      })
      .then((pdf) => {
        if (!active || !pdf) return;
        openDocument.current = pdf;
        setDocument(pdf);
        totalPagesCallback.current(pdf.numPages * (pageMode === "double" ? 2 : 1));
      })
      .catch((reason: unknown) => {
        if (active) {
          setFailed(reason ?? true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      openDocument.current = null;
      const done = task ? task.destroy() : Promise.resolve();
      const created = worker;
      if (created) void Promise.resolve(done).catch(() => undefined).then(() => created.terminate());
    };
  }, [uri, pageMode]);

  // Rolagem contínua: páginas empilhadas na largura, desenhadas perto da área visível (controlador literal compartilhado).
  useEffect(() => {
    const container = scrollRef.current;
    if (!scrolling || !document || document !== openDocument.current || !container) return;
    let active = true;
    setLoading(true);
    void loadScroller()({ container, pdf: document, page: pageNumber, zoom, rotation,
      onPage: (page: number, offset: number) => scrollCallbacks.current.onScrollPage?.(page, offset),
      onTap: () => scrollCallbacks.current.onTap?.(),
      onLongPress: (x: number, y: number) => scrollCallbacks.current.onLongPress?.(x, y),
      onError: () => { if (active) setFailed(true); } })
      .then(created => { if (!active) { created.destroy(); return; } scroller.current = created; setLoading(false); })
      .catch(() => { if (active) { setFailed(true); setLoading(false); } });
    return () => { active = false; scroller.current?.destroy(); scroller.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pageNumber só posiciona; mudanças vão pelo goTo abaixo.
  }, [scrolling, document, zoom, rotation]);

  useEffect(() => {
    if (scrolling && scroller.current && scroller.current.current() !== pageNumber) scroller.current.goTo(pageNumber);
  }, [scrolling, pageNumber]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (scrolling || !document || document !== openDocument.current || !canvas || !viewport.width || !viewport.height) return;

    let active = true;
    const renderTasks: ReturnType<PdfPage["render"]>[] = [];
    setLoading(true);
    // Cada página tenta de novo: a falha ao desenhar uma não deixa o aviso de erro no livro todo (auditoria 08/12/2026, B5).
    setFailed(false);

    const isDouble = pageMode === "double";
    const room = desktop ? DESKTOP_GAP : 0;
    const width = Math.max(1, viewport.width - room), height = Math.max(1, viewport.height - room);
    const left = pageNumber % 2 === 1 ? pageNumber : pageNumber - 1;
    const wantsSpread = desktop && spread && !isDouble && left < document.numPages;

    const draw = (page: PdfPage, target: HTMLCanvasElement, fitScale: number) => {
      const isRightHalf = isDouble && pageNumber % 2 === 0;
      const deviceScale = Math.min(window.devicePixelRatio || 1, 2.5);
      const pageViewport = page.getViewport({
        scale: fitScale * zoom * deviceScale,
        rotation: (page.rotate + rotation) % 360,
      });

      // High-resolution backing store
      target.width = Math.ceil(pageViewport.width / (isDouble ? 2 : 1));
      target.height = Math.ceil(pageViewport.height);

      // Force full viewport fit with dynamic flex and object-fit: contain
      target.style.width = `${target.width / deviceScale}px`;
      target.style.height = `${target.height / deviceScale}px`;
      target.style.maxWidth = "none";
      target.style.maxHeight = "none";
      target.style.objectFit = "contain";
      target.style.flex = "none";
      target.style.display = "block";

      const context = target.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas indisponível.");

      const renderTask = page.render({
        canvas: target,
        canvasContext: context,
        viewport: pageViewport,
        transform: isRightHalf ? [1, 0, 0, 1, -target.width, 0] : undefined,
      });
      renderTasks.push(renderTask);
      return renderTask.promise;
    };

    void Promise.all(wantsSpread ? [document.getPage(left), document.getPage(left + 1)] : [document.getPage(isDouble ? Math.ceil(pageNumber / 2) : pageNumber)])
      .then(async (pages) => {
        if (!active) return;
        const size = (page: PdfPage) => page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        let page = pages[0];
        if (pages.length === 2) {
          // As duas com a mesma altura na tela; se ficariam pequenas demais (páginas deitadas), mostra uma só.
          const [first, second] = pages.map(size), aspect = first.width / first.height + second.width / second.height;
          const pairHeight = Math.min(height, width / aspect);
          const aloneHeight = Math.min(height, (width * first.height) / first.width);
          if (pairHeight >= aloneHeight * SPREAD_MIN_SCALE && secondRef.current) {
            scrollCallbacks.current.onVisiblePages?.(2);
            await Promise.all([draw(pages[0], canvas, pairHeight / first.height), draw(pages[1], secondRef.current, pairHeight / second.height)]);
            return;
          }
          page = pageNumber === left ? pages[0] : pages[1];
        }
        scrollCallbacks.current.onVisiblePages?.(1);
        if (secondRef.current) secondRef.current.style.display = "none";
        const baseViewport = size(page);
        const contentWidth = isDouble ? baseViewport.width / 2 : baseViewport.width;
        const widthScale = width / contentWidth;
        const heightScale = height / baseViewport.height;
        await draw(page, canvas, fitMode === "width" ? widthScale : Math.min(widthScale, heightScale));
      })
      .then(() => {
        if (!active) return;
        setLoading(false);
        const stage = stageRef.current as unknown as HTMLElement | null;
        // PC: a página nova começa no topo; voltando pela borda, no fim.
        if (desktop && stage) { stage.scrollTop = enteredBackwards.current ? stage.scrollHeight : 0; stage.scrollLeft = 0; }
        enteredBackwards.current = false;
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      renderTasks.forEach(task => task.cancel());
    };
  }, [scrolling, document, pageNumber, pageMode, fitMode, zoom, rotation, viewport, desktop, spread]);

  // PC: move a página ampliada; na borda (ou sem sobra), vira. Na rolagem contínua, só rola.
  const moveBy = useRef<(amount: number, unit: "px" | "screen") => void>(() => undefined);
  moveBy.current = (amount, unit) => {
    const target = scrolling ? scrollRef.current : stageRef.current as unknown as HTMLElement | null;
    if (!target) return;
    const before = target.scrollTop;
    target.scrollTop = before + (unit === "screen" ? amount * target.clientHeight : amount);
    if (scrolling || Math.abs(target.scrollTop - before) >= 1) return;
    enteredBackwards.current = amount < 0;
    scrollCallbacks.current.onTurn?.(amount < 0 ? -1 : 1);
  };
  useEffect(() => { if (desktop && scrollRequest) moveBy.current(scrollRequest.by, scrollRequest.unit); }, [desktop, scrollRequest]);

  // PC: as zonas de clique ficam por cima da página, então a roda chega à área do documento e é repassada daqui.
  useEffect(() => {
    const area = (stageRef.current as unknown as HTMLElement | null)?.closest<HTMLElement>("[data-testid='reader-document']");
    if (!desktop || scrolling || !area) return;
    const tools = wheelTools();
    const turn = tools.createWheelTurner(direction => { enteredBackwards.current = direction < 0; scrollCallbacks.current.onTurn?.(direction); });
    let scrolledAt = 0;
    const onWheel = (event: WheelEvent) => {
      const stage = stageRef.current as unknown as HTMLElement | null;
      if (event.ctrlKey || !stage || !scrollCallbacks.current.wheelTurns) return;
      event.preventDefault();
      const now = performance.now(), top = stage.scrollTop, leftBefore = stage.scrollLeft;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) stage.scrollLeft += tools.wheelDelta(event);
      else stage.scrollTop += tools.wheelDelta(event);
      if (Math.abs(stage.scrollTop - top) >= 1 || Math.abs(stage.scrollLeft - leftBefore) >= 1) { scrolledAt = now; return; }
      // O mesmo gesto que rolou a página ampliada até a borda não vira: é preciso parar e girar de novo.
      if (now - scrolledAt < 300) { scrolledAt = now; return; }
      turn(event, now);
    };
    area.addEventListener("wheel", onWheel, { passive: false });
    return () => area.removeEventListener("wheel", onWheel);
  }, [desktop, scrolling]);

  // Virar páginas: toque longo nas faixas fora das zonas de toque (primeiras e últimas linhas).
  useEffect(() => {
    const stage = stageRef.current as unknown as HTMLElement | null;
    if (scrolling || !stage) return;
    return wordTools().watchPdfPress(stage, (x, y) => scrollCallbacks.current.onLongPress?.(x, y));
  }, [scrolling]);

  // Palavra no ponto pressionado: só lê o texto da página já aberta; não redesenha nem muda a posição.
  useEffect(() => {
    if (!wordRequest) return;
    const { id, x, y } = wordRequest;
    let active = true;
    const answer = (found: PdfWordFound | null) => { if (active) scrollCallbacks.current.onWord?.(id, found); };
    const canvas = canvasRef.current;
    let spot: { page: number; fx: number; fy: number } | null = null;
    if (scrolling) spot = scroller.current?.locate(x, y) ?? null;
    else if (canvas && stageRef.current) {
      const box = (stageRef.current as unknown as HTMLElement).getBoundingClientRect(), double = pageMode === "double", second = secondRef.current;
      const pair = !!second && second.style.display === "block", left = pageNumber % 2 === 1 ? pageNumber : pageNumber - 1;
      for (const [target, shown] of [[canvas, pair ? left : pageNumber], ...(pair ? [[second, left + 1]] : [])] as [HTMLCanvasElement, number][]) {
        const page = target.getBoundingClientRect();
        const fx = (x + box.left - page.left) / page.width, fy = (y + box.top - page.top) / page.height;
        if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) { spot = { page: double ? Math.ceil(shown / 2) : shown, fx: double ? (fx + (shown % 2 === 0 ? 1 : 0)) / 2 : fx, fy }; break; }
      }
    }
    if (!document || document !== openDocument.current) answer(null);
    else if (!spot) answer({ word: null, context: "", empty: false });
    else { const at = spot; document.getPage(at.page).then(page => wordTools().pdfWordAt(page, rotation, at.fx, at.fy)).then(answer, () => answer(null)); }
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cada pedido vale para a página e o enquadramento do momento do toque.
  }, [wordRequest]);

  // Figura da página para o cartão (15/12/2026): desenha num canvas à parte; a página na tela, a posição e o zoom não mudam.
  useEffect(() => {
    if (!figureRequest) return;
    const { id, page, region, maxSide, maxChars } = figureRequest;
    let active = true;
    const answer = (image: unknown) => { if (active) scrollCallbacks.current.onFigure?.(id, readPdfFigureImage(image, maxChars)); };
    const double = pageMode === "double";
    if (!document || document !== openDocument.current || !Number.isInteger(page) || page < 1) answer(null);
    else document.getPage(double ? Math.ceil(page / 2) : page)
      .then(target => renderFigure()(target, rotation, double ? (page % 2 === 0 ? "right" : "left") : null, region, maxSide, maxChars))
      .then(answer, () => answer(null));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cada pedido vale para a página e a rotação do momento do pedido.
  }, [figureRequest]);

  return (
    <View
      ref={stageRef}
      style={[styles.stage, desktop && !scrolling ? desktopStage : null]}
      onLayout={({ nativeEvent }) =>
        setViewport({
          width: nativeEvent.layout.width,
          height: nativeEvent.layout.height,
        })
      }
    >
      {scrolling ? <div ref={scrollRef} data-pdf-flow="scroll" style={scrollStyle} /> : desktop ? <div data-pdf-pages="" style={desktopPages}><canvas ref={canvasRef} style={canvasStyle} /><canvas ref={secondRef} style={{ ...canvasStyle, display: "none" }} /></div>
        : <canvas ref={canvasRef} style={canvasStyle} />}
      {passwordRequest && !failed ? <PdfPasswordPrompt request={passwordRequest} onOutside={() => scrollCallbacks.current.onTap?.()} /> : null}
      {loading && !failed && !passwordRequest ? (
        <View style={styles.status}>
          <ActivityIndicator size="large" color={notice?.accent ?? "#315D56"} />
          <Text style={styles.message}>Carregando página...</Text>
        </View>
      ) : null}
      {failed ? (
        <View style={[styles.status, styles.failure, notice && { backgroundColor: notice.background }]} accessibilityRole="alert">
          {reloadPrompt ? <Pressable accessible={false} style={styles.failureTap} onPress={() => scrollCallbacks.current.onTap?.()} /> : null}
          <Text style={[styles.message, styles.failureText, notice && { color: notice.text }]}>{failure}</Text>
          {reloadPrompt ? (
            <Pressable accessibilityRole="button" onPress={reloadPage} style={[styles.reload, notice && { borderColor: notice.text }]}>
              <Text style={[styles.reloadText, notice && { color: notice.text }]}>Recarregar</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    overflow: "scroll",
    position: "relative",
  },
  status: {
    position: "absolute",
    alignItems: "center",
    gap: 12,
  },
  message: {
    ...typography.bodySmall,
    color: "#555",
    fontWeight: "500",
  },
  failure: { top: 0, left: 0, right: 0, bottom: 0, justifyContent: "center", padding: 24, backgroundColor: "#F4F1EA" },
  failureText: { ...typography.body, textAlign: "center", maxWidth: 420, color: "#3A3A3A" },
  // Sem as zonas de toque por cima, tocar fora do botão mostra os controles do leitor, como antes.
  failureTap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  reload: { minHeight: 44, minWidth: 148, paddingHorizontal: 20, borderRadius: 8, borderWidth: 1, borderColor: "#3A3A3A", alignItems: "center", justifyContent: "center" },
  reloadText: { ...typography.body, color: "#3A3A3A", fontWeight: "700" },
});

// PC: barras só quando há o que rolar; `margin: auto` centraliza sem cortar o começo da página ampliada.
const desktopStage = { overflow: "auto", alignItems: "flex-start", justifyContent: "flex-start" } as unknown as ViewStyle;
const desktopPages: React.CSSProperties = { display: "flex", flex: "none", margin: "auto", gap: 2 };

const canvasStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  height: "100%",
  maxWidth: "none",
  maxHeight: "none",
  objectFit: "contain",
  flex: 1,
  backgroundColor: "#ffffff",
  boxShadow: "0px 4px 16px rgba(0, 0, 0, 0.18)",
  borderRadius: "2px",
};
const scrollStyle: React.CSSProperties = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflowY: "auto", overflowX: "hidden" };
