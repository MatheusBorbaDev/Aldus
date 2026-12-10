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

/** Word (03/12/2026): baixa o .docx que chega em base64. */
export async function saveBinaryFile(name: string, mimeType: string, base64: string): Promise<"saved" | "cancelled"> {
  const bytes = Uint8Array.from(atob(base64), letter => letter.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "saved";
}
export async function shareBinaryFile(_name: string, _mimeType: string, _base64: string): Promise<void> {
  throw new Error("Este navegador não compartilha arquivos. Baixe o arquivo.");
}

/**
 * PDF no navegador (03/12/2026): abre a janela de impressão com a página pronta; a pessoa escolhe "Salvar como PDF". A página fica num
 * quadro isolado, sem script, e some depois.
 */
export async function savePdfFile(_name: string, html: string): Promise<"saved" | "cancelled"> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-modals allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  try {
    await new Promise<void>(resolve => { frame.onload = () => resolve(); frame.srcdoc = html; });
    const view = frame.contentWindow;
    if (!view) throw new Error("O navegador não abriu a impressão. Use Word.");
    view.focus(); view.print();
    return "saved";
  } finally {
    setTimeout(() => frame.remove(), 1000);
  }
}
export async function sharePdfFile(_name: string, _html: string): Promise<void> {
  throw new Error("Este navegador não compartilha arquivos. Use Baixar.");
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

/**
 * Compartilhar uma mensagem curta (cartão de foco, plano de marcos). Com Web Share, a janela do navegador; sem ela (a maioria dos
 * navegadores de computador), o texto vai para a área de transferência e quem chama avisa (auditoria 08/12/2026, B12).
 */
export async function shareMessage(text: string): Promise<"shared" | "copied" | "cancelled"> {
  const share = typeof navigator !== "undefined" ? (navigator as Navigator & { share?: (data: { text: string }) => Promise<void> }).share : undefined;
  if (share) {
    try {
      await share.call(navigator, { text });
      return "shared";
    } catch (error) {
      if ((error as { name?: string } | null)?.name === "AbortError") return "cancelled";
    }
  }
  await copyText(text);
  return "copied";
}
