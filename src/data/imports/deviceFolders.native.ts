import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import AldusFolders from "@/modules/aldus-folders/index";
import type { DeviceFolders } from "./DeviceBooksService";

const native = Platform.OS === "android" ? AldusFolders : null;

/** Android: pastas pelo seletor do sistema (`modules/aldus-folders`). Ausente numa instalação sem o módulo. */
export const deviceFolders: DeviceFolders | null = native && FileSystem.cacheDirectory ? {
  cacheDirectory: `${FileSystem.cacheDirectory}device-import/`,
  pickFolder: () => native.pickFolder(),
  scanFolder: (uri, suffixes, id) => native.scanFolder(uri, suffixes, id),
  copyFile: (uri, destination, id) => native.copyFile(uri, destination, id),
  releaseFolder: uri => native.releaseFolder(uri),
  cancelOperation: id => native.cancelOperation(id),
  remove: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
} : null;
