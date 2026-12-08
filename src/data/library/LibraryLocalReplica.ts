import { isRecordBook, isRecordBookId, LibraryBook, RECORD_BOOK_MIME, RECORD_BOOKS_SYNC_ENABLED } from '@/src/domain/entities/LibraryBook';
import { isCatalogCoverUrl } from '@/src/domain/catalog/catalogBook';
import { parseCatalogLinkFields } from '@/src/domain/catalog/catalogLink';
import { ReadingProgressRepository } from '@/src/domain/repositories/ReadingProgressRepository';
import { BookmarkRepository } from '@/src/domain/repositories/BookmarkRepository';
import { HighlightRepository } from '@/src/domain/repositories/HighlightRepository';
import { LibraryOrganizationRepository, parseOrganizationRecord } from '@/src/domain/types/libraryOrganization';
import { PdfReaderSettingsStore } from '@/src/data/local/PdfReaderSettingsStore';
import { defaultPdfReaderSettings } from '@/src/domain/types/pdfReader';
import { LibraryEntityKind, LibrarySyncEntry } from '@/src/domain/types/librarySync';
import { LocalBookStorage } from './AccountBookRepository';
import { LibraryAccountScope, libraryAccountScope } from './LibraryAccountScope';
import { findBundledAsset, isLegacyBundledAsset } from './BundledBookIdentity';
import { bookSyncPayload, organizationSyncPayload, pdfPositionPayload, progressSyncPayload } from './LibrarySyncPayload';
import { LibrarySyncService, seedSkips } from './LibrarySyncService';
import { privateBookPath } from './BookFileIntegrity';

