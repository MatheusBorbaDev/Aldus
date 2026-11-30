import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import AldusImage from "@/modules/aldus-image/index";
import { withAbort } from "@/src/core/utils/cancellation";
import { newLibraryId } from "@/src/domain/entities/libraryId";
import { SIGNATURE_BYTES } from "@/src/domain/import/bookFormats";
import type { ConversionFiles } from "./BookConversionService";
import { base64ToBytes, bytesToBase64 } from "./bytes";

const encoded = (uri: string) => uri.replace(/ /g, "%20").replace(/#/g, "%23");

/** Android: lê e grava pelos bytes nativos, sem passar o livro inteiro por texto base64. */
export const conversionFiles: ConversionFiles = {
  // A conversão guarda a origem e o resultado na memória ao mesmo tempo.
  maxBytes: 150 * 1024 * 1024,
  async size(file, signal) {
    if (file.size) return file.size;
    const info = await withAbort(FileSystem.getInfoAsync(file.uri), signal).catch(() => null);
    return info?.exists && !info.isDirectory ? info.size ?? null : null;
  },
  async head(file, signal) {
    if (/^content:/i.test(file.uri)) return null;
    return base64ToBytes(await withAbort(FileSystem.readAsStringAsync(file.uri, { encoding: "base64", position: 0, length: SIGNATURE_BYTES }), signal));
  },
  async bytes(file, signal) { return withAbort(new File(encoded(file.uri)).bytes(), signal); },
  async store(data, name, mimeType, directory) {
    const folder = directory ?? FileSystem.cacheDirectory;
    if (!folder) throw new Error("O armazenamento local não está disponível neste aparelho.");
    const uri = `${folder}converted-${newLibraryId()}.${mimeType === "application/pdf" ? "pdf" : "epub"}`;
    try {
      new File(uri).write(data);
    } catch (error) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      throw new Error("Não há espaço no armazenamento para converter este arquivo.", { cause: error });
    }
    return { uri, name, mimeType, size: data.length };
  },
  async remove(file) { await FileSystem.deleteAsync(file.uri, { idempotent: true }); },
  async toJpeg(image) {
    if (!AldusImage) return null;
    try { return base64ToBytes(await AldusImage.toJpeg(bytesToBase64(image))); } catch { return null; }
  },
};
