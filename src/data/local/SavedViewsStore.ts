import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanViews, type SavedView } from "@/src/domain/views/savedViews";

/**
 * Vistas salvas (B1, 11/12/2026): por tela e por conta, no aparelho (sem conta: "local"). Nada vai ao servidor; funciona offline.
 * Gravar falha → a lista nova segue valendo nesta sessão e quem chama avisa.
 */
export type SavedViewsScreen = "library" | "annotations" | "admin-accounts";
export const SAVED_VIEWS_KEY_PREFIX = "@aldus/saved-views.v1:";
export const savedViewsKey = (screen: SavedViewsScreen, owner: string | null) => `${SAVED_VIEWS_KEY_PREFIX}${screen}:${encodeURIComponent(owner ?? "local")}`;

interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

export class SavedViewsStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  async get<F>(screen: SavedViewsScreen, owner: string | null, parse: (filters: unknown) => F | null): Promise<SavedView<F>[]> {
    try {
      const raw = await this.storage.getItem(savedViewsKey(screen, owner));
      return cleanViews(raw ? JSON.parse(raw) : [], parse);
    } catch {
      return [];
    }
  }

  async set<F>(screen: SavedViewsScreen, owner: string | null, views: readonly SavedView<F>[]): Promise<void> {
    await this.storage.setItem(savedViewsKey(screen, owner), JSON.stringify(views));
  }
}

export const savedViewsStore = new SavedViewsStore();
