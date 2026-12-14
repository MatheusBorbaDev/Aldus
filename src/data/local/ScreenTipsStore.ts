import AsyncStorage from "@react-native-async-storage/async-storage";

/** Chave neste aparelho (prefixo legado `@kindle/` preservado). */
export const FIRST_STEPS_KEY = "@kindle/first-steps-seen.v1";
export const tipsKey = (screen: string) => `@aldus/screen-tips.v1:${screen}`;

interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> }

/** Dicas já dispensadas, por aparelho (C4, 14/12/2026). As abas ficam montadas: quem mostra dicas é avisado quando elas voltam. */
export class ScreenTipsStore {
  private readonly listeners = new Set<() => void>();
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}
  /** Se a leitura falhar, vale como já vista: melhor não insistir do que repetir a cada abertura. */
  async pending(key: string): Promise<boolean> { try { return await this.storage.getItem(key) === null; } catch { return false; } }
  async dismiss(key: string): Promise<void> { try { await this.storage.setItem(key, String(Date.now())); } catch { /* aparece de novo na próxima abertura */ } }
  /** Rejeita se não conseguir apagar: a tela diz que não deu. */
  async reset(keys: readonly string[]): Promise<void> { for (const key of keys) await this.storage.removeItem(key); for (const listener of [...this.listeners]) listener(); }
  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
}
export const screenTipsStore = new ScreenTipsStore();
