import { requireOptionalNativeModule } from "expo-modules-core";

/** Converte WebP, GIF, BMP e AVIF (Android 12+) para JPEG, no aparelho. Usado nas páginas de CBZ (30/11/2026). */
export interface AldusImageModule {
  toJpeg(base64: string): Promise<string>;
}

export default requireOptionalNativeModule<AldusImageModule>("AldusImage");
