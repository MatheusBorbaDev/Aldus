import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";
import AldusExport from "@/modules/aldus-export/index";

/** Android: um arquivo de verdade para compartilhar ou salvar; textos longos não passam como mensagem. */
export const canShareFile = true;

/** A área de transferência do Android não aceita textos muito grandes (cada letra ocupa 2 bytes, com cerca de 1 MB para tudo). */
const MAX_COPY = 200_000;

/** Só a exportação mais recente fica no cache: o app que recebe o arquivo pode abri-lo depois que esta função termina. */
async function prepare(name: string, text: string, encoding: "utf8" | "base64" = "utf8"): Promise<string> {
  if (!FileSystem.cacheDirectory) throw new Error("O armazenamento local não está disponível neste aparelho.");
  const folder = `${FileSystem.cacheDirectory}aldus-export/`;
  try {
    await FileSystem.deleteAsync(folder, { idempotent: true });
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    await FileSystem.writeAsStringAsync(folder + name, text, { encoding });
  } catch (error) {
    throw new Error("Não foi possível preparar o arquivo. Confira o espaço livre e tente de novo.", { cause: error });
  }
  return folder + name;
}

export async function saveTextFile(name: string, mimeType: string, text: string): Promise<"saved" | "cancelled"> {
  return saveFrom(name, mimeType, () => prepare(name, text));
}

/** Word (03/12/2026): o .docx chega em base64. */
export async function saveBinaryFile(name: string, mimeType: string, base64: string): Promise<"saved" | "cancelled"> {
  return saveFrom(name, mimeType, () => prepare(name, base64, "base64"));
}
export async function shareBinaryFile(name: string, mimeType: string, base64: string): Promise<void> {
  await shareFrom(name, mimeType, () => prepare(name, base64, "base64"));
}

/** PDF (03/12/2026): o sistema desenha a página (todas as letras e símbolos) e o arquivo vai para a pasta da exportação. */
async function preparePdf(name: string, html: string): Promise<string> {
  let made: string;
  try { made = (await Print.printToFileAsync({ html })).uri; }
  catch (error) { throw new Error("Não foi possível montar o PDF. Tente de novo ou use Word.", { cause: error }); }
  const target = await prepare(name, "");
  try { await FileSystem.deleteAsync(target, { idempotent: true }); await FileSystem.moveAsync({ from: made, to: target }); }
  catch (error) { throw new Error("Não foi possível preparar o arquivo. Confira o espaço livre e tente de novo.", { cause: error }); }
  return target;
}
export async function savePdfFile(name: string, html: string): Promise<"saved" | "cancelled"> {
  return saveFrom(name, "application/pdf", () => preparePdf(name, html));
}
export async function sharePdfFile(name: string, html: string): Promise<void> {
  await shareFrom(name, "application/pdf", () => preparePdf(name, html));
}

async function saveFrom(name: string, mimeType: string, make: () => Promise<string>): Promise<"saved" | "cancelled"> {
  if (!AldusExport) throw new Error("Esta versão do app não salva arquivos. Use Compartilhar.");
  const source = await make();
  try {
    return await AldusExport.saveFile(source, name, mimeType) ? "saved" : "cancelled";
  } catch (error) {
    throw new Error("Não foi possível salvar nesse lugar. Escolha outro ou use Compartilhar.", { cause: error });
  } finally {
    await FileSystem.deleteAsync(source, { idempotent: true }).catch(() => undefined);
  }
}

export async function shareTextFile(name: string, mimeType: string, text: string): Promise<void> {
  await shareFrom(name, mimeType, () => prepare(name, text));
}

async function shareFrom(_name: string, mimeType: string, make: () => Promise<string>): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Este aparelho não permite compartilhar arquivos. Use Salvar em arquivo.");
  await Sharing.shareAsync(await make(), { mimeType, dialogTitle: "Exportar grifos e notas" });
}

export async function copyText(text: string): Promise<void> {
  if (!AldusExport) throw new Error("Esta versão do app não copia o texto. Use Compartilhar.");
  if (text.length > MAX_COPY) throw new Error("O texto é longo demais para copiar. Use Compartilhar ou Salvar em arquivo.");
  try {
    await AldusExport.copyText("Grifos e notas", text);
  } catch (error) {
    throw new Error("Não foi possível copiar. Use Compartilhar ou Salvar em arquivo.", { cause: error });
  }
}

/** Compartilhar uma mensagem curta pela janela do Android (o site copia quando não há Web Share; ver `exportFile.ts`). */
export async function shareMessage(text: string): Promise<"shared" | "copied" | "cancelled"> {
  const result = await Share.share({ message: text });
  return result.action === Share.dismissedAction ? "cancelled" : "shared";
}
