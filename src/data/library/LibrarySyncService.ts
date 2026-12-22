import { QuotaSnapshot, isQuotaError, quotaSignature } from '@/src/domain/saas/quota';
import { newLibraryId } from '@/src/domain/entities/libraryId';
import { LibraryAccountScope, libraryAccountScope } from './LibraryAccountScope';
import { equalSyncPayload, keepConflict, LibraryEntityKind, mergeAddedDateOnly, LibraryRemoteAdapter, LibrarySyncEntry, LibrarySyncPersistence, LibrarySyncState, nextConflict, RemoteLibraryRow, syncKey, validateRemoteRow } from '@/src/domain/types/librarySync';
import { holdsLocalPosition, holdsRemotePosition, isPositionKind, positionRetreats } from '@/src/domain/library/syncPosition';
import { failureMessage } from "@/src/domain/errors/failure";

/** Books first (tombstones), then PDF positions, which decide for the book's plain progress. */
const rank=(kind: LibraryEntityKind)=>kind==='book'?0:kind==='pdf_position'?1:2;
/** PDF position and progress are one decision for the person. */
export function pendingDecisions(state: LibrarySyncState): LibrarySyncEntry[] {
  return Object.values(state.entries).filter(e=>e.conflict && !(e.kind==='progress' && state.entries[syncKey('pdf_position',e.bookId)]?.conflict));
}

/** The journal already decides this item for recovery: an edit to send, a decision waiting, or a removal. */
const seedSettled=(old: LibrarySyncEntry, force: boolean)=>(!force && old.dirty) || !!old.conflict || old.deleted || !!old.shadow?.deleted_at;
/**
 * Recovery (`seed`) has nothing to do with this local item. Writing anyway rewrote the whole journal once per item, the square of the
 * library on every sync (audit 08/12, G2). Positions held for a decision still go through `changeNow`, which keeps them aside.
 */
export function seedSkips(state: LibrarySyncState, kind: LibraryEntityKind, id: string, payload: Record<string, any>, deleted = false, force = false): boolean {
  const old=state.entries[syncKey(kind,id)];if(!old)return false;
  if(seedSettled(old,force))return true;
  return old.ready && old.deleted===deleted && equalSyncPayload(old.payload,payload) && !(isPositionKind(kind) && holdsLocalPosition(state,old,payload));
}

/** Rows of a pull per write of the journal: each chunk reads and writes the whole journal once. */
const PULL_CHUNK=50;
/** A whole pull now and then: rows committed out of revision order can fall behind the cursor. */
const FULL_PULL_EVERY=6*60*60*1000;
/** One remote row into the journal (`state` changes in place). Returns what this device's copy must receive, if anything. */
function receiveInto(state: LibrarySyncState, row: RemoteLibraryRow, operationId?: string, accepted?: boolean): LibrarySyncEntry | undefined {
  const key=syncKey(row.kind,row.id),old=state.entries[key];
  if(old?.shadow && old.shadow.revision>row.revision)return;
  if(old?.dirty && operationId && old.operationId!==operationId) {
    // Edited again while the request was on its way. Only an accepted write moves the base forward: after a refusal, adopting
    // the other device's revision would let the newer edit overwrite it unseen. The next push is refused and becomes a decision.
    if(accepted!==false){old.shadow=row;old.baseRevision=row.revision;}
    return;
  }
  if(old?.dirty && !operationId && !row.deleted_at)return;
  const rejected=accepted===false && !!old?.dirty;
  const common={key,kind:row.kind,id:row.id,bookId:row.book_id,payload:row.payload,deleted:!!row.deleted_at,dirty:false,ready:true,operationId:newLibraryId(),baseRevision:row.revision,shadow:row};
  if(old && isPositionKind(row.kind) && !row.deleted_at && accepted!==true) {
    const known=old.shadow?.revision===row.revision;
    if(known && old.conflict)return;
    if((rejected || !known) && holdsRemotePosition(state,old,row.payload,rejected)) {
      // Nothing is written to this device: it stays where it was and the account's position waits for the choice.
      state.entries[key]={...common,conflict:{payload:old.conflict?.payload??old.payload,deleted:false}};
      return;
    }
    const here=old.conflict?.payload??old.payload;
    const next:LibrarySyncEntry={...common,...((known?old.unseen:old.unseen||positionRetreats(row.kind,row.payload,here))?{unseen:true}:{})};
    state.entries[key]=next;return next;
  }
  let kept:Pick<LibrarySyncEntry,'conflict'|'earlier'>=old?.conflict?{conflict:old.conflict,...(old.earlier?{earlier:old.earlier}:{})}:{};
  // Removed on another device while edited here: the edit was never sent, so it must be kept for a decision too.
  const removedWhileEdited=!!row.deleted_at && accepted!==true && !!old?.dirty && (row.kind==='bookmark'||row.kind==='highlight');
  if(old && (rejected || removedWhileEdited) && !(old.deleted===!!row.deleted_at && (old.deleted || equalSyncPayload(old.payload,row.payload))))kept=keepConflict(old,{payload:old.payload,deleted:old.deleted});
  const next:LibrarySyncEntry={...common,...kept};
  // Only the date the book entered the library differs: nothing to ask. The oldest date stays; if it is this device's, it goes back up.
  const merged=next.conflict&&!next.earlier?mergeAddedDateOnly(row.kind,{payload:row.payload,deleted:!!row.deleted_at},next.conflict):null;
  if(merged){delete next.conflict;if(!equalSyncPayload(merged,row.payload))Object.assign(next,{payload:merged,dirty:true,ready:true,operationId:newLibraryId()});}
  state.entries[key]=next;
  if(state.quotaBlocks){
    delete state.quotaBlocks[key];
    if(row.kind==='book' && (row.deleted_at || row.payload.remotePath))delete state.quotaBlocks['file:'+row.id];
  }
  if(row.kind==='book'&&row.deleted_at)for(const e of Object.values(state.entries))if(e.bookId===row.id&&e.kind!=='book'){if(e.dirty)Object.assign(e,keepConflict(e,{payload:e.payload,deleted:e.deleted}));e.dirty=false;}
  return next;
}

