import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { loadedPdfJs, loadPdfJs, PdfJsModule } from "./pdfjsRuntime.web";
import { PdfReflowImage, PdfReflowPageData } from "@/src/domain/types/pdfReader";
import { buildPdfReflowDocumentAsync } from "@/src/data/local/PdfReflowDocumentBuilder";
import { buildPdfReflowPreviewAsync, REFLOW_PREVIEW_PAGES } from "@/src/data/local/pdfReflowPreview";
import { assessTextExtractionQuality, isClearlyCorruptedTextExtraction, CORRUPT_PDF_TEXT, isValidatedReflowDocumentAsync } from "@/src/data/local/pdfReflowQuality";
import { createPdfOcrPlanAsync, createReflowDerivation } from "@/src/data/local/pdfOcrPolicy";
import { PdfReflowProgress, PdfReflowProcessorProps, reflowProgressLabel } from "@/src/presentation/components/PdfReflowProcessorProps";
import { createReflowOperation } from "./reflowOperation";
import { getPdfImageObject, pagesForWebOcrPlan, PdfImageObject, pdfImageBounds, pdfImageToDataUri, REFLOW_IMAGE_BUDGET, removeRepeatedImages, withoutTextBackgrounds } from "./pdfReflowImages";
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
  const cancel = useRef<() => void>(() => {});
  const callbacks = useRef({ onComplete, onError, onProgress, onCancel, onPreview });
  callbacks.current = { onComplete, onError, onProgress, onCancel, onPreview };

  useEffect(() => {
    const operation = createReflowOperation();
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
      if (worker) worker.onerror = () => fail("O motor PDF falhou. O PDF Original continua disponível.");
      task = module.getDocument({
        url: uri,
        cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.3.289/cmaps/",
        cMapPacked: true,
      });
      return task.promise;
    });

    void opened
      .then(async (pdf) => {
        const pages: PdfReflowPageData[] = [];
        const store: ImageStore = { left: REFLOW_IMAGE_BUDGET, shared: new Map() };
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (!operation.active) return;
          const page = await pdf.getPage(pageNumber);
          try {
          if (!operation.active) return;
          const textContent = await page.getTextContent();
          const viewport = page.getViewport({ scale: 1 });
          const operatorList = await page.getOperatorList();
          const textItems = textContent.items.filter(isTextItem).map((item) => ({
            text: item.str,
            direction: item.dir,
            x: item.transform[4],
            y: item.transform[5],
            width: item.width,
            height: item.height,
            fontName: item.fontName,
            hasEOL: item.hasEOL,
          }));
          const quality = assessTextExtractionQuality(textItems);
          if (quality.totalChars > 0 && isClearlyCorruptedTextExtraction(quality)) {
            if (isPdfReflowDiagnosticsEnabled()) {
              console.warn("[PDF Reflow] página com texto extraído corrompido", { pageNumber, totalPages: pdf.numPages, quality });
            }
          }
          if (quality.totalChars === 0 && isPdfReflowDiagnosticsEnabled()) {
            console.warn("[PDF Reflow] página sem texto extraído", { pageNumber, totalPages: pdf.numPages });
          }
          const images = await extractPageImages(page, operatorList.fnArray, operatorList.argsArray, textItems, viewport.width, viewport.height, store);
          pages.push({ pageNumber, pageWidth: viewport.width, pageHeight: viewport.height, textItems, images });
          if (pages.length === REFLOW_PREVIEW_PAGES && callbacks.current.onPreview) {
            void buildPdfReflowPreviewAsync(pages, operation.signal)
              .then(preview => { if (preview && operation.active) callbacks.current.onPreview?.(preview); })
              .catch(() => undefined);
          }
          update({ stage: "extracting", currentPage: pageNumber, totalPages: pdf.numPages, imageCount: images.length });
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
          removeRepeatedImages(pages);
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
        fail(failure instanceof Error ? failure.message : "Não foi possível extrair o conteúdo deste PDF.");
      });

    return () => {
      operation.finish();
      release();
    };
  }, [uri]);

  return (
    <View style={styles.overlay}>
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

/** Espaço que resta para imagens e as que se repetem entre páginas, já convertidas. */
interface ImageStore { left: number; shared: Map<string, string> }

async function extractPageImages(
  page: PDFPageProxy,
  operators: number[],
  argumentsList: unknown[][],
  textItems: PdfReflowPageData["textItems"],
  pageWidth: number,
  pageHeight: number,
  store: ImageStore
): Promise<PdfReflowImage[]> {
  const { OPS, ImageKind } = loadedPdfJs();
  const imageOperators = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintXObject]);
  const candidates: Array<{ source: unknown; bounds: ReturnType<typeof pdfImageBounds> }> = [];
  let transform = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];

  for (let index = 0; index < operators.length; index += 1) {
    const operator = operators[index];
    const args = argumentsList[index] ?? [];
    if (operator === OPS.save) {
      stack.push(transform);
      transform = [...transform];
    } else if (operator === OPS.restore) {
      transform = stack.pop() ?? transform;
    } else if (operator === OPS.paintFormXObjectBegin) {
      // Bloco com posição própria, comum em PDFs de editoras: sem ela, a imagem de dentro sairia do lugar ou sumiria.
      stack.push(transform);
      const matrix = args[0] as ArrayLike<number> | null | undefined;
      if (matrix?.length === 6) transform = multiplyTransform(transform, Array.from(matrix));
    } else if (operator === OPS.paintFormXObjectEnd) {
      transform = stack.pop() ?? transform;
    } else if (operator === OPS.transform && args.length >= 6) {
      transform = multiplyTransform(transform, args.slice(0, 6).map(Number));
    } else if (imageOperators.has(operator)) {
      const bounds = pdfImageBounds(transform, page.view, pageHeight);
      if (bounds.width < 28 || bounds.height < 28) continue;
      candidates.push({ source: args[0], bounds });
    }
  }

  const visible = withoutTextBackgrounds(candidates, textItems, pageWidth, pageHeight);
  const images = await Promise.all(visible.map(async ({ source, bounds }) => {
    if (store.left <= 0) return null;
    const id = typeof source === "string" ? source : null;
    const known = id ? store.shared.get(id) : undefined;
    if (known) return { src: known, ...bounds };
    const image = id ? await getPdfImageObject(page, id) : source;
    if (!image || typeof image !== "object" || store.left <= 0) return null;
    const src = pdfImageToDataUri(image as PdfImageObject, ImageKind);
    if (!src) return null;
    store.left -= src.length;
    if (id?.startsWith("g_")) store.shared.set(id, src);
    return { src, ...bounds };
  }));
  return images.filter((image): image is PdfReflowImage => image !== null);
}

function multiplyTransform(first: number[], second: number[]): number[] {
  const [a, b, c, d, e, f] = first;
  const [g, h, i, j, k, l] = second;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 30, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(21,25,24,0.88)" },
  panel: { alignItems: "center", gap: 14, padding: 24, maxWidth: 360 },
  title: { color: "#F3E5C8", fontSize: 18, fontWeight: "600" },
  description: { color: "#D4C5A9", fontSize: 14, textAlign: "center" },
  cancel: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 18 },
  cancelText: { color: "#F3E5C8", fontSize: 14, fontWeight: "600" },
});