/** Remote payloads cannot choose device paths, owners, child IDs, or local appearance. */
export class LibraryLocalReplica {
  constructor(private books: LocalBookStorage, private progress: ReadingProgressRepository,
    private bookmarks: BookmarkRepository, private highlights: HighlightRepository,
    private organization: LibraryOrganizationRepository, private pdf: PdfReaderSettingsStore,
    private scope: LibraryAccountScope = libraryAccountScope) {}
  async apply(owner: string, entry: LibrarySyncEntry) {
    const run = this.scope.capture(); run.check(); if (owner !== run.userId) throw new Error('Conta incompatível.');
    const previous = (await this.books.listAll()).find(book => book.id === entry.bookId); run.check();
    if (previous && previous.ownerUserId !== owner) throw new Error('Identidade remota colide com dados de outra conta. Os dados locais foram preservados.');
    const p = entry.payload;
    if (entry.kind === 'book') {
      if (entry.id !== entry.bookId || typeof p.format !== 'string') throw new Error('Metadados de livro inválidos.');
      // A format this version does not know (written by a newer app) waits for that app instead of stopping the whole sync (18/11/2026).
      if (!['epub','pdf','record'].includes(p.format)) return;
      if (p.format === 'record') { await this.books.save(recordBookFromRemote(owner, entry, previous)); run.check(); return; }
      const text = (name: string, fallback = '') => { if (p[name] === undefined) return fallback;
        if (typeof p[name] !== 'string' || p[name].length > 2000) throw new Error('Metadados de livro inválidos.'); return p[name]; };
      const title = text('title'); if (!title.trim()) throw new Error('Título remoto inválido.');
      const size = p.fileSize ?? 0;
      if (!Number.isSafeInteger(size) || size < 0 || size > 512 * 1024 * 1024) throw new Error('Tamanho remoto inválido.');
      if (p.fileHash != null && !/^[a-f0-9]{64}$/.test(p.fileHash)) throw new Error('Hash remoto inválido.');
      if (p.remotePath != null && p.remotePath !== privateBookPath(owner, entry.id, p.fileHash, p.format as 'epub' | 'pdf')) throw new Error('Caminho remoto inválido.');
      const asset = p.bundledAssetId ? findBundledAsset(p.bundledAssetId) : undefined;
      const bundled = asset && asset.hash === p.fileHash && asset.size === size && asset.format === p.format ? asset : undefined;
      let filePath = previous?.filePath ?? '';
      // A local copy is valid only for the same immutable content. Preserve chapters/cache
      // for identical copies; mismatched bundled content stays unavailable for download.
      if (previous?.fileHash && p.fileHash && previous.fileHash !== p.fileHash) filePath = '';
      if (!filePath && bundled) filePath = `bundled-${p.format}://${entry.id}`;
      // Acervo, etapa 2: um título do acervo antigo reanexado em outro aparelho deixa de ter vínculo com o pacote; aqui ele
      // não pode continuar apontando para o arquivo embutido (que saiu do app) e passa a esperar a cópia privada (remotePath).
      if (!bundled && filePath.startsWith('bundled-') && isLegacyBundledAsset(entry.id)) filePath = '';
      const now = Date.now();
      const book: LibraryBook = { ...previous, id: entry.id, ownerUserId: owner, importComplete: true,
        title, author: text('author', 'Autor desconhecido'), fileName: text('fileName', `${entry.id}.${p.format}`),
        mimeType: p.format === 'pdf' ? 'application/pdf' : 'application/epub+zip', filePath, fileHash: p.fileHash ?? null,
        fileSize: size, remotePath: p.remotePath ?? null, bundledAssetId: bundled?.id,
        coverImagePath: filePath ? previous?.coverImagePath ?? null : null,
        totalChapters: Number.isSafeInteger(p.totalChapters) && p.totalChapters >= 0 ? p.totalChapters : previous?.totalChapters ?? 0,
        totalWords: Number.isSafeInteger(p.totalWords) && p.totalWords >= 0 ? p.totalWords : previous?.totalWords ?? 0,
        addedDate: Number.isSafeInteger(p.addedDate) && p.addedDate >= 0 ? p.addedDate : previous?.addedDate ?? now,
        lastOpenedDate: previous?.lastOpenedDate ?? null, isDeleted: entry.deleted, progress: previous?.progress ?? 0,
        ...parseCatalogLinkFields(p) };
      await this.books.save(book); run.check(); return;
    }
    // Never restore a child after learning its parent tombstone.
    if (!previous || previous.isDeleted || previous.importComplete === false) return;
    const text = (key: string, nullable = false) => { const value=p[key]; if(nullable && value==null)return null;
      if(typeof value !== 'string' || value.length>200000)throw new Error('Dados de leitura inválidos.');return value; };
    const fraction = (value: unknown, nullable = false) => { if(nullable && value===null)return null;
      if(typeof value !== 'number'||!Number.isFinite(value)||value<0||value>1)throw new Error('Posição de leitura inválida.');return value; };
    if (entry.kind === 'progress') {
      if(entry.deleted)return;
      if(!Number.isSafeInteger(p.pageNumber)||p.pageNumber<0)throw new Error('Página inválida.');
      await this.progress.save({ id: `progress-${entry.bookId}`, bookId: entry.bookId, currentChapterId: text('currentChapterId',true),
        cfiPosition: text('cfiPosition',true), percentage: fraction(p.percentage)!, pageNumber: p.pageNumber,
        updatedAt: Date.parse(entry.shadow?.updated_at ?? '') || Date.now() });
    } else if (entry.kind === 'bookmark' || entry.kind === 'highlight') {
      const store = entry.kind === 'bookmark' ? this.bookmarks : this.highlights;
      const existing = await store.findById(entry.id); run.check();
      if (existing && existing.bookId !== entry.bookId) throw new Error('Identidade de anotação colide com outro livro.');
      if (entry.deleted) await store.remove(entry.id);
      else {
        if(!Number.isSafeInteger(p.createdAt)||p.createdAt<0)throw new Error('Anotação inválida.');
        const common = { id: entry.id, bookId: entry.bookId, chapterId: text('chapterId')!, createdAt: p.createdAt };
        if(entry.kind==='bookmark') await this.bookmarks.save({...common,cfiPosition:text('cfiPosition',true),textPreview:text('textPreview')!,note:text('note',true)});
        else { if(!['yellow','green','blue','pink','purple'].includes(p.colorLabel))throw new Error('Cor de grifo inválida.');
          await this.highlights.save({...common,startCfi:text('startCfi')!,endCfi:text('endCfi')!,highlightedText:text('highlightedText')!,colorLabel:p.colorLabel,pinned:p.pinned===true}); }
      }
    } else if (entry.kind === 'organization') {
      if(entry.deleted)return;
      const current=(await this.organization.list())[entry.bookId];run.check();
      const record=parseOrganizationRecord({...p,bookId:entry.bookId,revision:1,updatedAt:Date.now(),coverImagePath:current?.coverImagePath});
      await this.organization.merge({[entry.bookId]:record},'use-imported');
    } else if (entry.kind === 'pdf_position') {
      if(entry.deleted)return;
      if(!['original','reflow'].includes(p.mode))throw new Error('Modo PDF inválido.');
      const current=await this.pdf.get(entry.bookId);run.check();
      await this.pdf.save(entry.bookId,{...defaultPdfReaderSettings,...current,mode:p.mode,
        originalProgress:fraction(p.originalProgress,true),reflowProgress:fraction(p.reflowProgress,true)});
    }
    run.check();
  }
  /** Recover local imports/legacy/batch restores without overwriting a journaled edit. */
  async seed(sync: LibrarySyncService) {
    const run=this.scope.capture();if(!run.userId)return;
    // One read of the journal serves the whole pass: what it already holds goes no further, and anything else goes through `seed`,
    // which reads the current state and the current local value again. Item by item, every sync reread and rewrote the whole journal
    // (and, on the web, every bookmark or highlight lookup reads them all): the square of the library (audit 08/12, G2).
    const known=await sync.snapshot();run.check();
    const seed=async(kind: LibraryEntityKind, id: string, bookId: string, payload: Record<string, any>, read: () => Promise<Record<string, any>>, deleted = false, force = false)=>{
      if(known && seedSkips(known,kind,id,payload,deleted,force))return;
      await sync.seed(kind,id,bookId,read,deleted,force);run.check();
    };
    const books=await this.books.listAll();run.check();
    const organization=await this.organization.list();run.check();
    // Books without a file are not seeded until the server accepts them (RECORD_BOOKS_SYNC_ENABLED).
    for(const book of books.filter(book=>book.ownerUserId===run.userId&&book.importComplete!==false&&(RECORD_BOOKS_SYNC_ENABLED||!isRecordBook(book)))) {
      run.check();
      await seed('book',book.id,book.id,bookSyncPayload(book),()=>this.books.findById(book.id).then(current=>bookSyncPayload(current??book)),book.isDeleted,!!book.syncUnjournaled);
      if(book.syncUnjournaled) { const current=(await this.books.listAll()).find(value=>value.id===book.id);run.check();if(current)await this.books.save({...current,syncUnjournaled:false});run.check(); }
      if(book.isDeleted)continue;
      const progress=await this.progress.findByBookId(book.id);run.check();
      if(progress)await seed('progress',book.id,book.id,progressSyncPayload(progress),async()=>progressSyncPayload(await this.progress.findByBookId(book.id)??progress));
      for(const item of await this.bookmarks.listByBookId(book.id)) {run.check();await seed('bookmark',item.id,book.id,item,()=>this.bookmarks.findById(item.id).then(current=>current??item));}
      for(const item of await this.highlights.listByBookId(book.id)) {run.check();await seed('highlight',item.id,book.id,item,()=>this.highlights.findById(item.id).then(current=>current??item));}
      if(organization[book.id])await seed('organization',book.id,book.id,organizationSyncPayload(organization[book.id]),async()=>organizationSyncPayload((await this.organization.list())[book.id]));
      const pdf=await this.pdf.get(book.id);run.check();
      if(pdf)await seed('pdf_position',book.id,book.id,pdfPositionPayload(pdf),async()=>pdfPositionPayload(await this.pdf.get(book.id)??pdf));
    }
  }
}

