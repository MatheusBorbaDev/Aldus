/**
 * "Abrir com Aldus" (onda C3): o Android entrega o documento como `content://…`. Só esse esquema é aceito (nada de http, file ou
 * javascript vindo de outro app). O nome mostrado vem do último trecho do endereço; quando ele é só um número (provedores que não
 * expõem o nome), usamos um rótulo neutro. O formato real é detectado pelos bytes no importador, não pelo nome.
 */
export function incomingFileUri(path: string | null | undefined): string | null {
  if (typeof path !== "string") return null;
  const value = path.trim();
  return /^content:\/\/[^\s]+$/i.test(value) && value.length <= 4096 ? value : null;
}

/** Nome informado pelo app de origem, sem pastas nem caracteres perigosos. Um nome longo é encurtado sem perder a extensão. */
export function cleanIncomingName(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const name = (value.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|*?]/g, "").trim();
  if (!name || /^\.+$/.test(name)) return null;
  if (name.length <= 160) return name;
  const extension = /(?:\.[a-z0-9]{1,5}){1,2}$/i.exec(name)?.[0] ?? "";
  return name.slice(0, 160 - extension.length).trim() + extension;
}

export function incomingFileName(uri: string): string {
  let last = uri.split(/[/?#]/).filter(Boolean).pop() ?? "";
  try { last = decodeURIComponent(last); } catch { /* keep raw segment */ }
  last = last.split(/[:/]/).filter(Boolean).pop() ?? "";
  const cleaned = last.replace(/[\u0000-\u001f<>"|*?\\]/g, "").trim().slice(0, 160);
  return cleaned && !/^\d+$/.test(cleaned) ? cleaned : "Livro recebido";
}

/** Rota interna para um caminho de sistema; outros caminhos seguem como estão. */
export function routeForSystemPath(path: string): string {
  const uri = incomingFileUri(path);
  return uri ? `/open-file?uri=${encodeURIComponent(uri)}` : path;
}
