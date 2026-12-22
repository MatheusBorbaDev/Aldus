import { isQuotaError } from '@/src/domain/saas/quota';
import { isRecordBook, LibraryBook, RECORD_BOOKS_SYNC_ENABLED } from '@/src/domain/entities/LibraryBook';
import { LibrarySyncState, syncKey } from '@/src/domain/types/librarySync';
import { AccountBookRepository } from './AccountBookRepository';
import { LibraryLocalReplica } from './LibraryLocalReplica';
import { LibrarySyncService, pendingDecisions } from './LibrarySyncService';
import { positionChoice, PositionChoice } from '@/src/domain/library/syncPosition';
import { PrivateBookFileService } from './PrivateBookFileService';
import { LibraryAccountScope, libraryAccountScope } from './LibraryAccountScope';
import { libraryMutationEvents } from './LibrarySyncPayload';
import { findBundledAsset, isLegacyBundledBook } from './BundledBookIdentity';
import { failureMessage } from "@/src/domain/errors/failure";

export type LibraryAvailability = 'NO_FILE' | 'LOCAL' | 'SYNC_PENDING' | 'UPLOADING' | 'SYNCED' | 'CLOUD_ONLY' | 'DOWNLOADING' | 'ERROR' | 'CONFLICT' | 'QUOTA_BLOCKED';
export const availabilityLabels: Record<LibraryAvailability,string> = { NO_FILE:'Sem arquivo · importe o seu', LOCAL:'Neste dispositivo', SYNC_PENDING:'Sincronização pendente', UPLOADING:'Enviando arquivo…', SYNCED:'Sincronizado na nuvem', CLOUD_ONLY:'Na nuvem · baixar ao abrir', DOWNLOADING:'Baixando arquivo…', ERROR:'Falha na sincronização', CONFLICT:'Conflito · revisar sincronização', QUOTA_BLOCKED:'Envio aguardando franquia' };

/** Reading data of one book (position, highlights, notes, bookmarks, organization); the file has its own state. */
export type BookSyncState = 'decision' | 'syncing' | 'error' | 'pending' | 'synced';

