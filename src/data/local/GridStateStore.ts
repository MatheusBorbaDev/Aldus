import AsyncStorage from "@react-native-async-storage/async-storage";

/** Colunas, densidade e ordem da grade (B2, 14/12/2026): por tela e por conta, no aparelho. Nada vai ao servidor. */
export type GridScreen = "annotations" | "admin-accounts";
export const gridStateKey = (screen: GridScreen, owner: string | null) => `@aldus/grid.v1:${screen}:${encodeURIComponent(owner ?? "local")}`;

interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

export class GridStateStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}
  /** Nunca rejeita: ilegível vale como nada guardado. */
  async get(screen: GridScreen, owner: string | null): Promise<unknown> {
    try { const raw = await this.storage.getItem(gridStateKey(screen, owner)); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }
  async set(screen: GridScreen, owner: string | null, state: unknown): Promise<void> {
    await this.storage.setItem(gridStateKey(screen, owner), JSON.stringify(state));
  }
}
export const gridStateStore = new GridStateStore();
