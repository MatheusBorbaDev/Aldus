import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanPins, togglePinnedPlace } from "@/src/domain/navigation/workspacePlaces";

/** Telas fixadas na barra lateral do PC (A4, 10/12/2026): só ids de destinos, por conta, no aparelho. Nada vai ao servidor. */
export const PINNED_PLACES_KEY_PREFIX = "@aldus/pinned-places.v1:";
export const pinnedPlacesKey = (userId: string) => PINNED_PLACES_KEY_PREFIX + encodeURIComponent(userId);

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class PinnedPlacesStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  async get(userId: string): Promise<string[]> {
    try {
      const raw = await this.storage.getItem(pinnedPlacesKey(userId));
      return cleanPins(raw ? JSON.parse(raw) : []);
    } catch {
      return [];
    }
  }

  /** Devolve a nova lista; se a gravação falhar, ela segue valendo nesta sessão. */
  async toggle(userId: string, current: readonly string[], id: string): Promise<string[]> {
    const next = togglePinnedPlace(current, id);
    try { await this.storage.setItem(pinnedPlacesKey(userId), JSON.stringify(next)); } catch { /* sem armazenamento: fica só nesta sessão */ }
    return next;
  }
}

export const pinnedPlacesStore = new PinnedPlacesStore();
