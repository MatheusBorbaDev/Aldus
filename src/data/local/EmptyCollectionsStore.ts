import AsyncStorage from "@react-native-async-storage/async-storage";
import { LibraryAccountScope, libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { cleanCollectionName } from "@/src/domain/library/collections";

interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

const keyFor = (userId: string) => `@aldus/empty-collections.v1:${encodeURIComponent(userId)}`;
const MAX_NAMES = 200;

/**
 * Nomes das coleções vazias desta conta, só neste aparelho (30/11/2026). Uma coleção passa a sincronizar quando recebe o primeiro livro.
 */
export class EmptyCollectionsStore {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: KeyValueStorage = AsyncStorage, private readonly scope: LibraryAccountScope = libraryAccountScope) {}

  async list(): Promise<string[]> {
    const run = this.scope.capture();
    await this.queue.catch(() => undefined);
    const names = run.userId ? await this.read(run.userId) : [];
    run.check();
    return names;
  }

  /** `add` guarda um nome vazio; `remove` esquece (a coleção ganhou livros, mudou de nome ou foi excluída). */
  change(change: { add?: string; remove?: string[] }): Promise<void> {
    const run = this.scope.capture();
    const job = this.queue.catch(() => undefined).then(async () => {
      run.check();
      if (!run.userId) return;
      const before = await this.read(run.userId);
      const removed = new Set(change.remove ?? []);
      const names = before.filter(name => !removed.has(name));
      if (change.add !== undefined) {
        const added = cleanCollectionName(change.add);
        if (!names.includes(added)) names.push(added);
      }
      if (names.length > MAX_NAMES) throw new Error(`O limite é de ${MAX_NAMES} coleções vazias. Adicione livros a uma delas ou exclua alguma.`);
      run.check();
      if (JSON.stringify(names) !== JSON.stringify(before)) await this.storage.setItem(keyFor(run.userId), JSON.stringify(names));
    });
    this.queue = job;
    return job;
  }

  private async read(userId: string): Promise<string[]> {
    const raw = await this.storage.getItem(keyFor(userId));
    try {
      const names: unknown = JSON.parse(raw ?? "[]");
      return Array.isArray(names) ? [...new Set(names.filter((name): name is string => typeof name === "string" && !!name.trim() && name.length <= 120))] : [];
    } catch { return []; }
  }
}
