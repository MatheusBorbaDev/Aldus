export const libraryEntityKinds = ['book','progress','bookmark','highlight','organization','pdf_position'] as const;
export type LibraryEntityKind = typeof libraryEntityKinds[number];
export interface RemoteLibraryRow {
  user_id: string; kind: LibraryEntityKind; id: string; book_id: string;
  payload: Record<string, any>; revision: number; updated_at: string; deleted_at: string | null;
}
export interface LibrarySyncEntry {
  key: string; kind: LibraryEntityKind; id: string; bookId: string;
  payload: Record<string, any>; deleted: boolean; dirty: boolean; ready: boolean;
  operationId: string; baseRevision: number;
  shadow?: RemoteLibraryRow;
  /** Preserve rejected local intent; never silently destroy concurrent edits. */
  conflict?: SyncConflict;
  /** Other set-aside versions, still waiting for their own decision. */
  earlier?: SyncConflict[];
  /** A more advanced position arrived and the book has not been opened since (positions only). */
  unseen?: boolean;
}
export interface SyncConflict { payload: Record<string, any>; deleted: boolean }
/** Sets one more version aside without dropping the ones already kept; identical versions are kept once. */
export function keepConflict(entry: Pick<LibrarySyncEntry, 'conflict' | 'earlier'>, version: SyncConflict): Pick<LibrarySyncEntry, 'conflict' | 'earlier'> {
  const all = [version, ...(entry.conflict ? [entry.conflict] : []), ...(entry.earlier ?? [])];
  const unique = all.filter((item, index) => all.findIndex(other => other.deleted === item.deleted && equalSyncPayload(other.payload, item.payload)) === index);
  return unique.length > 1 ? { conflict: unique[0], earlier: unique.slice(1) } : { conflict: unique[0] };
}
/** The decided version leaves; the next one set aside, if any, takes its place. */
export function nextConflict(entry: Pick<LibrarySyncEntry, 'earlier'>): Pick<LibrarySyncEntry, 'conflict' | 'earlier'> {
  const [conflict, ...earlier] = entry.earlier ?? [];
  return conflict ? { conflict, ...(earlier.length ? { earlier } : {}) } : {};
}
export interface LibrarySyncState { id: string; entries: Record<string, LibrarySyncEntry>; lastSync: number | null;
  quotaBlocks?: Record<string, import('../saas/quota').QuotaBlock>;
  /**
   * Highest revision of a pull this device finished (audit 08/12, G3): the next pull asks only for what came after it. Present only once a
   * pull ran with this device's copy written before the journal; until then every pulled row is applied again, as before.
   */
  pullCursor?: number;
}
export interface LibrarySyncPersistence {
  read(owner: string): Promise<LibrarySyncState>;
  mutate(owner: string, change: (state: LibrarySyncState) => void): Promise<void>;
}
export interface LibraryRemoteAdapter {
  quota?(owner: string, signal: AbortSignal): Promise<import('../saas/quota').QuotaSnapshot>;
  /** Rows with a revision above `after` (0: the whole library), in revision order. */
  pull(owner: string, signal: AbortSignal, after?: number): Promise<RemoteLibraryRow[]>;
  apply(owner: string, entry: LibrarySyncEntry, signal: AbortSignal): Promise<{ accepted: boolean; row: RemoteLibraryRow }>;
}
export const syncKey = (kind: LibraryEntityKind, id: string) => `${kind}:${id}`;
export function equalSyncPayload(a: Record<string, any>, b: Record<string, any>) {
  const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
/**
 * Livro cujas duas versões só diferem na data em que entrou na biblioteca (22/12/2026, pedido do dono: cada aparelho registrava a própria
 * data e isso virava escolha pendente sem nada a decidir). Devolve a versão da conta com a data mais antiga, ou null se há outra diferença.
 */
export function mergeAddedDateOnly(kind: LibraryEntityKind, account: SyncConflict, device: SyncConflict): Record<string, any> | null {
  if (kind !== 'book' || account.deleted || device.deleted) return null;
  const { addedDate: here, ...restAccount } = account.payload ?? {}, { addedDate: there, ...restDevice } = device.payload ?? {};
  if (!Number.isFinite(here) || !Number.isFinite(there) || here === there || !equalSyncPayload(restAccount, restDevice)) return null;
  return { ...account.payload, addedDate: Math.min(here, there) };
}
export function emptySyncState(owner: string): LibrarySyncState { return { id: owner, entries: {}, lastSync: null }; }
export function validateRemoteRow(row: RemoteLibraryRow, owner: string): void {
  const validId=(value:unknown)=>typeof value==='string' && value.length>0 && value.length<=200 && !/[\\/\u0000-\u001f]/.test(value) && !['.','..','__proto__','constructor','prototype'].includes(value);
  if (!row || row.user_id !== owner || !libraryEntityKinds.includes(row.kind) || !validId(row.id) || !validId(row.book_id)
    || !Number.isSafeInteger(row.revision) || row.revision < 1 || !row.payload || typeof row.payload !== 'object'
    || Array.isArray(row.payload) || (row.kind === 'book' && row.id !== row.book_id)
    || typeof row.updated_at!=='string' || !Number.isFinite(Date.parse(row.updated_at))
    || (row.deleted_at!==null && (typeof row.deleted_at!=='string' || !Number.isFinite(Date.parse(row.deleted_at))))) throw new Error('Resposta de sincronização inválida.');
  const inspect=(value:any,depth=0):void=>{if(depth>20)throw new Error('Resposta de sincronização inválida.');if(value && typeof value==='object')for(const key of Object.keys(value)){if(['__proto__','constructor','prototype'].includes(key))throw new Error('Resposta de sincronização inválida.');inspect(value[key],depth+1);}};
  if(JSON.stringify(row.payload).length>256*1024)throw new Error('Resposta de sincronização inválida.');inspect(row.payload);
}
