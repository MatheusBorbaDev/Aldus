import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseReadingGoal, ReadingGoal } from "@/src/domain/reader/readingGoal";

/** Meta do ano (03/12/2026), por conta e neste aparelho: A e B nunca veem a meta uma da outra. */
export const READING_GOAL_KEY_PREFIX = "@aldus/reading-goal.v1:";
export const readingGoalKey = (userId: string) => READING_GOAL_KEY_PREFIX + encodeURIComponent(userId);

interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class ReadingGoalStore {
  constructor(private readonly storage: KeyValueStorage = AsyncStorage) {}

  /** Meta ilegível conta como "sem meta"; não há o que preservar além de um número. */
  async get(userId: string): Promise<ReadingGoal | null> {
    const raw = await this.storage.getItem(readingGoalKey(userId));
    if (!raw) return null;
    try { return parseReadingGoal(JSON.parse(raw)); } catch { return null; }
  }

  async set(userId: string, goal: ReadingGoal | null): Promise<void> {
    if (!goal) { await this.storage.removeItem(readingGoalKey(userId)); return; }
    const valid = parseReadingGoal(goal);
    if (!valid) throw new Error("A meta deve ser de 1 a 1000 livros.");
    await this.storage.setItem(readingGoalKey(userId), JSON.stringify(valid));
  }
}
