import * as FileSystem from "expo-file-system/legacy";
import AldusFolders from "@/modules/aldus-folders/index";
import type { IncomingFiles } from "./IncomingFileService";

/** Android: lê o nome e o tipo pelo sistema e copia para o cache do app, que o sistema pode limpar. */
export const incomingFiles: IncomingFiles | null = {
  cacheDirectory: FileSystem.cacheDirectory,
  async describe(uri) { return typeof AldusFolders?.describeFile === "function" ? AldusFolders.describeFile(uri) : null; },
  async copy(from, to) { await FileSystem.copyAsync({ from, to }); },
  async remove(uri) { await FileSystem.deleteAsync(uri, { idempotent: true }); },
};
