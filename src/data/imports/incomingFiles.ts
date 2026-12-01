import type { IncomingFiles } from "./IncomingFileService";

/** Só o Android recebe arquivos de outros apps (`incomingFiles.native.ts`). */
export const incomingFiles: IncomingFiles | null = null;
