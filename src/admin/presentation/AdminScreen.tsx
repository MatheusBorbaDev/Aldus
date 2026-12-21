import { useCallback,useEffect,useState } from 'react';
import { AdminTeachers } from './AdminTeachers';
import { router } from 'expo-router';
import { ActivityIndicator,ScrollView,Text,useWindowDimensions,View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { useScreenHelp } from '@/src/presentation/contexts/ScreenHelpContext';
import { dateInputToIsoDay,termLabel } from '@/src/presentation/i18n/ptBR';
import { AdminError,adminRepository } from '../data/AdminRepository';
import { AdminFilters,AdminResults,AdminSection,AdminSession,canAdmin,SECTION_PERMISSION } from '../domain/contracts';
import { useAdminAccess } from './useAdminAccess';
import { AdminMfa } from './AdminMfa';
import { AdminMetrics } from './AdminMetrics';
import { AdminAccounts } from './AdminAccounts';
import { AdminConfiguration,AdminMembers } from './AdminConfiguration';
import { AdminCatalog } from './AdminCatalog';
import { AdminVestibular } from './AdminVestibular';
import { AdminReports } from './AdminReports';
import { COMMUNITY_MODERATION_ENABLED } from '@/src/community/domain/serverFeatures';
import { AdminOperations } from './AdminOperations';
import type { AccountSituation } from '../domain/accounts';
import { AdminWebStyles } from './AdminWebStyles';
import { Button,Card,ConfirmChange,dateLabel,Field,Label,Muted,PendingChange,rowStyle } from './components';
import { failureMessage } from "@/src/domain/errors/failure";

const sections:{id:AdminSection;label:string;icon:React.ComponentProps<typeof Ionicons>['name'];description:string}[]=[
 // Primeira da lista = tela de entrada do Admin (29/11/2026: painel de contas com resumo, lista e visão 360).
 {id:'users',label:'Usuários',icon:'people-outline',description:'Resumo, busca e gestão das contas do Aldus.'},
 {id:'operations',label:'Operação',icon:'file-tray-full-outline',description:'O que espera decisão e onde decidir.'},
 {id:'overview',label:'Visão Geral',icon:'grid-outline',description:'Acompanhe as contas e a operação do Aldus.'},
 {id:'subscriptions',label:'Assinaturas',icon:'card-outline',description:'Concessões, vigência e situação comercial.'},
 {id:'plans',label:'Planos e Preços',icon:'layers-outline',description:'Gerencie o catálogo e as franquias do produto.'},
 {id:'storage',label:'Armazenamento',icon:'cloud-outline',description:'Uso agregado da biblioteca privada.'},
 {id:'metrics',label:'Métricas',icon:'bar-chart-outline',description:'Indicadores com origem e período identificados.'},
 {id:'settings',label:'Configurações',icon:'options-outline',description:'Configurações permitidas e histórico de revisões.'},
 {id:'members',label:'Administradores',icon:'shield-checkmark-outline',description:'Delegações e associações administrativas.'},
 {id:'audit',label:'Auditoria',icon:'list-outline',description:'Rastreabilidade das operações administrativas.'},
 {id:'health',label:'Saúde do Sistema',icon:'pulse-outline',description:'Estado observado e limites da telemetria disponível.'},
 {id:'teachers',label:'Professores',icon:'easel-outline',description:'Pedidos de professor e plano grátis de escola pública.'},
 {id:'vestibular',label:'Leituras de vestibular',icon:'school-outline',description:'Listas dos editais, avisos do robô e sugestões.'},
 // Depende da migração da Comunidade, aplicada em 30/11/2026.
 ...(COMMUNITY_MODERATION_ENABLED?[{id:'reports' as const,label:'Denúncias',icon:'flag-outline' as const,description:'Publicações denunciadas na Comunidade.'}]:[]),
];
const navigationGroups: { label: string; ids: AdminSection[] }[] = [
 {label:'Painel',ids:['users','operations','overview','metrics']},
 {label:'Comercial',ids:['subscriptions','plans']},
 {label:'Sistema',ids:['storage','health']},
 {label:'Conteúdo',ids:['reports','vestibular','teachers']},
 {label:'Administração',ids:['settings','members','audit']},
];
export default function AdminScreen(){
 const access=useAdminAccess(),{palette}=useAppTheme(),insets=useSafeAreaInsets();
 const refresh=useCallback(()=>{void access.refresh();},[access.refresh]);
 return <View testID="admin-shell" style={{flex:1,backgroundColor:palette.background,paddingTop:insets.top}}>
  <AdminWebStyles/>
  {access.session?<AdminContent key={access.session.userId} session={access.session} refreshAccess={refresh}/>:<ScrollView contentContainerStyle={{padding:24,width:'100%',maxWidth:1000,alignSelf:'center',gap:18}}>
   <Text accessibilityRole="header" style={{...typography.display,fontWeight:'700',color:palette.text}}>Painel administrativo</Text>
   <Muted>Aldus Reader · Gestão da plataforma</Muted>
   {access.loading?<Card title="Verificando autorização"><ActivityIndicator color={palette.accent}/><Muted>Consultando permissões no servidor…</Muted></Card>:<Card title="Acesso administrativo indisponível"><Label>{access.error||'Acesso negado.'}</Label><Muted>É necessária uma associação administrativa verificada no servidor. Os planos Gratuito e Pro e o papel legado de controle não concedem acesso. O serviço pode ainda depender de implantação.</Muted><Button title="Verificar autorização novamente" onPress={refresh}/></Card>}
   <Button title="Voltar aos Ajustes" onPress={()=>router.replace('/settings' as never)}/>
  </ScrollView>}
 </View>;
}
function AdminContent({session,refreshAccess}:{session:AdminSession;refreshAccess:()=>void}){
 const [section,setSection]=useState<AdminSection>(()=>sections.find(s=>canAdmin(session,SECTION_PERMISSION[s.id]))?.id??'overview');
 const [filters,setFilters]=useState<AdminFilters>({}),[from,setFrom]=useState(''),[until,setUntil]=useState('');
 const [data,setData]=useState<AdminResults[keyof AdminResults]|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 const [change,setChange]=useState<PendingChange|null>(null),[saved,setSaved]=useState(false),[selectedUser,setSelectedUser]=useState<string|null>(null),[userStatus,setUserStatus]=useState<AccountSituation|undefined>(undefined);
 const screenHelp=useScreenHelp();
 const [menuOpen,setMenuOpen]=useState(false),[collapsed,setCollapsed]=useState(false),[auditSearch,setAuditSearch]=useState(''),[periodOpen,setPeriodOpen]=useState(false);
 const {palette}=useAppTheme(),{width}=useWindowDimensions(),insets=useSafeAreaInsets();
 const desktop=width>=1040,permitted=canAdmin(session,SECTION_PERMISSION[section]);
 const current=sections.find(s=>s.id===section)!;
 useEffect(()=>{
  const controller=new AbortController();setData(null);setError('');setLoading(true);
  // Usuários consulta o próprio painel (resumo e lista com o mesmo filtro).
  if(!permitted||section==='users'||section==='reports'||section==='teachers'||section==='operations'){setLoading(false);return()=>controller.abort();}
  void adminRepository.read(section,filters,controller.signal).then(v=>{if(!controller.signal.aborted)setData(v);}).catch(e=>{
   if(!controller.signal.aborted){setError(failureMessage(e, 'Consulta indisponível.'));if(e instanceof AdminError&&e.code==='denied')refreshAccess();}
  }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[section,filters,reload,permitted,refreshAccess]);
 function period(){
  const first=from?dateInputToIsoDay(from):null,last=until?dateInputToIsoDay(until):null;
  if((from&&!first)||(until&&!last)){setError('Use datas válidas no formato DD/MM/AAAA.');return;}
  const start=first?new Date(`${first}T00:00:00Z`):null,end=last?new Date(`${last}T23:59:59Z`):null;
  if(start&&end&&(end<start||end.getTime()-start.getTime()>366*86400000)){setError('O período deve estar em ordem e ter no máximo 366 dias.');return;}
  setFilters(v=>({...v,page:0,from:start?.toISOString(),until:end?.toISOString()}));
 }
 function ask(next:PendingChange){setSaved(false);setChange(next);}
 function select(id:AdminSection,status?:AccountSituation){setUserStatus(status);setData(null);setSection(id);setFilters({});setFrom('');setUntil('');setSaved(false);setMenuOpen(false);setAuditSearch('');setSelectedUser(null);}
 const nav=<View accessibilityLabel="Seções administrativas" style={{gap:20}}>{navigationGroups.map(group=>{
  const available=sections.filter(s=>group.ids.includes(s.id)&&canAdmin(session,SECTION_PERMISSION[s.id])).sort((a,b)=>group.ids.indexOf(a.id)-group.ids.indexOf(b.id));
  return available.length?<View key={group.label} style={{gap:4}}>{!(desktop&&collapsed)?<Text style={{ ...typography.caption, color:palette.secondaryText,fontWeight:'600',paddingHorizontal:14,marginBottom:3 }}>{group.label}</Text>:null}{available.map(s=><Button key={s.id} title={desktop&&collapsed?'':s.label} accessibilityLabel={s.label} selected={section===s.id} navigation icon={s.icon} onPress={()=>select(s.id)}/>)}</View>:null;
 })}</View>;
 const auditRows=section==='audit'&&data?(data as AdminResults['audit']).rows:[];
 const auditFiltered=auditRows.filter(a=>[a.actor,a.resource,termLabel(a.action),termLabel(a.outcome),a.reason].join(' ').toLocaleLowerCase('pt-BR').includes(auditSearch.toLocaleLowerCase('pt-BR')));
 return <View style={{flex:1,flexDirection:'row'}}>
  {desktop?<View testID="admin-sidebar" style={{width:collapsed?84:246,padding:16,borderRightWidth:1,borderColor:palette.border,backgroundColor:palette.surface,gap:22}}>
   <View style={{paddingVertical:18}}><Text style={{fontSize:collapsed?20:30,fontWeight:'700',color:palette.text}}>{collapsed?'A.':'Aldus'}</Text>{!collapsed?<Muted>Painel administrativo</Muted>:null}</View>
   <ScrollView>{nav}</ScrollView><Button title={collapsed?'Expandir menu':'Recolher menu'} onPress={()=>setCollapsed(v=>!v)} icon="menu-outline"/>
  </View>:null}
  <View style={{flex:1,minWidth:0}}>
   <View style={[rowStyle,{padding:desktop?24:16,borderBottomWidth:1,borderColor:palette.border,justifyContent:'space-between',backgroundColor:palette.surface}]}>
    <View style={{flex:1,minWidth:180}}><Text accessibilityRole="header" style={{fontSize:desktop?28:24,fontWeight:'700',color:palette.text}}>{current.label}</Text><Muted>{current.description}</Muted></View>
    <View style={[rowStyle,{flexShrink:1}]}>{!desktop?<Button title={menuOpen?'Fechar navegação':'Abrir navegação'} expanded={menuOpen} icon="menu-outline" onPress={()=>setMenuOpen(v=>!v)}/>:null}{screenHelp.available?<Button title="Ajuda" icon="help-circle-outline" onPress={()=>screenHelp.open('admin')}/>:null}<Button title="Voltar aos Ajustes" onPress={()=>router.replace('/settings' as never)}/></View>
   </View>
   <ScrollView contentContainerStyle={{padding:desktop?28:16,paddingBottom:Math.max(insets.bottom,28),width:'100%',gap:6}}>
    {!desktop&&menuOpen?<Card title="Navegação administrativa">{nav}</Card>:null}
    <View style={[rowStyle,{justifyContent:'space-between',marginBottom:16}]}><Muted>Papel verificado: {termLabel(session.role)}</Muted><Muted>{session.recentMfa?'Alterações liberadas':'Alterações pedem o código do autenticador'}</Muted></View>
    {/* 02/12: o dono tirou o código por enquanto; o servidor libera e o quadro some. Volta sozinho se o servidor voltar a pedir. */}
    {session.recentMfa?null:<AdminMfa key={session.userId} recent={false} onVerified={refreshAccess}/>}
    {periodOpen&&['overview','metrics','subscriptions','storage','audit','health'].includes(section)&&permitted?<Card title="Período da consulta"><Muted>Sem filtro: últimos 30 dias. Intervalo máximo: 366 dias. Fuso dos filtros: UTC.</Muted><View style={rowStyle}>
     <View style={{flex:1,minWidth:160}}><Field label="Data inicial (DD/MM/AAAA)" value={from} onChange={setFrom}/></View><View style={{flex:1,minWidth:160}}><Field label="Data final (DD/MM/AAAA)" value={until} onChange={setUntil}/></View><Button title="Aplicar período" onPress={period}/><Button title="Limpar período" onPress={()=>{setFrom('');setUntil('');setFilters(v=>({...v,page:0,from:undefined,until:undefined}));}}/>
    </View></Card>:null}
    <View style={[rowStyle,{marginBottom:14}]}><Button title="Atualizar dados" onPress={()=>setReload(v=>v+1)} icon="refresh-outline"/><Button title="Revalidar permissões" onPress={refreshAccess}/>{['overview','metrics','subscriptions','storage','audit','health'].includes(section)?<Button title={periodOpen?'Ocultar filtros de período':'Filtrar período'} expanded={periodOpen} icon="calendar-outline" onPress={()=>setPeriodOpen(v=>!v)}/>:null}{saved?<Label>Alteração confirmada e auditada pelo servidor.</Label>:null}</View>
    {!permitted?<Card title="Acesso negado"><Muted>Nenhuma permissão delegada para esta seção.</Muted></Card>:section==='operations'?<AdminOperations session={session} sections={sections.map(s=>s.id)} reload={reload} onOpen={select} onDenied={refreshAccess}/>:section==='teachers'?<AdminTeachers enabled={session.recentMfa} reload={reload}/>:section==='reports'?<AdminReports enabled={session.recentMfa} owner={session.role==='OWNER'} reload={reload} onDenied={refreshAccess} onOpenAccount={id=>{select('users');setSelectedUser(id);}}/>:section==='users'?<AdminAccounts session={session} ask={ask} reload={reload} onDenied={refreshAccess} selected={selectedUser} setSelected={setSelectedUser} initialStatus={userStatus}/>:loading?<Card title="Carregando dados"><ActivityIndicator color={palette.accent}/></Card>:error?<Card title="Consulta indisponível"><Text accessibilityRole="alert" style={{color:palette.text}}>{error}</Text><Button title="Tentar consulta novamente" onPress={()=>setReload(v=>v+1)}/></Card>:data?<>
     {['overview','subscriptions','storage','metrics','health'].includes(section)?<AdminMetrics data={data as AdminResults['overview']} kind={section}/>:null}
     {section==='vestibular'?<AdminVestibular data={data as AdminResults['vestibular']} enabled={session.recentMfa} onChanged={()=>setReload(v=>v+1)}/>:null}
     {section==='plans'?<AdminCatalog data={data as AdminResults['plans']} enabled={session.recentMfa} ask={ask}/>:null}
     {section==='settings'?<AdminConfiguration data={data as AdminResults['settings']} enabled={session.recentMfa} ask={ask}/>:null}
     {section==='members'?<AdminMembers rows={(data as AdminResults['members']).rows} enabled={session.recentMfa} actor={session.userId} ask={ask}/>:null}
     {section==='audit'?<Card title="Auditoria administrativa"><Field label="Pesquisar nesta página da auditoria" value={auditSearch} onChange={setAuditSearch}/><Muted>{auditFiltered.length} eventos nesta página.</Muted>
      {auditFiltered.length?auditFiltered.map((a,i)=><View key={a.id??i} style={{paddingVertical:14,borderBottomWidth:1,borderColor:palette.border}}><Label>{termLabel(a.action)} · {termLabel(a.outcome)}</Label><Muted>{dateLabel(a.occurred_at)} · Ator: {a.actor??'Provisionamento confiável'} · Recurso: {a.resource}</Muted><Muted>{a.reason??'Motivo minimizado para ação negada.'}</Muted></View>):<Muted>Nenhum evento correspondente nesta página.</Muted>}
      <View style={rowStyle}><Button title="Auditoria: página anterior" disabled={!filters.page} onPress={()=>setFilters(v=>({...v,page:(v.page??0)-1}))}/><Button title="Auditoria: próxima página" disabled={auditRows.length<25} onPress={()=>setFilters(v=>({...v,page:(v.page??0)+1}))}/></View>
     </Card>:null}
    </>:<Card title="Nenhum dado"><Muted>Não há registros disponíveis.</Muted></Card>}
   </ScrollView>
  </View>
  {change?<ConfirmChange key={`${change.target}:${change.command.action}`} change={change} onClose={()=>setChange(null)} onSaved={()=>{setData(null);setLoading(true);setSaved(true);setReload(v=>v+1);}} onDenied={refreshAccess}/>:null}
 </View>;
}
