import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { PdfPageViewerProps } from "@/src/presentation/components/PdfPageViewerProps";
import { allowReaderNavigation, READER_BASE_URL } from "@/src/domain/reader/readerNavigationPolicy";
import { PDF_SCROLL_SOURCE } from "@/src/domain/reader/pdfScroll";
import { PDF_WORD_SOURCE } from "@/src/domain/reader/pdfWord";
import { PDF_FIGURE_SOURCE, readPdfFigureImage } from "@/src/domain/reader/pdfFigure";
import { PdfPasswordPrompt } from "@/src/presentation/components/PdfPasswordPrompt";
import { useOptionalAppPalette } from "@/src/presentation/contexts/AppThemeContext";
import { createPasswordGate, PdfPasswordRequest } from "@/src/presentation/services/pdfPasswords";
import { pdfFailureMessage } from "@/src/domain/reader/pdfFailure";
import { PDFJS_SCRIPTS, PDFJS_START_WORKER } from "./pdfjsAndroid";
import { createPdfTransfer, openPdfSource, PdfChunkSource, PDF_RECEIVER_SOURCE } from "./pdfWebViewTransfer";

export function PdfPageViewer({ uri, pageNumber, pageMode, fitMode, zoom, rotation, onTotalPages, flow = "paged", onScrollPage, onTap, onLongPress, wordRequest, onWord, figureRequest, onFigure, onReloadPrompt }: PdfPageViewerProps) {
  const scrollCallbacks = useRef({ onScrollPage, onTap, onLongPress, onWord, onFigure });
  scrollCallbacks.current = { onScrollPage, onTap, onLongPress, onWord, onFigure };
  const webView = useRef<WebView>(null);
  // Pedido de figura em andamento: a resposta vale só para ele e no tamanho que ele pediu.
  const figureLimit = useRef<{ id: number; maxChars: number } | null>(null);
  // Aviso de erro e carregamento seguem o tema do app (18/12/2026); a página do PDF continua branca.
  const notice = useOptionalAppPalette();
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const failed = failure !== null;
  // PDF protegido: o documento espera a senha na WebView (14/12/2026).
  const [passwordRequest, setPasswordRequest] = useState<PdfPasswordRequest | null>(null);
  const passwordGate = useMemo(() => createPasswordGate(uri, request => setPasswordRequest({ ...request, answer: password => { setPasswordRequest(null); request.answer(password); } })), [uri]);
  const [pdf, setPdf] = useState<PdfChunkSource | null>(null);
  // Páginas do arquivo, contadas pelo pdf.js da WebView; 0 enquanto o documento não abriu.
  const [pageCount, setPageCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const totalPagesCallback = useRef(onTotalPages);
  // "Tentar de novo" reabre o mesmo arquivo: avisar de novo levaria a leitura para a página em que o livro foi aberto.
  const reportedTotal = useRef("");
  const transfer = useMemo(() => createPdfTransfer(script => webView.current?.injectJavaScript(script)), []);

  useEffect(() => {
    totalPagesCallback.current = onTotalPages;
  }, [onTotalPages]);

  // O aviso tem botão: o leitor tira as zonas de toque de cima dele, como no site (M35).
  const failurePrompt = useRef(onReloadPrompt);
  failurePrompt.current = onReloadPrompt;
  useEffect(() => {
    if (!failed && !passwordRequest) return;
    const callback = failurePrompt.current;
    callback?.(true);
    return () => callback?.(false);
  }, [failed, passwordRequest]);

  const fail = useCallback((reason: unknown) => {
    setPasswordRequest(null);
    setFailure(pdfFailureMessage(reason, "Não foi possível abrir este PDF."));
    setLoading(false);
  }, []);

  // Só localiza o arquivo; o conteúdo vai em pedaços para a WebView, sem passar inteiro pelo JS do app (M13).
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailure(null);
    setPasswordRequest(null);
    setPdf(null);
    setPageCount(0);
    openPdfSource(uri, controller.signal)
      .then(source => { if (!controller.signal.aborted) setPdf(source); })
      .catch(reason => { if (!controller.signal.aborted) fail(reason); });
    return () => { controller.abort(); transfer.cancel(); };
  }, [uri, attempt, transfer, fail]);

  // Trocar entre uma página e duas metades não recarrega o arquivo: só muda a conta.
  useEffect(() => {
    const total = pageCount * (pageMode === "double" ? 2 : 1), key = `${uri}|${total}`;
    if (!pageCount || reportedTotal.current === key) return;
    reportedTotal.current = key;
    totalPagesCallback.current(total);
  }, [uri, pageCount, pageMode]);

  // Navigate page without reloading WebView
  useEffect(() => {
    if (pageCount) {
      webView.current?.injectJavaScript(`window.renderPage && window.renderPage(${pageNumber}, ${JSON.stringify(pageMode)}, ${JSON.stringify(fitMode)}, ${zoom}, ${rotation}); true;`);
    }
  }, [pageNumber, pageMode, fitMode, zoom, rotation, pageCount]);

  // Rolagem contínua: troca o modo sem recarregar o PDF. Depois de abrir, é este pedido que mostra a primeira página.
  useEffect(() => {
    if (pageCount) webView.current?.injectJavaScript(`window.applyFlow && window.applyFlow(${JSON.stringify(flow)}); true;`);
  }, [flow, pageCount]);

  // Palavra no ponto pressionado: só lê o texto da página já aberta.
  useEffect(() => {
    if (wordRequest) webView.current?.injectJavaScript(`window.findWord && window.findWord(${wordRequest.id}, ${wordRequest.x}, ${wordRequest.y}); true;`);
  }, [wordRequest]);

  // Figura da página para o cartão (15/12/2026): a WebView desenha num canvas à parte e devolve o JPEG; a página na tela não muda.
  useEffect(() => {
    if (!figureRequest) return;
    const { id, page, region, maxSide, maxChars } = figureRequest;
    figureLimit.current = { id, maxChars };
    // Só números entram no script da WebView.
    const number = (value: number) => String(Number(value));
    const args = [number(id), number(page), JSON.stringify(region ? { x: Number(region.x), y: Number(region.y), width: Number(region.width), height: Number(region.height) } : null), number(maxSide), number(maxChars)].join(", ");
    if (webView.current) webView.current.injectJavaScript(`window.renderFigure ? window.renderFigure(${args}) : window.ReactNativeWebView.postMessage(JSON.stringify({ type: "figure", id: ${number(id)}, image: null })); true;`);
    else scrollCallbacks.current.onFigure?.(id, null);
  }, [figureRequest]);

  const source = useMemo(
    () => ({ html: getPdfViewerHtml(), baseUrl: READER_BASE_URL }),
    []
  );

  const handleWebViewLoaded = useCallback(() => {
    if (!pdf) return;
    transfer.send(pdf)
      .then(sent => { if (sent) webView.current?.injectJavaScript("window.openPdf(); true;"); })
      .catch(fail);
  }, [pdf, transfer, fail]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        totalPages?: number;
        pageNumber?: number;
        offset?: number;
        message?: string;
        errorName?: string;
        transfer?: number;
        received?: number;
        failed?: boolean;
        incorrect?: boolean;
        id?: number;
        x?: number;
        y?: number;
        found?: { word?: unknown; context?: unknown; empty?: unknown } | null;
        image?: unknown;
      };

      if (transfer.receive(data)) return;
      if (data.type === "totalPages" && typeof data.totalPages === "number") {
        setPageCount(data.totalPages);
      } else if (data.type === "scrollPage" && typeof data.pageNumber === "number") {
        scrollCallbacks.current.onScrollPage?.(data.pageNumber, typeof data.offset === "number" ? data.offset : 0);
      } else if (data.type === "tap") {
        scrollCallbacks.current.onTap?.();
      } else if (data.type === "longPress" && typeof data.x === "number" && typeof data.y === "number") {
        scrollCallbacks.current.onLongPress?.(data.x, data.y);
      } else if (data.type === "word" && typeof data.id === "number") {
        const found = data.found;
        scrollCallbacks.current.onWord?.(data.id, found ? {
          word: typeof found.word === "string" ? found.word : null,
          context: typeof found.context === "string" ? found.context : "",
          empty: found.empty === true,
        } : null);
      } else if (data.type === "figure" && typeof data.id === "number") {
        const limit = figureLimit.current?.id === data.id ? figureLimit.current.maxChars : 0;
        scrollCallbacks.current.onFigure?.(data.id, limit ? readPdfFigureImage(data.image, limit) : null);
      } else if (data.type === "password") {
        passwordGate(password => webView.current?.injectJavaScript(`window.answerPassword(${JSON.stringify(password)}); true;`), data.incorrect === true);
      } else if (data.type === "rendered") {
        setLoading(false);
      } else if (data.type === "error") {
        fail({ name: data.errorName, message: data.message });
      }
    } catch {
      /* Ignore parse error */
    }
  };

  return (
    <View style={styles.stage}>
      {pdf && !failed ? (
        <WebView
          key={attempt}
          ref={webView}
          source={source}
          style={styles.webview}
          originWhitelist={["*"]}
          // O PDF chega em pedaços por mensagem e a origem do documento é https: a WebView não precisa de acesso a arquivos.
          onShouldStartLoadWithRequest={request => allowReaderNavigation(request.url)}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          onLoadEnd={handleWebViewLoaded}
          onMessage={handleMessage}
          // Sem isto, o Android fecha o app inteiro quando falta memória para a WebView.
          onRenderProcessGone={() => { transfer.cancel(); fail("O Android interrompeu a leitura deste PDF. Tente de novo."); }}
        />
      ) : null}

      {passwordRequest && !failed ? <PdfPasswordPrompt request={passwordRequest} onOutside={() => scrollCallbacks.current.onTap?.()} /> : null}
      {loading && !failed && !passwordRequest ? (
        <View style={styles.status}>
          <ActivityIndicator size="large" color={notice?.accent ?? "#315D56"} />
          <Text style={styles.message}>Carregando PDF...</Text>
        </View>
      ) : null}

      {failed ? (
        <View style={[styles.status, styles.failure, notice && { backgroundColor: notice.background }]} accessibilityRole="alert">
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => scrollCallbacks.current.onTap?.()} />
          <Text style={[styles.message, styles.failureText, notice && { color: notice.text }]}>{failure}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={[styles.retry, notice && { borderColor: notice.text }]}>
            <Text style={[styles.retryText, notice && { color: notice.text }]}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function getPdfViewerHtml(): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: auto;
      background-color: transparent;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
    }
    #container {
      width: 100%;
      height: 100%;
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      position: relative;
    }
    canvas {
      width: 100%;
      height: 100%;
      flex: none;
      object-fit: contain;
      background-color: #ffffff;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
      display: block;
      border-radius: 2px;
    }
  </style>
  ${PDFJS_SCRIPTS}
