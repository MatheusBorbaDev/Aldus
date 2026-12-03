import { supabase } from '@/src/data/remote/supabase';
import { parseStorageHistory, StorageHistory } from '../domain/storageHistory';
import { libraryAccountScope } from '@/src/data/library/LibraryAccountScope';
import { throwIfAborted,withAbort } from '@/src/core/utils/cancellation';
import { AdminChangeResult,AdminCommand,AdminFilters,AdminResults,isAdminMetrics,isAdminVestibularData,parseAdminSession } from '../domain/contracts';
import { CommunityReports,isCommunityReports,REPORT_FAILURES,ReportAction,ReportFailure,ReportKind,ReportResult,ReportStatus } from '../domain/reports';
import { ACCOUNT_FAILURES,AccountActionResult,AccountFailure,AccountFilters,AccountOverview,AccountsPanel,isAccountOverview,isAccountsPanel } from '../domain/accounts';

export class AdminError extends Error {
 constructor(readonly code:'denied'|'unavailable'|'invalid',message:string){super(message);}
}
/** No role/email decisions, persistent permissions cache, service key or cross-user token.
 * Identity/JWT frozen per request; every RPC independently checks current server grants. */
export class AdminRepository {
 async appNotice(signal:AbortSignal):Promise<string>{const value=await this.rpc('aldus_app_notice',{},signal);return typeof value==='string'?value:'';}
 private rpc(name:string,args:object,signal:AbortSignal):Promise<unknown>{return this.post(`/rest/v1/rpc/${name}`,args,signal,30000);}
 /** `accept`: respostas de recusa com corpo conhecido (função do servidor); as demais viram erro genérico. */
 private async post(path:string,args:object,signal:AbortSignal,limit:number,accept:readonly number[]=[]):Promise<unknown>{
  const run=libraryAccountScope.capture();throwIfAborted(signal);
  if(!supabase||!run.userId)throw new AdminError('unavailable','Administração indisponível.');
  const controller=new AbortController(),abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(abort,limit);
  try{
   const {data,error}=await withAbort(supabase.auth.getSession(),controller.signal);run.check();
   if(error||data.session?.user.id!==run.userId)throw new AdminError('denied','Acesso administrativo negado.');
   const response=await withAbort(fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}${path}`,{
    method:'POST',headers:{apikey:process.env.EXPO_PUBLIC_SUPABASE_KEY!,Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},
    body:JSON.stringify(args),signal:controller.signal,
   }),controller.signal);run.check();
   if(!response.ok&&!accept.includes(response.status))throw new AdminError(response.status===401||response.status===403?'denied':'unavailable',response.status===401||response.status===403?'Acesso administrativo negado.':'Contrato administrativo indisponível no servidor.');
   const result:unknown=await withAbort(response.json(),controller.signal);run.check();return result;
  }catch(error){throwIfAborted(signal);run.check();if(error instanceof AdminError)throw error;throw new AdminError('unavailable','Não foi possível consultar a administração.');}
  finally{clearTimeout(timeout);signal.removeEventListener('abort',abort);}
 }
 /** Histórico do armazenamento (03/12/2026): retrato por dia, gravado nas consultas do painel; nada estimado. */
 async storageHistory(signal:AbortSignal):Promise<StorageHistory>{const value=parseStorageHistory(await this.rpc('aldus_admin_storage_history',{p_days:90},signal));if(!value)throw new AdminError('invalid','Resposta administrativa inválida.');return value;}
 async session(signal:AbortSignal){const owner=libraryAccountScope.userId;return parseAdminSession(await this.rpc('aldus_admin_session',{},signal),owner??'');}
 async read<K extends keyof AdminResults>(section:K,filters:AdminFilters,signal:AbortSignal):Promise<AdminResults[K]>{
  if(section==='vestibular'){const value=await this.rpc('vestibular_admin_read',{},signal);if(!isAdminVestibularData(value))throw new AdminError('invalid','Resposta administrativa inválida.');return value as AdminResults[K];}
  const result=await this.rpc('aldus_admin_read',{p_section:section,p_filters:filters},signal) as {version?:number;section?:string;source?:string;data?:unknown}|null;
  if(!result||result.version!==1||result.section!==section||result.source!=='server_database'||!('data' in result))throw new AdminError('invalid','Resposta administrativa inválida.');
  if(['overview','metrics','subscriptions','storage','health'].includes(section)&&!isAdminMetrics(result.data))throw new AdminError('invalid','Dados administrativos incompletos. Atualize para consultar novamente.');
  return result.data as AdminResults[K];
 }
 /** Leituras de vestibular: publicar/corrigir/remover lista, sugestão resolvida, aviso do robô visto. Servidor exige MFA recente e motivo. */
 async vestibularChange(action:'publish'|'remove'|'suggestion_done'|'alert_seen',vestibular:string|null,year:number|null,payload:object,reason:string,signal:AbortSignal):Promise<void>{
  const result=await this.rpc('vestibular_admin_change',{p_action:action,p_vestibular:vestibular,p_year:year,p_payload:payload,p_reason:reason},signal) as {ok?:boolean}|null;
  if(!result?.ok)throw new AdminError('invalid','O servidor não confirmou a alteração.');
 }
 /** Painel de contas: o mesmo filtro vale para o resumo e para a lista. */
 async accounts(filters:AccountFilters,signal:AbortSignal):Promise<AccountsPanel>{
  const result=await this.rpc('aldus_accounts_read',{p_filters:filters},signal) as {version?:number;data?:unknown}|null;
  if(result?.version!==1||!isAccountsPanel(result.data))throw new AdminError('invalid','Dados das contas incompletos. Atualize para consultar de novo.');
  return result.data;
 }
 async accountOverview(id:string,signal:AbortSignal):Promise<AccountOverview>{
  const result=await this.rpc('aldus_account_overview',{p_target:id},signal) as {version?:number;data?:unknown}|null;
  if(result?.version!==1||!isAccountOverview(result.data)||result.data.id!==id)throw new AdminError('invalid','Conta não encontrada.');
  return result.data;
 }
 async moderate(requestId:string,action:'pause'|'ban'|'reactivate'|'unban',target:string,revision:number,until:string|null,message:string,reason:string,confirmation:string,signal:AbortSignal):Promise<AccountActionResult>{
  return this.accountResult(await this.rpc('aldus_account_moderate',{p_request_id:requestId,p_action:action,p_target:target,p_expected_revision:revision,p_until:until,p_message:message,p_reason:reason,p_confirmation:confirmation},signal));
 }
 /** Fila de denúncias da Comunidade. O servidor exige users.write e segundo fator recente também para ler. */
 async communityReports(status:ReportStatus,page:number,signal:AbortSignal):Promise<CommunityReports>{
  const result=await this.rpc('aldus_community_reports_read',{p_status:status,p_page:page},signal);
  if(!isCommunityReports(result))throw new AdminError('invalid','Dados das denúncias incompletos. Atualize para consultar de novo.');
  return result;
 }
 async communityModerate(requestId:string,kind:ReportKind,target:string,action:ReportAction,revision:number,seenUntil:string,reason:string,signal:AbortSignal):Promise<ReportResult>{
  const result=await this.rpc('aldus_community_moderate',{p_request_id:requestId,p_kind:kind,p_target:target,p_action:action,p_expected_revision:revision,p_seen_until:seenUntil,p_reason:reason},signal) as {ok?:boolean;code?:string}|null;
  if(result?.ok===true)return {ok:true};
  if(result?.ok===false&&REPORT_FAILURES.includes(result.code as ReportFailure))return {ok:false,code:result.code as ReportFailure};
  throw new AdminError('invalid','Resposta de decisão inválida.');
 }
 /** Exclusão definitiva pela função do servidor. Só `deleted:true` confirma; qualquer outra resposta não é sucesso. */
 async deleteAccount(requestId:string,target:string,revision:number,reason:string,confirmation:string,signal:AbortSignal):Promise<AccountActionResult>{
  const result=await this.post('/functions/v1/account-admin-delete',{requestId,target,revision,reason,confirmation},signal,120000,[403,409,503]) as {deleted?:boolean;error?:string}|null;
  if(result?.deleted===true)return {ok:true};
  if(result?.error==='unavailable')throw new AdminError('unavailable','A exclusão está indisponível no servidor.');
  return this.accountResult({ok:false,code:result?.error});
 }
 private accountResult(value:unknown):AccountActionResult{
  const result=value as {ok?:boolean;code?:string}|null;
  if(result?.ok===true)return {ok:true};
  if(result?.ok===false&&ACCOUNT_FAILURES.includes(result.code as AccountFailure))return {ok:false,code:result.code as AccountFailure};
  throw new AdminError('invalid','Resposta de alteração inválida.');
 }
 async change(requestId:string,target:string,revision:number,command:AdminCommand,reason:string,confirmation:string,signal:AbortSignal):Promise<AdminChangeResult>{
  const result=await this.rpc('aldus_admin_change',{p_request_id:requestId,p_action:command.action,p_target:target,p_expected_revision:revision,p_payload:command.payload,p_reason:reason,p_confirmation:confirmation},signal) as AdminChangeResult;
  if(!result||typeof result.ok!=='boolean'||(result.ok?!Number.isSafeInteger(result.revision):!['conflict','forbidden_or_mfa','invalid','rate_limit'].includes(result.code)))throw new AdminError('invalid','Resposta de alteração inválida.');
  return result;
 }
}
export const adminRepository=new AdminRepository();
