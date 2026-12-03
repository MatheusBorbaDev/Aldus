import type { Asset as AssetType } from "expo-asset";

/** Navegador: o arquivo da fonte vem do próprio site (mesma origem) e vira base64 para entrar no @font-face da página do livro. */
export async function readFontAssetBase64(module: number): Promise<string> {
  // Carregado só quando uma fonte extra é pedida: o leitor (e os testes dele) não dependem disto ao abrir.
  const { Asset } = require("expo-asset") as { Asset: typeof AssetType };
  const response = await fetch(Asset.fromModule(module).uri);
  if (!response.ok) throw new Error("Fonte indisponível.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}
