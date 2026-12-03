import type { Asset as AssetType } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";

/** Android: o arquivo da fonte está dentro do APK; o expo-asset o deixa num caminho local e ele é lido em base64. */
export async function readFontAssetBase64(module: number): Promise<string> {
  // Carregado só quando uma fonte extra é pedida: o leitor (e os testes dele) não dependem disto ao abrir.
  const { Asset } = require("expo-asset") as { Asset: typeof AssetType };
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error("Fonte indisponível.");
  return FileSystem.readAsStringAsync(asset.localUri, { encoding: "base64" });
}
