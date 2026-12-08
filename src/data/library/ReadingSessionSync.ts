import AsyncStorage from "@react-native-async-storage/async-storage";
import { ReadingSessionStore } from "@/src/data/local/ReadingSessionStore";
import { isReadingSessionRecord, ReadingSessionRecord } from "@/src/domain/reader/readingSession";
import { LibraryAccountScope, libraryAccountScope } from "./LibraryAccountScope";

/**
 * Diário entre aparelhos (30/11/2026), ligado em 03/12/2026 por decisão do dono (B2), com a Política 0.20 e a migração
 * `20261130120000_reading_sessions.sql` aplicada. Desligado (false), nada é enviado e o diário fica só neste aparelho.
 */
export const READING_SESSIONS_SYNC_ENABLED = true;

export interface ReadingSessionRemote {
  readingSessions(owner: string, sessions: ReadingSessionRecord[], after: number, signal: AbortSignal): Promise<{ sessions: unknown[]; cursor: number; more: boolean }>;
}
interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }
/** `sent`: tempo ativo já aceito de cada sessão. Perder este registro só reenvia as sessões, sem duplicar. */
interface SyncMark { cursor: number; sent: Record<string, number> }

const markKey = (userId: string) => `@aldus/reading-sessions-sync.v1:${encodeURIComponent(userId)}`;
const BATCH = 200;
const MAX_ROUNDS = 200;

/** Uma sessão só cresce: vale a de maior tempo ativo, em qualquer ordem. Não há conflito nem exclusão. */
export class ReadingSessionSync {
  constructor(private readonly store: ReadingSessionStore, private readonly remote: ReadingSessionRemote,
    private readonly storage: KeyValueStorage = AsyncStorage, private readonly scope: LibraryAccountScope = libraryAccountScope) {}

  async sync(signal: AbortSignal = new AbortController().signal): Promise<void> {
    const run = this.scope.capture(), owner = run.userId;
    if (!owner) return;
    const mark = parseMark(await this.storage.getItem(markKey(owner)));
    const local = await this.store.list(owner); run.check();
    const unsent = local.filter(item => mark.sent[item.id] !== item.activeSeconds);
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const batch = unsent.splice(0, BATCH);
      const answer = await this.remote.readingSessions(owner, batch, mark.cursor, signal); run.check();
      if (!answer || !Array.isArray(answer.sessions) || !Number.isSafeInteger(answer.cursor) || answer.cursor < mark.cursor || !answer.sessions.every(isReadingSessionRecord)) {
        throw new Error("Resposta de sincronização do diário inválida.");
      }
      // O cursor só avança depois que as sessões recebidas estão gravadas.
      if (answer.sessions.length) await this.store.merge(owner, answer.sessions as ReadingSessionRecord[]);
      run.check();
      mark.cursor = answer.cursor;
      for (const item of [...batch, ...answer.sessions as ReadingSessionRecord[]]) mark.sent[item.id] = Math.max(mark.sent[item.id] ?? 0, item.activeSeconds);
      await this.storage.setItem(markKey(owner), JSON.stringify(mark)); run.check();
      if (!unsent.length && !answer.more) return;
    }
    throw new Error("O diário tem sessões demais para esta sincronização. Tente de novo.");
  }
}

function parseMark(raw: string | null): SyncMark {
  try {
    const value = JSON.parse(raw ?? "") as SyncMark;
    if (Number.isSafeInteger(value.cursor) && value.cursor >= 0 && value.sent && typeof value.sent === "object" && !Array.isArray(value.sent)) return { cursor: value.cursor, sent: { ...value.sent } };
  } catch { /* Sem registro legível: recomeça do zero, sem perda nem duplicação. */ }
  return { cursor: 0, sent: {} };
}