/** Account-scoped orchestration. UI never accesses Storage or database REST directly. */
export class LibrarySyncCoordinator {
  private enabled = false;
  private lifecycle = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private active: { generation:number; lifecycle:number; promise:Promise<void> } | null = null;
  private listeners = new Set<() => void>();
  private completedListeners = new Set<() => void>();
  private state: LibrarySyncState | null = null;
  version = 0;
  status = { running:false, pendingFiles:0, error:null as string|null };
  /**
   * A rodada falhou por inteiro (a biblioteca não sincronizou). Só isso, e não um arquivo que não subiu nem o diário, vira erro nos dados
   * de cada livro (auditoria 08/12/2026, M22): o arquivo tem estado próprio e a falha dele aparece na biblioteca.
   */
  private runFailed = false;
  constructor(private books:AccountBookRepository, private replica:LibraryLocalReplica,
    readonly engine:LibrarySyncService, readonly files:PrivateBookFileService, private scope:LibraryAccountScope=libraryAccountScope,
    /** Diário; ausente enquanto a sincronização dele estiver desligada. */
    private diary?: { sync(): Promise<void> },
    /** Estudo (fase 6, 18/12/2026); ausente enquanto a sincronização dele estiver desligada. */
    private study?: { sync(): Promise<void> }) {
    engine.subscribe(()=>this.emit()); files.subscribe(()=>this.emit());
    libraryMutationEvents.subscribe(()=>{this.schedule();void this.refresh().catch(()=>undefined);});
    scope.subscribe(()=>{this.stop();this.state=null;this.status={running:false,pendingFiles:0,error:null};this.runFailed=false;libraryMutationEvents.error=null;this.emit();});
  }
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  onCompleted(listener:()=>void){this.completedListeners.add(listener);return()=>{this.completedListeners.delete(listener);};}
  private emit(){this.version++;for(const listener of this.listeners)listener();}
  start(){this.enabled=true;this.schedule(0);void this.refresh().catch(()=>undefined);}
  stop(){this.enabled=false;this.lifecycle++;if(this.timer)clearTimeout(this.timer);this.timer=null;this.engine.cancel();this.files.cancel();this.status={...this.status,running:false};this.emit();}
  schedule(delay=2500){if(!this.enabled||!this.scope.userId)return;if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>{this.timer=null;void this.syncNow().catch(()=>undefined);},delay);}
  private needsFile(book:LibraryBook){return !book.isDeleted && book.importComplete!==false && !book.remotePath && !!book.filePath && !(book.bundledAssetId && findBundledAsset(book.bundledAssetId)?.hash===book.fileHash);}
  async refresh(){const run=this.scope.capture();const [state,books]=await Promise.all([this.engine.snapshot(),this.books.listOwned()]);run.check();this.state=state;this.status={...this.status,pendingFiles:books.filter(book=>this.needsFile(book)||(book.isDeleted&&!book.remoteCleanupDone)).length};await this.engine.refreshStatus();run.check();this.emit();}
  availability(book:LibraryBook):LibraryAvailability {
    if(book.ownerUserId!==this.scope.userId)return 'LOCAL';
    const entries=Object.values(this.state?.entries??{}).filter(e=>e.bookId===book.id);
    if(entries.some(e=>e.conflict))return 'CONFLICT';
    if(this.engine.quotaBlockMessage('file:'+book.id,this.state) || entries.some(e=>this.engine.quotaBlockMessage(e.key,this.state)))return 'QUOTA_BLOCKED';
    const transfer=this.files.states.get(book.id);if(transfer)return transfer.state;
    const confirmed=this.state?.entries[syncKey('book',book.id)]?.shadow;
    // A book without a file has no file to send: it is on this device until record books sync, then synced when the server confirms it.
    if(isRecordBook(book))return !RECORD_BOOKS_SYNC_ENABLED?'LOCAL':entries.some(e=>e.dirty)?'SYNC_PENDING':confirmed&&!confirmed.deleted_at?'SYNCED':'LOCAL';
    const cloudConfirmed=!!book.remotePath && !confirmed?.deleted_at && confirmed?.payload.remotePath===book.remotePath;
    // A title that left the bundled collection has no file anywhere to wait for: only the person's own copy brings it back (22/12/2026).
    if(!cloudConfirmed && isLegacyBundledBook(book))return 'NO_FILE';
    if(!book.filePath)return cloudConfirmed?'CLOUD_ONLY':'SYNC_PENDING';
    if(book.syncUnjournaled || entries.some(e=>e.dirty||e.conflict) || this.needsFile(book))return 'SYNC_PENDING';
    return cloudConfirmed ? 'SYNCED':'LOCAL';
  }
  async retryQuota(){await this.engine.retryQuota();return this.syncNow();}
  syncNow():Promise<void>{
    if(!this.enabled||!this.scope.userId)return Promise.resolve();
    const generation=this.scope.generation,lifecycle=this.lifecycle;if(this.active?.generation===generation&&this.active.lifecycle===lifecycle)return this.active.promise;
    const promise=this.run(lifecycle);this.active={generation,lifecycle,promise};void promise.finally(()=>{if(this.active?.promise===promise)this.active=null;}).catch(()=>undefined);return promise;
  }
  private async run(lifecycle:number){
    const run=this.scope.capture();if(!run.userId||!this.enabled)return;
    const check=()=>{run.check();if(!this.enabled||this.lifecycle!==lifecycle)throw new Error('Sincronização cancelada.');};
    this.status={...this.status,running:true,error:null};this.runFailed=false;this.emit();
    try {
      await this.replica.seed(this.engine);check();await this.engine.sync();check();
      const books=await this.books.listOwned();check();
      const uploadState=await this.engine.snapshot();check();
      let fileError:string|null=null;
      for(const book of books){
        check();
        if(book.localEvictionPath)await this.files.finishEviction(book);check();
        const parent=uploadState?.entries[syncKey('book',book.id)];
        if(this.needsFile(book)){
          if(!parent?.shadow || parent.shadow.deleted_at)continue;
          const blocked=await this.engine.quotaBlock('file:'+book.id,uploadState);check();
          if(blocked){fileError=blocked;continue;}
          try{await this.files.upload(book.id);}catch(error){
            check();fileError=failureMessage(error, 'Falha no envio do arquivo.');
            if(isQuotaError(error))await this.engine.blockQuota('file:'+book.id,fileError);
          }
        }
      }
      // Publish remotePath only after successful upload. Metadata never auto-downloads bytes.
      check();await this.engine.sync();check();
      const state=await this.engine.snapshot();check();
      for(const book of await this.books.listOwned()){
        check();const confirmed=state?.entries[syncKey('book',book.id)]?.shadow;
        if(book.isDeleted && !book.remoteCleanupDone && confirmed?.deleted_at) {
          try {await this.files.cleanupRemovedBook(book,confirmed.payload.remotePath??book.remotePath);}
          catch(error){check();fileError=failureMessage(error, 'Exclusão do arquivo pendente.');}
        }
      }
      // Por último e à parte: um erro no diário não impede a biblioteca, mas aparece.
      if(this.diary)try{await this.diary.sync();}catch(error){check();fileError??=failureMessage(error, 'Não foi possível sincronizar o diário.');}
      if(this.study)try{await this.study.sync();}catch(error){check();fileError??=failureMessage(error, 'Não foi possível sincronizar o Estudo.');}
      check();this.status={...this.status,error:fileError};libraryMutationEvents.error=null;
      for(const listener of this.completedListeners)listener();
    }catch(error){run.check();if(this.lifecycle!==lifecycle||!this.enabled)return;this.status={...this.status,error:failureMessage(error, 'Não foi possível sincronizar.')};this.runFailed=true;throw error;}
    finally {if(this.lifecycle===lifecycle&&(this.scope.generation===this.active?.generation || this.scope.userId===run.userId)){try{run.check();this.status={...this.status,running:false};await this.refresh();}catch{/* revoked account */}}}
  }
  async removeDeviceCopy(id:string){
    const run=this.scope.capture();const book=await this.books.findById(id),state=await this.engine.snapshot();run.check();
    const entry=state?.entries[syncKey('book',id)],remote=entry?.shadow;
    if(!book || entry?.dirty || entry?.conflict || !remote || remote.deleted_at || remote.payload.remotePath!==book.remotePath || !book.remotePath)throw new Error('Sincronize o livro antes de remover a cópia deste dispositivo.');
    await this.files.removeDeviceCopy(id);run.check();await this.refresh();for(const listener of this.completedListeners)listener();
  }
  /** `null`: no account, or this book has nothing to synchronise yet. */
  bookSyncState(bookId:string):BookSyncState|null {
    if(!this.scope.userId)return null;
    const entries=Object.values(this.state?.entries??{}).filter(e=>e.bookId===bookId);
    if(!entries.length)return null;
    if(entries.some(e=>e.conflict))return 'decision';
    if(this.status.running||this.engine.status.running)return 'syncing';
    if(this.runFailed||this.engine.status.error||libraryMutationEvents.error)return 'error';
    return entries.some(e=>e.dirty||!e.shadow)?'pending':'synced';
  }
  positionChoice(bookId:string):PositionChoice|null {return this.scope.userId?positionChoice(this.state,bookId):null;}
  async choosePosition(bookId:string,choice:'local'|'remote'){
    const pending=positionChoice(await this.engine.snapshot(),bookId);
    if(pending && pending.here===null){if(choice==='local')await this.engine.markPositionSeen(bookId);}
    else await this.engine.resolvePosition(bookId,choice);
    await this.refresh();this.schedule(0);
  }
  /** The opened book must not show a notice from before it was opened. */
  async markPositionSeen(bookId:string){const run=this.scope.capture();await this.engine.markPositionSeen(bookId);const state=await this.engine.snapshot();run.check();this.state=state;this.emit();}
  async conflicts(){const state=await this.engine.snapshot();return (state?pendingDecisions(state):[]).map(e=>({...e,parentDeleted:!!state?.entries[syncKey('book',e.bookId)]?.shadow?.deleted_at}));}
  async resolve(key:string,choice:'local'|'remote'){await this.engine.resolveConflict(key,choice);await this.refresh();for(const listener of this.completedListeners)listener();this.schedule(0);}
}
