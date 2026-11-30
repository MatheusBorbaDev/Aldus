import type { DeviceFolders } from "./DeviceBooksService";

/** Navegador: não há pastas do aparelho; vale a importação normal. O Android usa `deviceFolders.native.ts`. */
export const deviceFolders: DeviceFolders | null = null;
