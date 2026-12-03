import { useEffect, useState } from "react";
import { readFontAssetBase64 } from "@/src/presentation/services/readerFontData";

/**
 * Fontes extras do leitor (03/12/2026; recurso Pro, liberado no beta). Arquivos OFL do repositório oficial do Google Fonts em
 * `assets/fonts/reader` (licenças ao lado). A página do livro só aceita fonte embutida (CSP `font-src data:`), então o @font-face é montado
 * aqui, uma vez por família, e enviado à página à parte da tipografia: trocar a fonte não recarrega o livro.
 */
interface FontFile { style: "normal" | "italic"; weight: string; asset: number }

export const READER_FONT_FILES: Record<string, FontFile[]> = {
  "Atkinson Hyperlegible": [
    { style: "normal", weight: "400", asset: require("@/assets/fonts/reader/AtkinsonHyperlegible-Regular.ttf") },
    { style: "normal", weight: "700", asset: require("@/assets/fonts/reader/AtkinsonHyperlegible-Bold.ttf") },
    { style: "italic", weight: "400", asset: require("@/assets/fonts/reader/AtkinsonHyperlegible-Italic.ttf") },
  ],
  Lora: [
    { style: "normal", weight: "400 700", asset: require("@/assets/fonts/reader/Lora.ttf") },
    { style: "italic", weight: "400 700", asset: require("@/assets/fonts/reader/Lora-Italic.ttf") },
  ],
  Literata: [
    { style: "normal", weight: "200 900", asset: require("@/assets/fonts/reader/Literata.ttf") },
    { style: "italic", weight: "200 900", asset: require("@/assets/fonts/reader/Literata-Italic.ttf") },
  ],
  "EB Garamond": [
    { style: "normal", weight: "400 800", asset: require("@/assets/fonts/reader/EBGaramond.ttf") },
    { style: "italic", weight: "400 800", asset: require("@/assets/fonts/reader/EBGaramond-Italic.ttf") },
  ],
};

/** Arquivo normal de cada família, para as amostras "Aa" do painel (expo-font). */
export const READER_FONT_SAMPLES: Record<string, number> = Object.fromEntries(Object.entries(READER_FONT_FILES).map(([family, files]) => [family, files[0].asset]));

/** O mesmo @font-face para a mesma família: lido uma vez por abertura do app. Falha não fica guardada (tenta de novo depois). */
const faces = new Map<string, Promise<string | null>>();

export function fontFaceCss(family: string, files: Array<{ style: string; weight: string; base64: string }>): string {
  const safe = family.replace(/["\\<>;{}]/g, "");
  return files.map(file => `@font-face{font-family:"${safe}";font-style:${file.style};font-weight:${file.weight};font-display:block;` +
    `src:url(data:font/ttf;base64,${file.base64.replace(/[^A-Za-z0-9+/=]/g, "")}) format("truetype")}`).join("\n");
}

export function readerFontFace(family: string): Promise<string | null> {
  const files = READER_FONT_FILES[family];
  if (!files) return Promise.resolve(null);
  const known = faces.get(family);
  if (known) return known;
  const job = Promise.all(files.map(async file => ({ style: file.style, weight: file.weight, base64: await readFontAssetBase64(file.asset) })))
    .then(loaded => fontFaceCss(family, loaded))
    .catch(() => { faces.delete(family); return null; });
  faces.set(family, job);
  return job;
}

/** @font-face da família escolhida, ou null (fonte de sempre, ou ainda carregando: a página usa a reserva até chegar). */
export function useReaderFontFace(family: string): string | null {
  const [face, setFace] = useState<{ family: string; css: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    if (!READER_FONT_FILES[family]) { setFace(null); return; }
    void readerFontFace(family).then(css => { if (live) setFace({ family, css }); });
    return () => { live = false; };
  }, [family]);
  return face && face.family === family ? face.css : null;
}