export interface LibrarySyncStatus { running: boolean; pending: number; conflicts: number; lastSync: number | null; error: string | null; }
export class LibrarySyncService {
  quota: QuotaSnapshot | null = null;
  private quotaKey = 'unavailable';
  private active: { owner: string; controller: AbortController; promise: Promise<void> } | null = null;
  private listeners = new Set<() => void>();
  /** When each account last had a whole pull in this app session (see FULL_PULL_EVERY). */
  private fullPulls = new Map<string, number>();
  private localQueue: Promise<unknown> = Promise.resolve();
  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const job=this.localQueue.catch(()=>undefined).then(operation);this.localQueue=job;return job;
  }
  status: LibrarySyncStatus = { running: false, pending: 0, conflicts: 0, lastSync: null, error: null };
  constructor(private readonly persistence: LibrarySyncPersistence, private remote: LibraryRemoteAdapter,
    private applyLocal: (owner: string, entry: LibrarySyncEntry) => Promise<void>, private scope: LibraryAccountScope = libraryAccountScope) {
    scope.subscribe(() => { this.active?.controller.abort(); this.quota=null; this.quotaKey='unavailable'; this.status = { running: false, pending: 0, conflicts: 0, lastSync: null, error: null }; this.emit(); });
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  async snapshot() { const run=this.scope.capture();if(!run.userId)return null;const state=await this.persistence.read(run.userId);run.check();return state; }
  private emit() { for (const listener of this.listeners) listener(); }
  async refreshStatus() {
    const run = this.scope.capture();
    if (!run.userId) return;
    const state = await this.persistence.read(run.userId); run.check();
    this.status = { ...this.status, pending: Object.values(state.entries).filter(e => e.dirty).length,
      conflicts: pendingDecisions(state).length, lastSync: state.lastSync };
    this.emit();
  }
  /** Write ahead of local mutation. Unfinished writes replay locally before any remote push. */
  async change(kind: LibraryEntityKind, id: string, bookId: string, payload: Record<string, any>, deleted: boolean, write: () => Promise<void>) {
    const run=this.scope.capture();
    return this.exclusive(()=>{run.check();return this.changeNow(kind,id,bookId,payload,deleted,write);});
  }
  private async changeNow(kind: LibraryEntityKind, id: string, bookId: string, payload: Record<string, any>, deleted: boolean, write: () => Promise<void>, decided = false) {
    const run = this.scope.capture(); if (!run.userId) throw new Error('Entre na sua conta.');
    const owner = run.userId, key = syncKey(kind,id), operationId = newLibraryId();
    let unchanged = false;
    const position = isPositionKind(kind);
    let prior: LibrarySyncEntry | undefined;
    await this.persistence.mutate(owner, state => {
      const old = state.entries[key];
      prior=old ? JSON.parse(JSON.stringify(old)) : undefined;
      if (position && old && !deleted && !decided && !old.shadow?.deleted_at && holdsLocalPosition(state,old,payload)) {
        // This device keeps reading where it is; the account keeps its position until the person chooses.
        old.conflict={payload,deleted:false};unchanged=true;return;
      }
      if (!decided && old?.ready && !(position && old.conflict) && old.deleted === deleted && equalSyncPayload(old.payload,payload)) { unchanged = true; return; }
      if (old?.shadow?.deleted_at) throw new Error('Item removido da biblioteca da conta. Importe novamente para criar outra identidade.');
      // A new edit never discards a version waiting for a decision (positions hold a single one, handled above).
      const kept=position||!old?.conflict?{}:decided?nextConflict(old):{conflict:old.conflict,...(old.earlier?{earlier:old.earlier}:{})};
      state.entries[key] = { key,kind,id,bookId,payload,deleted,dirty:true,ready:false,operationId,baseRevision:old?.shadow?.revision??0,shadow:old?.shadow,...kept };
    }); run.check();
    try { await write(); }
    catch(error) {
      if((error as {code?:string})?.code==='LOCAL_REVISION_CONFLICT')await this.persistence.mutate(owner,state=>{
        if(state.entries[key]?.operationId===operationId) { if(prior)state.entries[key]=prior;else delete state.entries[key]; }
      });
      throw error;
    }
    run.check();
    if (!unchanged) await this.persistence.mutate(owner, state => { if (state.entries[key]?.operationId === operationId) state.entries[key].ready = true; });
    await this.refreshStatus();
  }
  async remember(kind: LibraryEntityKind, id: string, bookId: string, payload: Record<string, any>, deleted: boolean) {
    const run=this.scope.capture(); if(!run.userId) return;
    const previous=(await this.persistence.read(run.userId)).entries[syncKey(kind,id)]; run.check();
    if(previous && previous.deleted===deleted && equalSyncPayload(previous.payload,payload)) return;
    if(previous?.shadow?.deleted_at || previous?.conflict) return;
    await this.change(kind,id,bookId,payload,deleted,async()=>undefined);
  }
  async seed(kind: LibraryEntityKind, id: string, bookId: string, read: () => Promise<Record<string, any>>, deleted = false, force = false) {
    const run=this.scope.capture();if(!run.userId)return;
    return this.exclusive(async()=>{
      run.check();const state=await this.persistence.read(run.userId!),old=state.entries[syncKey(kind,id)];run.check();
      if(old && seedSettled(old,force))return;
      const payload=await read();run.check();
      if(seedSkips(state,kind,id,payload,deleted,force))return;
      await this.changeNow(kind,id,bookId,payload,deleted,async()=>undefined);
    });
  }
  async batch<T>(kind: LibraryEntityKind, prepare: () => Promise<Array<{id:string;bookId:string;payload:Record<string,any>}>>, write: () => Promise<T>): Promise<T> {
    const run=this.scope.capture();if(!run.userId)throw new Error('Entre na sua conta.');
    return this.exclusive(async()=>{
      run.check();const entries=await prepare();run.check();const operations=new Map<string,string>();
      const prior=new Map<string,LibrarySyncEntry|undefined>();
      await this.persistence.mutate(run.userId!,state=>{
        for(const item of entries) {
          const key=syncKey(kind,item.id),old=state.entries[key];
          if(old?.shadow?.deleted_at)throw new Error('Item removido da biblioteca.');
          if(old?.ready&&!old.deleted&&equalSyncPayload(old.payload,item.payload))continue;
          prior.set(key,old?JSON.parse(JSON.stringify(old)):undefined);
          const operationId=newLibraryId();operations.set(key,operationId);
          state.entries[key]={key,kind,id:item.id,bookId:item.bookId,payload:item.payload,deleted:false,dirty:true,ready:false,operationId,baseRevision:old?.shadow?.revision??0,shadow:old?.shadow,...(old?.conflict?{conflict:old.conflict,...(old.earlier?{earlier:old.earlier}:{})}:{})};
        }
      });
      let result:T;
      try {
        try {run.check();}catch {throw Object.assign(new Error('A conta mudou. Reabra a operação.'),{code:'LOCAL_MUTATION_CANCELLED'});}
        result=await write();
      }
      catch(error) {
        // These errors guarantee that the atomic local write did not commit.
        // Unknown I/O errors retain the write-ahead intent for normal recovery.
        if(['LOCAL_REVISION_CONFLICT','LOCAL_MUTATION_CANCELLED'].includes((error as {code?:string})?.code??''))await this.persistence.mutate(run.userId!,state=>{
          for(const [key,operationId] of operations)if(state.entries[key]?.operationId===operationId){
            const old=prior.get(key);if(old)state.entries[key]=old;else delete state.entries[key];
          }
        });
        throw error;
      }
      run.check();
      await this.persistence.mutate(run.userId!,state=>{for(const [key,operationId] of operations)if(state.entries[key]?.operationId===operationId)state.entries[key].ready=true;});
      await this.refreshStatus();return result;
    });
  }
  async quotaBlock(key: string, snapshot?: LibrarySyncState | null): Promise<string | null> {
    return this.quotaBlockMessage(key,snapshot===undefined?await this.snapshot():snapshot);
  }
  quotaBlockMessage(key: string, state: LibrarySyncState | null): string | null {
    const block=state?.quotaBlocks?.[key];
    return block && (this.quotaKey==='unavailable' || block.signature===this.quotaKey) ? block.message : null;
  }
  async blockQuota(key: string, message: string) {
    const run=this.scope.capture();if(!run.userId)return;
    await this.persistence.mutate(run.userId,s=>{(s.quotaBlocks??={})[key]={signature:this.quotaKey,message};});run.check();
  }
  async retryQuota() {
    const run=this.scope.capture();if(!run.userId)return;
    await this.persistence.mutate(run.userId,s=>{s.quotaBlocks={};});run.check();
  }
  sync(): Promise<void> {
    const owner = this.scope.userId;
    if (!owner) return Promise.resolve();
    if (this.active?.owner === owner && !this.active.controller.signal.aborted) return this.active.promise;
    this.active?.controller.abort();
    const controller = new AbortController();
    const promise = this.run(owner,controller.signal);
    this.active = { owner,controller,promise };
    void promise.finally(() => { if (this.active?.promise===promise) this.active=null; }).catch(()=>undefined);
    return promise;
  }
  cancel() {
    this.active?.controller.abort();
    this.status = { ...this.status, running: false };
    this.emit();
  }
  private async run(owner: string, signal: AbortSignal) {
    const run = this.scope.capture();
    const check=()=>{run.check();if(signal.aborted)throw new Error('Sincronização cancelada.');};
    this.status={...this.status,running:true,error:null};this.emit();
    try {
      // Choices saved before the rule of 22/12/2026 where only the date the book entered the library differs: settled the same way.
      const settled:LibrarySyncEntry[]=[];
      await this.exclusive(()=>{check();return this.persistence.mutate(owner,state=>{for(const e of Object.values(state.entries)){
        if(!e.conflict||e.earlier||e.dirty||!e.shadow)continue;
        const merged=mergeAddedDateOnly(e.kind,{payload:e.shadow.payload,deleted:!!e.shadow.deleted_at},e.conflict);if(!merged)continue;
        delete e.conflict;
        if(equalSyncPayload(merged,e.shadow.payload)){e.payload=e.shadow.payload;settled.push(JSON.parse(JSON.stringify(e)));}
        else Object.assign(e,{payload:merged,dirty:true,ready:false,operationId:newLibraryId(),baseRevision:e.shadow.revision});
      }});});check();
      for(const entry of settled){await this.exclusive(async()=>{check();await this.applyLocal(owner,entry);});check();}
      const unfinished=Object.values((await this.persistence.read(owner)).entries).filter(e=>e.dirty&&!e.ready);
      for(const entry of unfinished) { await this.exclusive(async()=>{check();const current=(await this.persistence.read(owner)).entries[entry.key];if(current?.operationId!==entry.operationId||current.ready)return;await this.applyLocal(owner,entry); check(); await this.persistence.mutate(owner,s=>{if(s.entries[entry.key]?.operationId===entry.operationId)s.entries[entry.key].ready=true;});}); }
      check();
      if(this.remote.quota){
        try {const quota=await this.remote.quota(owner,signal);check();this.quota=quota;this.quotaKey=quotaSignature(quota);}
        catch(error){
          check();this.quota=null;this.quotaKey='unavailable';
          // Progressive backend rollout: existing metadata still uses the established RPC.
          // File uploads independently require reservations and fail closed.
          if((error as {code?:string})?.code!=='contract')throw error;
          this.status={...this.status,error:'Medição de cotas ainda indisponível no servidor. Novos arquivos aguardam a implantação; dados existentes continuam sincronizando.'};
        }
      }
      // Pull first to learn parent tombstones; dirty edits are preserved until CAS resolves them. Only what came after the last finished
      // pull is asked for; the whole library once per session and account, every FULL_PULL_EVERY, and until a pull ran in the new order.
      const stored=(await this.persistence.read(owner)).pullCursor;check();
      const lastFull=this.fullPulls.get(owner),full=stored===undefined||lastFull===undefined||Date.now()-lastFull>=FULL_PULL_EVERY;
      let cursor=full?0:stored??0;
      const initialRows=await this.remote.pull(owner,signal,cursor);check();
      cursor=await this.receivePulled(owner,initialRows,cursor,check);
      const pending=Object.values((await this.persistence.read(owner)).entries).filter(e=>e.dirty&&e.ready).sort((a,b)=>rank(a.kind)-rank(b.kind));
      for(const snapshot of pending) {
        check(); const currentState=await this.persistence.read(owner),current=currentState.entries[snapshot.key];check();
        if(!current?.dirty||!current.ready)continue;
        if(!current.deleted && await this.quotaBlock(current.key,currentState))continue;
        if(current.kind!=='book'){
          const parent=currentState.entries[syncKey('book',current.bookId)];
          if(parent?.dirty && !parent.shadow && await this.quotaBlock(parent.key,currentState))continue;
        }
        try {
          const answer=await this.remote.apply(owner,current,signal);check();validateRemoteRow(answer.row,owner);
          await this.receive(owner,answer.row,current.operationId,answer.accepted);check();
        } catch(error) {
          check();if(!isQuotaError(error))throw error;
          await this.blockQuota(current.key,error.message);
          this.status={...this.status,error:error.message};
        }
      }
      const rows=await this.remote.pull(owner,signal,cursor);check();
      cursor=await this.receivePulled(owner,rows,cursor,check);
      await this.persistence.mutate(owner,s=>{s.lastSync=Date.now();s.pullCursor=Math.max(s.pullCursor??0,cursor);});check();
      if(full)this.fullPulls.set(owner,Date.now());
      const blocks=(await this.persistence.read(owner)).quotaBlocks??{};check();
      const blocked=Object.values(blocks).find(b=>this.quotaKey==='unavailable'||b.signature===this.quotaKey);
      if(blocked)this.status={...this.status,error:blocked.message};
    } catch(error) {
      if(this.scope.userId===owner && !signal.aborted) this.status={...this.status,error:failureMessage(error, 'Não foi possível sincronizar.')};
      throw error;
    } finally {
      if(this.scope.userId===owner && !signal.aborted){this.status={...this.status,running:false};await this.refreshStatus();}
    }
  }
  private async receive(owner: string, row: RemoteLibraryRow, operationId?: string, accepted?: boolean) {
    const run=this.scope.capture();
    return this.exclusive(()=>{run.check();return this.receiveNow(owner,row,operationId,accepted);});
  }
  /** The server's answer to a push: journal first, as the edit it answers is already on this device. */
  private async receiveNow(owner: string, row: RemoteLibraryRow, operationId?: string, accepted?: boolean) {
    const run=this.scope.capture();run.check();if(run.userId!==owner)throw new Error('Conta mudou.');
    let apply:LibrarySyncEntry|undefined;
    await this.persistence.mutate(owner,state=>{apply=receiveInto(state,row,operationId,accepted);});run.check();if(apply)await this.applyLocal(owner,apply);run.check();
  }
  /**
   * The rows of a pull. What the journal already confirmed is skipped; the rest, in chunks, reaches this device's copy first and the
   * journal after, so a confirmed revision is always one this device holds. Every sync used to download and reapply the whole library,
   * one rewrite of the whole journal per row (audit 08/12, G3). Until a pull has run in this order (`pullCursor`), confirmed rows are
   * applied again, as before: an older journal may confirm a row this copy never received. Returns the highest revision seen.
   */
  private async receivePulled(owner: string, rows: RemoteLibraryRow[], after: number, check: () => void): Promise<number> {
    for(const row of rows)validateRemoteRow(row,owner);
    const known=await this.persistence.read(owner);check();
    // What `receiveInto` would leave as it is: an older row, a local edit still to be sent, or a revision already confirmed here.
    const settled=(row: RemoteLibraryRow)=>{
      const old=known.entries[syncKey(row.kind,row.id)];if(!old)return false;
      if(old.shadow && old.shadow.revision>row.revision)return true;
      if(old.dirty)return !row.deleted_at;
      return known.pullCursor!==undefined && !!old.shadow && old.shadow.revision>=row.revision;
    };
    const fresh=rows.filter(row=>!settled(row)).sort((a,b)=>rank(a.kind)-rank(b.kind));
    for(let start=0;start<fresh.length;start+=PULL_CHUNK) {
      const chunk=fresh.slice(start,start+PULL_CHUNK);
      await this.exclusive(async()=>{
        check();const preview=await this.persistence.read(owner);check();
        for(const row of chunk){const apply=receiveInto(preview,row);if(apply){await this.applyLocal(owner,apply);check();}}
        await this.persistence.mutate(owner,state=>{for(const row of chunk)receiveInto(state,row);});
      });
      check();
    }
    return rows.reduce((highest,row)=>Math.max(highest,row.revision),after);
  }
  async resolveConflict(key: string, choice: 'local'|'remote') {
    const run=this.scope.capture();if(!run.userId)return;
    const owner=run.userId,state=await this.persistence.read(owner),entry=state.entries[key];run.check();if(!entry?.conflict)return;
    if(isPositionKind(entry.kind))return this.resolvePosition(entry.bookId,choice);
    const local=entry.conflict,restorable=entry.kind==='bookmark'||entry.kind==='highlight';
    if(choice==='local' && (state.entries[syncKey('book',entry.bookId)]?.shadow?.deleted_at || (entry.shadow?.deleted_at && !restorable)))throw new Error('Livro removido da conta. Importe novamente para criar uma nova identidade.');
    const drop=()=>this.persistence.mutate(owner,s=>{const current=s.entries[key];if(!current)return;const {conflict:_conflict,earlier:_earlier,...rest}=current;s.entries[key]={...rest,...nextConflict(current)};});
    if(choice==='local' && entry.shadow?.deleted_at) {
      // The server never revives a removed identity. The kept version returns under a new one, derived from this decision so that
      // repeating it after an interruption does not create a second copy.
      const id=`${entry.kind}-restaurado-${entry.operationId}-${entry.earlier?.length??0}`,payload={...local.payload,id};
      await this.change(entry.kind,id,entry.bookId,payload,false,()=>this.applyLocal(owner,{...entry,key:syncKey(entry.kind,id),id,payload,deleted:false,shadow:undefined}));run.check();
      await drop();
    } else if(choice==='local') {
      await this.exclusive(()=>{run.check();return this.changeNow(entry.kind,entry.id,entry.bookId,local.payload,local.deleted,()=>this.applyLocal(owner,{...entry,payload:local.payload,deleted:local.deleted}),true);});
    } else await drop();
    await this.refreshStatus();
  }
  /** One answer for the book: this device's position goes to the account, or the account's position comes to this device. */
  async resolvePosition(bookId: string, choice: 'local'|'remote') {
    const run=this.scope.capture();if(!run.userId)return;const owner=run.userId;
    await this.exclusive(async()=>{
      for(const kind of ['pdf_position','progress'] as const) {
        run.check();const key=syncKey(kind,bookId),state=await this.persistence.read(owner),entry=state.entries[key];run.check();
        if(!entry?.conflict)continue;
        if(choice==='local' && state.entries[syncKey('book',bookId)]?.shadow?.deleted_at)throw new Error('Livro removido da conta. Importe novamente para criar uma nova identidade.');
        const payload=entry.conflict.payload;
        if(choice==='local')await this.changeNow(kind,entry.id,bookId,payload,false,()=>this.applyLocal(owner,{...entry,payload,deleted:false}),true);
        else {
          await this.applyLocal(owner,entry);run.check();
          // Still unseen: a page turned in the old screen before it reloads must not undo this choice.
          await this.persistence.mutate(owner,s=>{const current=s.entries[key];if(!current)return;delete current.conflict;current.unseen=true;});
        }
      }
    });
    run.check();await this.refreshStatus();
  }
  /** The book is being opened (or the person chose to stay): from now on, its saved position is known to this device. */
  async markPositionSeen(bookId: string) {
    const run=this.scope.capture();if(!run.userId)return;
    const keys=[syncKey('pdf_position',bookId),syncKey('progress',bookId)],state=await this.persistence.read(run.userId);run.check();
    if(!keys.some(key=>state.entries[key]?.unseen))return;
    await this.exclusive(()=>{run.check();return this.persistence.mutate(run.userId!,s=>{for(const key of keys)if(s.entries[key])delete s.entries[key].unseen;});});
    run.check();
  }
}
