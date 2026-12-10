import AsyncStorage from "@react-native-async-storage/async-storage";
import { isReadingSessionRecord, MIN_SAVED_SESSION_SECONDS, ReadingSessionRecord } from "@/src/domain/reader/readingSession";

/** Sessões medidas (Fase 2), só neste aparelho e por conta: A e B nunca leem as sessões uma da outra. Entre aparelhos: `ReadingSessionSync`, ligado desde 03/12/2026. */
export const READING_SESSIONS_KEY_PREFIX = "@aldus/reading-sessions.v1:";
export const readingSessionsKey = (userId: string) => READING_SESSIONS_KEY_PREFIX + encodeURIComponent(userId);
export const MAX_STORED_READING_SESSIONS = 2000;

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class ReadingSessionCorruptError extends Error {
  constructor() { super("Histórico de sessões ilegível; preservado sem gravar por cima."); this.name = "ReadingSessionCorruptError"; }
}

/** Histórico guardado. `trimmedBefore`: início da sessão mais antiga que ficou, desde que o limite cortou sessões (B21). */
interface StoredHistory { sessions: ReadingSessionRecord[]; trimmedBefore: number | null }

function parseHistory(raw: string | null): StoredHistory {
  if (!raw) return { sessions: [], trimmedBefore: null };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new ReadingSessionCorruptError(); }
  const value = parsed as { version?: unknown; sessions?: unknown; trimmedBefore?: unknown };
  if (value?.version !== 1 || !Array.isArray(value.sessions)) throw new ReadingSessionCorruptError();
  const trimmedBefore = typeof value.trimmedBefore === "number" && Number.isFinite(value.trimmedBefore) ? value.trimmedBefore : null;
  return { sessions: value.sessions.filter(isReadingSessionRecord), trimmedBefore };
}
const parse = (raw: string | null) => parseHistory(raw).sessions;

/**
 * Guarda até o limite, das mais novas. Quando o limite corta sessões, registra desde quando o histórico vai (auditoria 08/12/2026,
 * B21): as telas dizem que as contas começam ali, em vez de as sessões antigas sumirem das estatísticas sem aviso.
 */
function serialize(sorted: ReadingSessionRecord[], previous: number | null): string {
  const kept = sorted.slice(-MAX_STORED_READING_SESSIONS);
  const cut = sorted.length > kept.length ? kept[0].startedAt : null;
  const trimmedBefore = cut === null ? previous : previous === null ? cut : Math.max(previous, cut);
  return JSON.stringify({ version: 1, sessions: kept, ...(trimmedBefore === null ? {} : { trimmedBefore }) });
}

/**
 * Grava por id (a mesma sessão é atualizada ao ir para segundo plano e ao sair do livro). Sessões com menos de
 * 10 s ativos não são gravadas. Histórico ilegível é preservado: a gravação falha em vez de apagar o que existe.
 * Gravações em fila, uma por vez.
 */
export class ReadingSessionStore {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  async list(userId: string): Promise<ReadingSessionRecord[]> {
    return parse(await this.storage.getItem(readingSessionsKey(userId)));
  }

  /** Desde quando as sessões guardadas contam, se o limite já cortou alguma; `null` quando o histórico está inteiro. */
  async historyStart(userId: string): Promise<number | null> {
    return parseHistory(await this.storage.getItem(readingSessionsKey(userId))).trimmedBefore;
  }

  /** Junta sessões vindas de outro aparelho: por id, vale a de maior tempo ativo. Mesma fila e mesmo limite de `save`. */
  merge(userId: string, records: readonly ReadingSessionRecord[]): Promise<void> {
    const run = this.queue.then(async () => {
      const key = readingSessionsKey(userId);
      const stored = parseHistory(await this.storage.getItem(key));
      const sessions = new Map(stored.sessions.map(item => [item.id, item]));
      for (const record of records) {
        const known = sessions.get(record.id);
        if (isReadingSessionRecord(record) && (!known || known.activeSeconds < record.activeSeconds)) sessions.set(record.id, record);
      }
      const sorted = [...sessions.values()].sort((a, b) => a.startedAt - b.startedAt);
      await this.storage.setItem(key, serialize(sorted, stored.trimmedBefore));
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  save(userId: string, record: ReadingSessionRecord): Promise<boolean> {
    const run = this.queue.then(async () => {
      if (!isReadingSessionRecord(record) || record.activeSeconds < MIN_SAVED_SESSION_SECONDS) return false;
      const key = readingSessionsKey(userId);
      const stored = parseHistory(await this.storage.getItem(key));
      const sessions = stored.sessions.filter(item => item.id !== record.id);
      sessions.push(record);
      sessions.sort((a, b) => a.startedAt - b.startedAt);
      await this.storage.setItem(key, serialize(sessions, stored.trimmedBefore));
      return true;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