</head>
<body>
  <div id="container">
    <canvas id="pdf-canvas"></canvas>
  </div>
  <script>
    var pdfDoc = null;
    var currentRenderTask = null;
    var currentPageNum = 1;
    var currentPageMode = "single";
    var currentFitMode = "page";
    var currentZoom = 1;
    var currentRotation = 0;
    var currentFlow = "paged", scroller = null, scrollerBuilding = false;
    // O app responde à contagem de páginas com a posição salva e só então a página aparece, sem piscar a primeira.
    var shown = false;

    function post(msg) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    }

    function fail(error) { post({ type: "error", errorName: pdfEngineError(error), message: String(error && error.message || error) }); }
${PDF_RECEIVER_SOURCE}
    function renderPage(logicalPageNum, pageMode, fitMode, zoom, rotation) {
      pageMode = pageMode || currentPageMode;
      fitMode = fitMode || currentFitMode;
      zoom = zoom || currentZoom;
      rotation = rotation == null ? currentRotation : rotation;
      var isDouble = pageMode === "double";
      var pageNum = isDouble ? Math.ceil(logicalPageNum / 2) : logicalPageNum;
      var isRightHalf = isDouble && logicalPageNum % 2 === 0;
      if (scroller) {
        currentPageNum = logicalPageNum; currentPageMode = pageMode; currentFitMode = fitMode;
        if (zoom === currentZoom && rotation === currentRotation) { if (scroller.current() !== logicalPageNum) scroller.goTo(logicalPageNum); return; }
        // Zoom ou rotação na rolagem: refaz as páginas, como no site.
        currentZoom = zoom; currentRotation = rotation; scroller.destroy(); scroller = null; applyFlow("scroll"); return;
      }
      if (!pdfDoc || !shown || scrollerBuilding) {
        currentPageNum = logicalPageNum;
        currentPageMode = pageMode;
        currentFitMode = fitMode;
        currentZoom = zoom;
        currentRotation = rotation;
        return;
      }
      currentPageNum = logicalPageNum;
      currentPageMode = pageMode;
      currentFitMode = fitMode;
      currentZoom = zoom;
      currentRotation = rotation;
      pdfDoc.getPage(pageNum).then(function(page) {
        if (currentRenderTask) {
          currentRenderTask.cancel();
        }
        var container = document.getElementById("container");
        var canvas = document.getElementById("pdf-canvas");
        var ctx = canvas.getContext("2d");
        var pageRotation = (page.rotate + rotation) % 360;
        var unscaledViewport = page.getViewport({ scale: 1, rotation: pageRotation });
        var containerW = window.innerWidth || container.clientWidth || 360;
        var containerH = window.innerHeight || container.clientHeight || 640;
        var widthScale = containerW / (unscaledViewport.width / (isDouble ? 2 : 1));
        var heightScale = containerH / unscaledViewport.height;
        var fitScale = fitMode === "width" ? widthScale : Math.min(widthScale, heightScale);
        var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        var viewport = page.getViewport({ scale: fitScale * zoom * dpr, rotation: pageRotation });

        canvas.width = Math.ceil(viewport.width / (isDouble ? 2 : 1));
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = (canvas.width / dpr) + "px";
        canvas.style.height = (canvas.height / dpr) + "px";
        canvas.style.objectFit = "contain";
        canvas.style.flex = "none";

        currentRenderTask = page.render({
          canvasContext: ctx,
          viewport: viewport,
          transform: isRightHalf ? [1, 0, 0, 1, -canvas.width, 0] : undefined
        });
        currentRenderTask.promise.then(function() {
          currentRenderTask = null;
          post({ type: "rendered", pageNumber: logicalPageNum });
        }).catch(function(err) {
          if (err && err.name !== "RenderingCancelledException") {
            fail(err);
          }
        });
      }).catch(fail);
    }

    window.renderPage = renderPage;

