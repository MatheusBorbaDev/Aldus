import { parseQuota, QuotaError } from '@/src/domain/saas/quota';
import type { ReadingSessionRecord } from '@/src/domain/reader/readingSession';
import type { StudySyncRequest } from '@/src/data/library/StudySync';
import { supabase } from '@/src/data/remote/supabase';
import { LibraryRemoteAdapter, LibrarySyncEntry, RemoteLibraryRow, validateRemoteRow } from '@/src/domain/types/librarySync';
import { throwIfAborted, withAbort } from '@/src/core/utils/cancellation';

/** O servidor recusa o pedido inteiro do Estudo acima de 60 mil itens ou 500 mil revisões (18/12/2026): nada deste aparelho se perde, só não sobe. */
export const STUDY_ITEMS_FULL_MESSAGE = 'O Estudo desta conta chegou ao limite para sincronizar (60 mil itens ou 500 mil revisões). O que não coube continua neste aparelho.';

export class LibraryRemoteError extends Error {
  constructor(readonly code: 'contract'|'authorization'|'session'|'network', message: string) { super(message); }
}

/** Freeze the JWT per request: an account switch cannot send A's mutation as B. */
export class SupabaseLibraryAdapter implements LibraryRemoteAdapter {
  private async headers(owner: string, signal: AbortSignal): Promise<Record<string,string>> {
    throwIfAborted(signal);
    if(!supabase)throw new Error('Sincronização não configurada.');
    const {data,error}=await withAbort(supabase.auth.getSession(),signal);
    throwIfAborted(signal);
    if(error||data.session?.user.id!==owner)throw new Error('Sessão indisponível para sincronização.');
    return {apikey:process.env.EXPO_PUBLIC_SUPABASE_KEY!,Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'};
  }
  /** `area` names what failed in the message (the study has its own engine, 18/12/2026); quotas and codes are the same. */
  private async request(url: string, headers: Record<string,string>, signal: AbortSignal, body?: object, area: 'library'|'study'='library'): Promise<any> {
    const what=area==='study'?'do Estudo':'da biblioteca', target=area==='study'?'o Estudo':'a biblioteca';
    const controller=new AbortController(), abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});
    const timeout=setTimeout(abort,30000);if(signal.aborted)abort();
    try {
      throwIfAborted(controller.signal);
      const response=await withAbort(fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/${url}`,{headers,signal:controller.signal,method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})}),controller.signal);
      if(!response.ok) {
        let code: unknown, message: unknown;
        try {const error=await withAbort(response.json(),controller.signal);code=error?.code;message=error?.message;} catch { throwIfAborted(controller.signal); }
        if(code==='PQL01' || (code==='P0001' && message==='synced book quota exceeded'))throw new QuotaError('books');
        if(code==='PQL02' || (code==='P0001' && message==='private storage quota exceeded or usage unknown'))throw new QuotaError('storage');
        if(area==='study'&&code==='54000')throw new LibraryRemoteError('network',STUDY_ITEMS_FULL_MESSAGE);
        if(response.status===404 || code==='PGRST205' || code==='PGRST202')throw new LibraryRemoteError('contract',`A sincronização ${what} ainda não está disponível no servidor.`);
        if(response.status===403 || code==='42501')throw new LibraryRemoteError('authorization','O servidor negou acesso à sincronização. As permissões da conta precisam ser verificadas.');
        if(response.status===401)throw new LibraryRemoteError('session','Entre novamente para sincronizar.');
        throw new LibraryRemoteError('network',`Não foi possível sincronizar ${target}. Tente novamente.`);
      }
      return await withAbort(response.json(),controller.signal);
    } catch(error) {
      throwIfAborted(signal);
      if(error instanceof LibraryRemoteError || error instanceof QuotaError)throw error;
      throw new LibraryRemoteError('network',controller.signal.aborted?'O servidor não respondeu no prazo. A fila foi preservada; tente novamente.':'Não foi possível acessar o servidor de sincronização. A fila foi preservada.');
    } finally {clearTimeout(timeout);signal.removeEventListener('abort',abort);}
  }
  async quota(owner: string, signal: AbortSignal) {
    return parseQuota(await this.request('rpc/saas_quota_snapshot',await this.headers(owner,signal),signal,{}),owner);
  }
  async readingSessions(owner: string, sessions: ReadingSessionRecord[], after: number, signal: AbortSignal) {
    return await this.request('rpc/reading_sessions_sync',await this.headers(owner,signal),signal,{p_sessions:sessions,p_after:after}) as { sessions: unknown[]; cursor: number; more: boolean };
  }
  async studySync(owner: string, request: StudySyncRequest, signal: AbortSignal): Promise<unknown> {
    return await this.request('rpc/study_sync',await this.headers(owner,signal),signal,{p_items:request.items,p_reviews:request.reviews,p_after:request.after,p_after_reviews:request.afterReviews},'study');
  }
  async pull(owner: string, signal: AbortSignal, after = 0): Promise<RemoteLibraryRow[]> {
    if(!Number.isSafeInteger(after) || after<0)throw new Error('Cursor de sincronização inválido.');
    const headers=await this.headers(owner,signal), rows:RemoteLibraryRow[]=[];let cursor=after;
    for(let page=0;page<100;page++) {
      const next:RemoteLibraryRow[]=await this.request(`user_library_items?user_id=eq.${encodeURIComponent(owner)}&revision=gt.${cursor}&order=revision.asc&limit=500`,headers,signal);
      if(!Array.isArray(next))throw new Error('Resposta de sincronização inválida.');
      for(const row of next){validateRemoteRow(row,owner);if(row.revision<=cursor)throw new Error('Ordem remota inválida.');cursor=row.revision;rows.push(row);}
      if(next.length<500)return rows;
    }
    throw new Error('A biblioteca excedeu o limite de metadados desta sincronização.');
  }
  async apply(owner: string, entry: LibrarySyncEntry, signal: AbortSignal) {
    const headers=await this.headers(owner,signal);
    const result=await this.request('rpc/library_apply',headers,signal,{p_operation_id:entry.operationId,p_book_id:entry.bookId,p_kind:entry.kind,p_entity_id:entry.id,p_expected_revision:entry.baseRevision,p_payload:entry.payload,p_deleted:entry.deleted});
    if(typeof result?.accepted!=='boolean')throw new Error('Resposta de sincronização inválida.');
    validateRemoteRow(result.row,owner);return result as {accepted:boolean;row:RemoteLibraryRow};
  }
}
