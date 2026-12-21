import { useEffect, useRef, useState } from "react";
import { pdfFailureMessage } from "@/src/domain/reader/pdfFailure";
import { workerFailure } from "@/src/core/utils/appUpdate";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { loadedPdfJs, loadPdfJs, PdfJsModule } from "./pdfjsRuntime.web";
import { PdfReflowPageData } from "@/src/domain/types/pdfReader";
import { buildPdfReflowDocumentAsync } from "@/src/data/local/PdfReflowDocumentBuilder";
import { buildPdfReflowPreviewAsync, REFLOW_PREVIEW_PAGES } from "@/src/data/local/pdfReflowPreview";
import { assessTextExtractionQuality, isClearlyCorruptedTextExtraction, CORRUPT_PDF_TEXT, isValidatedReflowDocumentAsync } from "@/src/data/local/pdfReflowQuality";
import { createPdfOcrPlanAsync, createReflowDerivation } from "@/src/data/local/pdfOcrPolicy";
import { PdfReflowProgress, PdfReflowProcessorProps, reflowProgressLabel } from "@/src/presentation/components/PdfReflowProcessorProps";
import { createReflowOperation } from "./reflowOperation";
import { PdfPasswordPrompt } from "@/src/presentation/components/PdfPasswordPrompt";
import { createPasswordGate, PdfPasswordRequest } from "@/src/presentation/services/pdfPasswords";
import { createPictureStore, extractPagePictures, finishPictures, FontStyle, keepFirstRepeated, pagesForWebOcrPlan, placeText, readFontStyles, readingRotation } from "./pdfReflowImages";
import { appThemeTokens } from "@/src/theme/tokens";

