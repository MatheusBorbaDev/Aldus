import { withAbort } from "@/src/core/utils/cancellation";
import { PickedBookFile } from "@/src/data/imports/LocalBookImportService";
import { SIGNATURE_BYTES } from "@/src/domain/import/bookFormats";
import type { ConversionFiles } from "./BookConversionService";

async function blobOf(file: PickedBookFile, signal: AbortSignal): Promise<Blob> {
  if (file.file) return file.file;
  const response = await fetch(file.uri, { signal });
  if (!response.ok) throw new Error("Não foi possível ler o arquivo no navegador.");
  return withAbort(response.blob(), signal);
}

/** Site: o arquivo é um Blob na memória do navegador. A versão do Android está em `conversionFiles.native.ts`. */
export const conversionFiles: ConversionFiles = {
  maxBytes: 300 * 1024 * 1024,
  async size(file) { return file.file?.size ?? file.size ?? null; },
  async head(file, signal) { return new Uint8Array(await withAbort((await blobOf(file, signal)).slice(0, SIGNATURE_BYTES).arrayBuffer(), signal)); },
  async bytes(file, signal) { return new Uint8Array(await withAbort((await blobOf(file, signal)).arrayBuffer(), signal)); },
  async store(data, name, mimeType) {
    const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: mimeType });
    return { uri: URL.createObjectURL(blob), name, mimeType, size: blob.size, file: blob };
  },
  async remove(file) { if (file.uri.startsWith("blob:")) URL.revokeObjectURL(file.uri); },
  async toJpeg(image, type) {
    let bitmap: ImageBitmap;
    try { bitmap = await createImageBitmap(new Blob([image as Uint8Array<ArrayBuffer>], { type })); } catch { return null; }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      // O JPEG não tem transparência: o fundo fica branco, como papel.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
      return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    } finally { bitmap.close(); }
  },
};
