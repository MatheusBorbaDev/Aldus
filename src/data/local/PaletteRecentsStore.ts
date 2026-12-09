import AsyncStorage from "@react-native-async-storage/async-storage";
import { PALETTE_DESTINATIONS, PALETTE_RECENT_LIMIT, rememberRecent } from "@/src/domain/navigation/commandPalette";

/** Recentes da paleta de comandos (A1, 09/12/2026): só ids de destinos, por conta, no aparelho. Nada vai ao servidor. */
export const PALETTE_RECENTS_KEY_PREFIX = "@aldus/palette-recents.v1:";
export const paletteRecentsKey = (userId: string) => PALETTE_RECENTS_KEY_PREFIX + encodeURIComponent(userId);

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class PaletteRecentsStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  /** Lixo, versão antiga ou id que deixou de existir viram lista vazia ou são descartados; nunca quebra a paleta. */
  async get(userId: string): Promise<string[]> {
    try {
      const raw = await this.storage.getItem(paletteRecentsKey(userId));
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      const known = new Set(PALETTE_DESTINATIONS.map(destination => destination.id));
      return [...new Set(parsed.filter((id): id is string => typeof id === "string" && known.has(id)))].slice(0, PALETTE_RECENT_LIMIT);
    } catch {
      return [];
    }
  }

  /** Devolve a nova lista; se a gravação falhar, a lista em memória segue valendo nesta sessão. */
  async remember(userId: string, current: readonly string[], id: string): Promise<string[]> {
    const next = rememberRecent(current, id);
    try { await this.storage.setItem(paletteRecentsKey(userId), JSON.stringify(next)); } catch { /* sem armazenamento: fica só nesta sessão */ }
    return next;
  }
}

export const paletteRecentsStore = new PaletteRecentsStore();