${PDF_SCROLL_SOURCE}
${PDF_WORD_SOURCE}
${PDF_FIGURE_SOURCE}
    window.renderFigure = function (id, page, region, maxSide, maxChars) {
      function answer(image) { post({ type: "figure", id: id, image: image }); }
      if (!pdfDoc || !(page >= 1)) { answer(null); return; }
      var isDouble = currentPageMode === "double";
      pdfDoc.getPage(isDouble ? Math.ceil(page / 2) : page)
        .then(function (target) { return renderPdfFigure(target, currentRotation, isDouble ? (page % 2 === 0 ? "right" : "left") : null, region, maxSide, maxChars); })
        .then(answer, function () { answer(null); });
    };
    watchPdfPress(document.getElementById("container"), function (x, y) { if (!scroller) post({ type: "longPress", x: x, y: y }); });
    window.findWord = function (id, x, y) {
      function answer(found) { post({ type: "word", id: id, found: found }); }
      if (!pdfDoc) { answer(null); return; }
      var spot = null;
      if (scroller) spot = scroller.locate(x, y);
      else {
        var r = document.getElementById("pdf-canvas").getBoundingClientRect(), fx = (x - r.left) / r.width, fy = (y - r.top) / r.height, isDouble = currentPageMode === "double";
        if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) spot = { page: isDouble ? Math.ceil(currentPageNum / 2) : currentPageNum, fx: isDouble ? (fx + (currentPageNum % 2 === 0 ? 1 : 0)) / 2 : fx, fy: fy };
      }
      if (!spot) { answer({ word: null, context: "", empty: false }); return; }
      pdfDoc.getPage(spot.page).then(function (page) { return pdfWordAt(page, currentRotation, spot.fx, spot.fy); }).then(answer, function () { answer(null); });
    };
    function applyFlow(flow) {
      currentFlow = flow === "scroll" ? "scroll" : "paged";
      if (!pdfDoc) return;
      shown = true;
      var canvas = document.getElementById("pdf-canvas"), container = document.getElementById("container");
      if (currentFlow === "paged") {
        if (scroller) { scroller.destroy(); scroller = null; }
        document.body.style.touchAction = ""; canvas.style.display = "block"; container.style.alignItems = "center";
        renderPage(currentPageNum, currentPageMode, currentFitMode, currentZoom, currentRotation); return;
      }
      if (scroller || scrollerBuilding) return;
      scrollerBuilding = true; canvas.style.display = "none"; container.style.alignItems = "flex-start"; document.body.style.touchAction = "pan-y";
      createPdfScroller({ container: container, pdf: pdfDoc, page: currentPageNum, zoom: currentZoom, rotation: currentRotation,
        onPage: function (page, offset) { currentPageNum = page; post({ type: "scrollPage", pageNumber: page, offset: offset }); },
        onTap: function () { post({ type: "tap" }); },
        onLongPress: function (x, y) { post({ type: "longPress", x: x, y: y }); },
        onError: function (message) { post({ type: "error", message: message }); }
      }).then(function (created) { scrollerBuilding = false; if (currentFlow !== "scroll") { created.destroy(); return; } scroller = created; post({ type: "rendered", pageNumber: currentPageNum }); })
        .catch(function (error) { scrollerBuilding = false; fail(error); });
    }
    window.applyFlow = applyFlow;

    window.openPdf = function () {
      try {
        if (!window.pdfjsLib) throw new Error("PDF.js não foi carregado.");
        ${PDFJS_START_WORKER}
        var task = pdfjsLib.getDocument({
          data: takePdf(),
          // pdf.js 3.x: sem isto um PDF hostil executa código pela fonte (CVE-2024-4367).
          isEvalSupported: false,
          cMapUrl: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/",
          cMapPacked: true
        });
        // 2 = senha recusada; o documento espera a resposta do app.
        task.onPassword = function (answer, reason) { window.answerPassword = answer; post({ type: "password", incorrect: reason === 2 }); };
        task.promise.then(function (pdf) {
          pdfDoc = pdf;
          post({ type: "totalPages", totalPages: pdf.numPages });
        }).catch(fail);
      } catch (error) { fail(error); }
    };

    window.addEventListener("resize", function() {
      if (pdfDoc && shown && !scroller) renderPage(currentPageNum, currentPageMode, currentFitMode, currentZoom, currentRotation);
    });
  </script>
</body>
</html>`;
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: "100%",
    height: "100%",
    overflow: "hidden",
    position: "relative",
  },
  webview: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "transparent",
  },
  status: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.85)",
    gap: 12,
  },
  message: {
    ...typography.bodySmall,
    color: "#444",
    fontWeight: "500",
  },
  failure: { padding: 24, backgroundColor: "#F4F1EA" },
  failureText: { ...typography.body, textAlign: "center", maxWidth: 420, color: "#3A3A3A" },
  retry: { minHeight: 44, minWidth: 148, paddingHorizontal: 20, borderRadius: 8, borderWidth: 1, borderColor: "#3A3A3A", alignItems: "center", justifyContent: "center" },
  retryText: { ...typography.body, color: "#3A3A3A", fontWeight: "700" },
});
