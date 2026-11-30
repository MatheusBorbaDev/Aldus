import { isSha256Hex } from "./importDuplicates";

/**
 * Livros do aparelho (30/11/2026, tarefa 4 de 8): pastas escolhidas no seletor do Android e o que já se sabe de cada arquivo. Tudo fica
 * só neste aparelho, separado por conta. O registro é um auxílio: se estiver ilegível ou incompleto, o arquivo volta a aparecer como
 * novo, e a comparação pelo conteúdo, feita na importação, continua evitando a cópia repetida.
 */
export interface DeviceFile {
  uri: string;
  name: string;
  /** Subpasta dentro da pasta escolhida; vazio na raiz. */
  path: string;
  /** 0 = o sistema não informou. */
  size: number;
  modified: number;
}
export interface SeenFile {
  size: number;
  modified: number;
  /** SHA-256 do arquivo original, quando já foi lido inteiro. */
  hash: string | null;
  bookId: string | null;
  /** "Não mostrar mais". */
  ignored?: boolean;
}
export interface DeviceFolder { uri: string; name: string }
export interface DeviceBooksState { folders: DeviceFolder[]; seen: Record<string, SeenFile> }

/** "removed": foi importado e depois removido da Biblioteca; não volta sozinho. */
export type DeviceFileStatus = "new" | "library" | "removed" | "ignored";
export interface DeviceCandidate extends DeviceFile { status: DeviceFileStatus; bookId: string | null }

export const MAX_DEVICE_FOLDERS = 50;
export const MAX_SEEN_FILES = 20000;

export function emptyDeviceBooks(): DeviceBooksState {
  return { folders: [], seen: Object.create(null) };
}

const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const text = (value: unknown, max: number): value is string => typeof value === "string" && value.length > 0 && value.length <= max;

export function parseDeviceBooks(raw: string | null | undefined): DeviceBooksState {
  const state = emptyDeviceBooks();
  try {
    const parsed = JSON.parse(raw ?? "") as { version?: unknown; folders?: unknown; seen?: unknown };
    if (parsed?.version !== 1) return state;
    for (const item of Array.isArray(parsed.folders) ? parsed.folders as DeviceFolder[] : []) {
      if (item && text(item.uri, 4000) && text(item.name, 500) && !state.folders.some(folder => folder.uri === item.uri)) state.folders.push({ uri: item.uri, name: item.name });
    }
    for (const [uri, item] of Object.entries(parsed.seen && typeof parsed.seen === "object" ? parsed.seen as Record<string, SeenFile> : {})) {
      if (!item || !count(item.size) || !count(item.modified)) continue;
      const hash = isSha256Hex(item.hash) ? item.hash : null, bookId = text(item.bookId, 200) ? item.bookId : null;
      if (bookId || item.ignored === true) state.seen[uri] = { size: item.size, modified: item.modified, hash, bookId, ...(item.ignored === true ? { ignored: true } : {}) };
    }
  } catch { /* Registro ilegível: recomeça vazio. */ }
  return state;
}

export function serializeDeviceBooks(state: DeviceBooksState): string {
  return JSON.stringify({ version: 1, folders: state.folders, seen: state.seen });
}

/** O mais recente fica no fim; acima do limite, sai o mais antigo. */
export function rememberDeviceFile(state: DeviceBooksState, uri: string, entry: SeenFile): DeviceBooksState {
  const seen: Record<string, SeenFile> = Object.create(null);
  for (const [key, value] of Object.entries(state.seen)) if (key !== uri) seen[key] = value;
  seen[uri] = entry;
  const keys = Object.keys(seen);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_SEEN_FILES))) delete seen[key];
  return { folders: state.folders, seen };
}

/** Mesmo endereço, tamanho e data: é o mesmo arquivo, sem precisar ler de novo. Sem tamanho ou data confiáveis, não dá para afirmar. */
export function seenUnchanged(file: DeviceFile, seen: SeenFile | undefined): seen is SeenFile {
  return !!seen && file.size > 0 && file.modified > 0 && seen.size === file.size && seen.modified === file.modified;
}

/** Arquivos iguais listados por duas pastas (uma dentro da outra) aparecem uma vez. */
export function uniqueDeviceFiles(files: DeviceFile[]): DeviceFile[] {
  const seen = new Set<string>();
  return files.filter(file => {
    const key = documentKey(file.uri);
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** O mesmo arquivo tem endereços diferentes conforme a pasta que deu acesso; a parte do documento é a mesma. */
export function documentKey(uri: string): string {
  const match = /^content:\/\/([^/]+)\/(?:tree\/[^/]+\/)?document\/(.+)$/.exec(uri);
  return match ? `${match[1]}/${match[2]}` : uri;
}

/** Mais novos primeiro; em empate, por nome. */
export function sortDeviceFiles<T extends DeviceFile>(files: T[]): T[] {
  return [...files].sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
}