interface PdfTextItem {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

export function PdfReflowProcessor({ uri, onProgress, onComplete, onError, onCancel, onPreview }: PdfReflowProcessorProps) {
  const [progress, setProgress] = useState<PdfReflowProgress>({ currentPage: 0, totalPages: 0 });
  const [ocrRequiredPages, setOcrRequiredPages] = useState(0);
  const [passwordRequest, setPasswordRequest] = useState<PdfPasswordRequest | null>(null);
  const cancel = useRef<() => void>(() => {});
  const callbacks = useRef({ onComplete, onError, onProgress, onCancel, onPreview });
  callbacks.current = { onComplete, onError, onProgress, onCancel, onPreview };

  useEffect(() => {
    const operation = createReflowOperation();
    setPasswordRequest(null);
    // Já digitada no PDF Original nesta sessão? O portão responde sozinho.
    const gate = createPasswordGate(uri, request => {
      if (operation.active) setPasswordRequest({ ...request, answer: password => { setPasswordRequest(null); request.answer(password); } });
    });
    // pdf.js sob demanda (onda D1); worker, documento e liberação iguais aos de antes, só depois da carga do módulo.
    let worker: Worker | undefined;
    let task: PDFDocumentLoadingTask | null = null;
    let pdfjs: PdfJsModule | null = null;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (task) void task.destroy().catch(() => undefined);
      if (pdfjs && pdfjs.GlobalWorkerOptions.workerPort === worker) pdfjs.GlobalWorkerOptions.workerPort = null;
      worker?.terminate();
    };
    const fail = (message: string) => { if (operation.finish()) { release(); callbacks.current.onError(message); } };
    const update = (next: PdfReflowProgress) => { if (operation.active) { setProgress(next); callbacks.current.onProgress(next); } };
    cancel.current = () => { if (operation.finish()) { release(); callbacks.current.onCancel(); } };
    const opened: Promise<PDFDocumentProxy> = loadPdfJs().then(module => {
      if (released) throw new DOMException("cancelled", "AbortError");
      pdfjs = module;
      try {
        worker = new Worker(new URL("./pdfjs.worker.ts", import.meta.url));
        module.GlobalWorkerOptions.workerPort = worker;
      } catch {
        /* Fall back to PDF.js worker configuration. */
      }
      // Worker que não carrega numa aba aberta antes de uma publicação: a frase pede para recarregar (auditoria 08/12/2026, M35).
      if (worker) {
        const engineFailed = "O motor PDF falhou. O PDF Original continua disponível.";
        void workerFailure(worker, engineFailed).catch((reason: unknown) => fail(pdfFailureMessage(reason, engineFailed)));
      }
      task = module.getDocument({
        url: uri,
        cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.3.289/cmaps/",
        cMapPacked: true,
      });
      task.onPassword = (answer: (password: string) => void, reason: number) => gate(answer, reason === 2);
      return task.promise;
    });

    void opened
      .then(async (pdf) => {
        const pages: PdfReflowPageData[] = [];
        // Ilustrações achadas até a página atual, não só as dela (auditoria 08/12/2026, B8).
        let imagesSeen = 0;
        const store = createPictureStore();
        const fonts = new Map<string, FontStyle>();
        // O worker lê a próxima página enquanto esta é processada aqui.
        const load = async (pageNumber: number) => {
          const page = await pdf.getPage(pageNumber);
          const [textContent, operatorList] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
          return { page, textContent, operatorList };
        };
        let next: ReturnType<typeof load> | null = load(1);
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (!operation.active) return;
          const { page, textContent, operatorList } = await next!;
          next = pageNumber < pdf.numPages ? load(pageNumber + 1) : null;
          // O erro aparece quando chegar a vez dela; depois de cancelar, ele não interessa mais.
          next?.catch(() => undefined);
          try {
          if (!operation.active) return;
          const rawItems = textContent.items.filter(isTextItem);
          // Uma página virada é lida no sentido do texto, e as imagens acompanham.
          const viewport = page.getViewport({ scale: 1, rotation: readingRotation(rawItems, page.rotate) });
          await readFontStyles(page, rawItems, fonts);
          if (!operation.active) return;
          const textItems = placeText(rawItems, viewport, fonts);
          const quality = assessTextExtractionQuality(textItems);
          if (quality.totalChars > 0 && isClearlyCorruptedTextExtraction(quality)) {
            if (isPdfReflowDiagnosticsEnabled()) {
              console.warn("[PDF Reflow] página com texto extraído corrompido", { pageNumber, totalPages: pdf.numPages, quality });
            }
          }
          if (quality.totalChars === 0 && isPdfReflowDiagnosticsEnabled()) {
            console.warn("[PDF Reflow] página sem texto extraído", { pageNumber, totalPages: pdf.numPages });
          }
          const content = await extractPagePictures(page, operatorList.fnArray, operatorList.argsArray, textItems, viewport, loadedPdfJs(), store, fonts);
          pages.push({ pageNumber, pageWidth: viewport.width, pageHeight: viewport.height, ...content });
          if (pages.length === REFLOW_PREVIEW_PAGES && callbacks.current.onPreview) {
            void buildPdfReflowPreviewAsync(pages, operation.signal)
              .then(preview => { if (preview && operation.active) callbacks.current.onPreview?.(preview); })
              .catch(() => undefined);
          }
          imagesSeen += content.images.length;
          update({ stage: "extracting", currentPage: pageNumber, totalPages: pdf.numPages, imageCount: imagesSeen });
          } finally { page.cleanup(); }
        }
        if (operation.active) {
          update({ stage: "validating", currentPage: pdf.numPages, totalPages: pdf.numPages });
          const ocrPlan = await createPdfOcrPlanAsync(pagesForWebOcrPlan(pages), operation.signal);
          if (ocrPlan.state === "OCR_REQUIRED") {
            setOcrRequiredPages(ocrPlan.pageNumbers.length);
            update({ stage: "awaiting-ocr", currentPage: 0, totalPages: ocrPlan.pageNumbers.length });
            release();
            return;
          }
          keepFirstRepeated(pages);
          await finishPictures(pages, store, () => operation.active);
          if (!operation.active) return;
          update({ stage: "building", currentPage: pdf.numPages, totalPages: pdf.numPages });
          const document = await buildPdfReflowDocumentAsync(pages, pdf.numPages, operation.signal, createReflowDerivation(pdf.numPages, []));
          pages.length = 0;
          update({ stage: "validating", currentPage: pdf.numPages, totalPages: pdf.numPages });
          if (!await isValidatedReflowDocumentAsync(document, operation.signal)) throw new Error(CORRUPT_PDF_TEXT);
          update({ stage: "finalizing", currentPage: pdf.numPages, totalPages: pdf.numPages });
          pages.length = 0;
          release(); // Extraction resources are no longer needed while committing the cache.
          await callbacks.current.onComplete(document, operation.signal, true);
          operation.finish();
        }
      })
      .catch((failure: unknown) => {
        fail(pdfFailureMessage(failure, "Não foi possível extrair o conteúdo deste PDF."));
      });

    return () => {
      operation.finish();
      release();
    };
  }, [uri]);

  return (
    <View style={styles.overlay}>
      {passwordRequest ? <PdfPasswordPrompt request={passwordRequest} onCancel={() => cancel.current()} /> : null}
      <View style={styles.panel}>
        {ocrRequiredPages > 0 ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>Este PDF precisa de OCR</Text>
            <Text style={styles.description}>
              {ocrRequiredPages === 1 ? "1 página precisa" : `${ocrRequiredPages} páginas precisam`} de reconhecimento de texto. O OCR local está disponível no aplicativo Android, mas não nesta versão Web.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => cancel.current()} style={styles.cancel}>
              <Text style={styles.cancelText}>Continuar no PDF Original</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={appThemeTokens.dark.accent} />
            <Text style={styles.title}>Preparando leitura livre</Text>
            <Text style={styles.description}>{reflowProgressLabel(progress)}</Text>
            <Pressable accessibilityRole="button" onPress={() => cancel.current()} style={styles.cancel}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

function isPdfReflowDiagnosticsEnabled(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem("pdfReflowDiagnostics") === "1";
  } catch {
    return false;
  }
}

function isTextItem(item: unknown): item is PdfTextItem {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Partial<PdfTextItem>;
  return typeof candidate.str === "string" && candidate.str.length > 0 && Array.isArray(candidate.transform) && typeof candidate.width === "number";
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 30, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(21,25,24,0.88)" },
  panel: { alignItems: "center", gap: 14, padding: 24, maxWidth: 360 },
  title: { ...typography.subheading, color: "#F3E5C8", fontWeight: "600" },
  description: { ...typography.bodySmall, color: "#D4C5A9", textAlign: "center" },
  cancel: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 18 },
  cancelText: { ...typography.bodySmall, color: "#F3E5C8", fontWeight: "600" },
});
