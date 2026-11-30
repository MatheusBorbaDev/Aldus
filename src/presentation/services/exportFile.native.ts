import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import AldusExport from "@/modules/aldus-export/index";

/** Android: um arquivo de verdade para compartilhar ou salvar; textos longos não passam como mensagem. */
export const canShareFile = true;

/** A área de transferência do Android não aceita textos muito grandes (cada letra ocupa 2 bytes, com cerca de 1 MB para tudo). */
const MAX_COPY = 200_000;

/** Só a exportação mais recente fica no cache: o app que recebe o arquivo pode abri-lo depois que esta função termina. */
async function prepare(name: string, text: string): Promise<string> {
  if (!FileSystem.cacheDirectory) throw new Error("O armazenamento local não está disponível neste aparelho.");
  const folder = `${FileSystem.cacheDirectory}aldus-export/`;
  try {
    await FileSystem.deleteAsync(folder, { idempotent: true });
    await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    await FileSystem.writeAsStringAsync(folder + name, text, { encoding: "utf8" });
  } catch (error) {
    throw new Error("Não foi possível preparar o arquivo. Confira o espaço livre e tente de novo.", { cause: error });
  }
  return folder + name;
}

export async function saveTextFile(name: string, mimeType: string, text: string): Promise<"saved" | "cancelled"> {
  if (!AldusExport) throw new Error("Esta versão do app não salva arquivos. Use Compartilhar.");
  const source = await prepare(name, text);
  try {
    return await AldusExport.saveFile(source, name, mimeType) ? "saved" : "cancelled";
  } catch (error) {
    throw new Error("Não foi possível salvar nesse lugar. Escolha outro ou use Compartilhar.", { cause: error });
  } finally {
    await FileSystem.deleteAsync(source, { idempotent: true }).catch(() => undefined);
  }
}

export async function shareTextFile(name: string, mimeType: string, text: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Este aparelho não permite compartilhar arquivos. Use Salvar em arquivo.");
  await Sharing.shareAsync(await prepare(name, text), { mimeType, dialogTitle: "Exportar grifos e notas" });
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
