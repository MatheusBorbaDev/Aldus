import * as FileSystem from "expo-file-system/legacy";

/**
 * Android: leva o PDF do aparelho para a WebView em pedaços (auditoria 08/12/2026, M13). Antes o arquivo inteiro virava um texto base64
 * no JS do app, era decodificado ali só para contar as páginas e ainda passava de uma vez pela ponte: num PDF grande, a tela travava.
 * Cada pedaço só sai depois que a WebView confirma o anterior, então nunca há mais de um pedaço na memória do app.
 */
// Múltiplo de 3: cada pedaço é um base64 completo, sem preenchimento no meio do arquivo.
export const PDF_CHUNK_BYTES = 3 * 256 * 1024;

export interface PdfChunkSource {
  size: number;
  /** Pedaço em base64 a partir de `position` (múltiplo de PDF_CHUNK_BYTES). */
  read(position: number): Promise<string>;
  /** Só quando o PDF não é um arquivo do aparelho: o conteúdo inteiro, já em memória. */
  base64?: string;
}

function base64Source(base64: string): PdfChunkSource {
  if (!base64) throw new Error("Arquivo PDF vazio.");
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return {
    size: (base64.length / 4) * 3 - padding,
    read: async position => base64.slice((position / 3) * 4, ((position + PDF_CHUNK_BYTES) / 3) * 4),
    base64,
  };
}

async function download(uri: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(uri, { signal });
  if (!response.ok) throw new Error("Não foi possível baixar o PDF para análise.");
  const blob = await response.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => { reader.abort(); reject(new Error("Leitura cancelada.")); };
    const finish = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    reader.onload = () => { finish(); resolve(String(reader.result ?? "")); };
    reader.onerror = () => { finish(); reject(reader.error ?? new Error("Falha ao ler o PDF.")); };
    reader.onabort = finish;
    if (signal.aborted) { abort(); return; }
    reader.readAsDataURL(blob);
  });
  return dataUrl.split(",", 2)[1] ?? "";
}

export async function openPdfSource(uri: string, signal: AbortSignal): Promise<PdfChunkSource> {
  if (uri.startsWith("data:application/pdf;base64,")) return base64Source(uri.split(",", 2)[1]);
  if (uri.startsWith("file://")) {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) throw Object.assign(new Error("Missing PDF"), { name: "MissingPDFException" });
    if (!info.size) throw new Error("Arquivo PDF vazio.");
    return {
      size: info.size,
      read: position => FileSystem.readAsStringAsync(uri, { encoding: "base64", position, length: PDF_CHUNK_BYTES }),
    };
  }
  // content:// não tem leitura por partes; caminho sem esquema é recurso do app.
  if (uri.startsWith("content://") || !uri.includes("://")) return base64Source(await FileSystem.readAsStringAsync(uri, { encoding: "base64" }));
  return base64Source(await download(uri, signal));
}

/** Uma entrega por vez: `send` resolve com `true` quando o arquivo inteiro chegou; `false` se foi cancelada. */
export function createPdfTransfer(inject: (script: string) => void) {
  let current = 0;
  let waiting: { received: number; done: (ok: boolean) => void; fail: () => void } | null = null;
  const cancel = () => { current++; const pending = waiting; waiting = null; pending?.done(false); };
  return {
    cancel,
    /** Confirmação da WebView; `true` quando a mensagem era desta entrega. */
    receive(message: { type?: string; transfer?: number; received?: number; failed?: boolean }): boolean {
      if (message.type !== "chunk") return false;
      if (message.transfer !== current || !waiting) return true;
      const pending = waiting;
      if (message.failed) { waiting = null; pending.fail(); }
      else if (message.received === pending.received) { waiting = null; pending.done(true); }
      return true;
    },
    async send(source: PdfChunkSource): Promise<boolean> {
      cancel();
      const transfer = current;
      for (let position = 0; position < source.size; position += PDF_CHUNK_BYTES) {
        const chunk = await source.read(position);
        if (transfer !== current) return false;
        const received = Math.min(source.size, position + PDF_CHUNK_BYTES);
        const confirmed = new Promise<boolean>((done, reject) => { waiting = { received, done, fail: () => reject(new Error("A leitura do PDF foi interrompida.")) }; });
        inject(`window.receivePdf(${transfer},${source.size},${position},${JSON.stringify(chunk)}); true;`);
        if (!await confirmed) return false;
      }
      return true;
    },
  };
}

/**
 * Lado da WebView, em fonte literal: `receivePdf` guarda os pedaços e confirma cada um com `post`; `takePdf` entrega o arquivo completo
 * uma vez e o solta da memória. `pdfEngineError` diz se a falha é o pdf.js que não chegou (M36): sem internet, o culpado não é o PDF nem
 * o aparelho.
 */
export const PDF_RECEIVER_SOURCE = `
  var incomingPdf = null, incomingId = 0, incomingEnd = 0;
  window.receivePdf = function (transfer, size, position, base64) {
    try {
      if (position === 0) { incomingPdf = new Uint8Array(size); incomingId = transfer; incomingEnd = 0; }
      if (transfer !== incomingId || !incomingPdf || position !== incomingEnd) return;
      var raw = window.atob(base64), expected = Math.min(size, position + ${PDF_CHUNK_BYTES}) - position;
      if (raw.length !== expected) throw new Error("Invalid PDF structure: incomplete file");
      for (var i = 0; i < raw.length; i++) incomingPdf[position + i] = raw.charCodeAt(i);
      incomingEnd = position + raw.length;
      post({ type: "chunk", transfer: transfer, received: incomingEnd });
    } catch (error) { incomingPdf = null; post({ type: "chunk", transfer: transfer, failed: true }); }
  };
  function takePdf() { var data = incomingPdf; incomingPdf = null; if (!data || incomingEnd !== data.length) throw new Error("Invalid PDF structure: incomplete file"); return data; }
  function pdfEngineError(error) {
    var message = String(error && error.message || error);
    return !window.pdfjsLib || /fake worker|cannot load script/i.test(message) ? "PdfEngineMissing" : error && error.name;
  }
`;
