/** Salvar, compartilhar e copiar um texto pronto. Navegador: baixa o arquivo. O Android usa `exportFile.native.ts`. */
export const canShareFile = false;

export async function saveTextFile(name: string, mimeType: string, text: string): Promise<"saved" | "cancelled"> {
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "saved";
}

export async function shareTextFile(_name: string, _mimeType: string, _text: string): Promise<void> {
  throw new Error("Este navegador não compartilha arquivos. Baixe o arquivo.");
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    throw new Error("O navegador não permitiu copiar. Baixe o arquivo.", { cause: error });
  }
}