/**
 * Livro sem arquivo vindo do servidor (18/11/2026): só metadados, nunca caminho, hash nem arquivo. Identidade `record-` obrigatória;
 * um livro com arquivo com o mesmo id nunca é trocado por um registro.
 */
function recordBookFromRemote(owner: string, entry: LibrarySyncEntry, previous: LibraryBook | undefined): LibraryBook {
  const p = entry.payload;
  if (!isRecordBookId(entry.id) || (p.kind !== undefined && p.kind !== 'record') || (previous && !isRecordBook(previous))) throw new Error('Metadados de livro inválidos.');
  const text = (name: string, fallback: string) => { const value = p[name]; if (value === undefined || value === null) return fallback;
    if (typeof value !== 'string' || value.length > 2000) throw new Error('Metadados de livro inválidos.'); return value; };
  const title = text('title', ''); if (!title.trim()) throw new Error('Título remoto inválido.');
  const recordFormat = p.recordFormat === 'ebook' || p.recordFormat === 'audiobook' ? p.recordFormat : 'physical';
  return { ...previous, id: entry.id, ownerUserId: owner, importComplete: true, kind: 'record', recordFormat,
    title, author: text('author', 'Autor não informado'), fileName: '', filePath: '', fileHash: null, mimeType: RECORD_BOOK_MIME,
    fileSize: 0, remotePath: null, coverImagePath: isCatalogCoverUrl(p.coverUrl) ? p.coverUrl : previous?.coverImagePath ?? null,
    totalChapters: 0, totalWords: 0, addedDate: Number.isSafeInteger(p.addedDate) && p.addedDate >= 0 ? p.addedDate : previous?.addedDate ?? Date.now(),
    lastOpenedDate: previous?.lastOpenedDate ?? null, isDeleted: entry.deleted, progress: previous?.progress ?? 0, ...parseCatalogLinkFields(p) };
}
