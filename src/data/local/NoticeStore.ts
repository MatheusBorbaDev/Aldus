import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanStoredNotices, type Notice } from "@/src/domain/notices/notices";

/** Central de avisos (A3, 10/12/2026): eventos de importação e o que já foi lido, por conta, no aparelho. Nada vai ao servidor. */
export const NOTICES_KEY_PREFIX = "@aldus/notices.v1:";
export const noticesKey = (userId: string) => NOTICES_KEY_PREFIX + encodeURIComponent(userId);

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
export interface StoredNotices { events: Notice[]; read: string[] }

export class NoticeStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  async get(userId: string): Promise<StoredNotices> {
    try {
      const raw = await this.storage.getItem(noticesKey(userId));
      return cleanStoredNotices(raw ? JSON.parse(raw) : null);
    } catch {
      return { events: [], read: [] };
    }
  }

  /** Sem armazenamento, a lista segue valendo nesta sessão. */
  async save(userId: string, value: StoredNotices): Promise<void> {
    try { await this.storage.setItem(noticesKey(userId), JSON.stringify(value)); } catch { /* fica só nesta sessão */ }
  }
}

export const noticeStore = new NoticeStore();
