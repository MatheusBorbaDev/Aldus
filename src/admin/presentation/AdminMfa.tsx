import { useCallback,useEffect,useRef,useState } from 'react';
import { Image,Linking,Platform,useWindowDimensions,View } from 'react-native';
import { supabase } from '@/src/data/remote/supabase';
import { Button,Card,Field,Label,Muted,rowStyle } from './components';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { activeFactor,FACTOR_NAME,groupKey,isAuthenticatorLink,isCode,qrImage,readCode,unfinishedFactors,verifyMessage } from '../domain/authenticator';
import { codeFromKey,decodeKey } from '../domain/totp';

interface Setup {id:string;key:string;image:string|null;link:string|null}
type State='loading'|'failed'|'none'|'unfinished'|'ready';

/**
 * Código do autenticador (TOTP). O servidor exige o código para as ações graves; esta tela só ajuda a configurar e a digitar.
 * A chave fica na memória até confirmar, recomeçar ou sair, e escondida até a pessoa pedir.
 * Pedido do dono em 02/12/2026: em vez do código, dá para colar a chave longa; o código sai dela aqui mesmo, a chave nunca aparece no campo,
 * não é guardada e é apagada assim que se tenta confirmar. O servidor confere o código como sempre.
 */
export function AdminMfa({recent,onVerified}:{recent:boolean;onVerified:()=>void}){
 const {palette}=useAppTheme(),{width}=useWindowDimensions();
 const [state,setState]=useState<State>('loading'),[factor,setFactor]=useState(''),[setup,setSetup]=useState<Setup|null>(null),[showKey,setShowKey]=useState(false);
 const [code,setCode]=useState(''),[isKey,setIsKey]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[key,setKey]=useState('');
 const alive=useRef(true),running=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 /** Uma ação por vez: dois toques seguidos não criam duas chaves. */
 const run=useCallback(async(action:()=>Promise<void>,failure:string)=>{
  if(running.current)return;
  running.current=true;setBusy(true);setError('');
  try{await action();}catch{if(alive.current)setError(failure);}finally{running.current=false;if(alive.current)setBusy(false);}
 },[]);

 const load=useCallback(()=>run(async()=>{
  if(!supabase)throw Error();
  if(alive.current)setState('loading');
  const {data,error:failure}=await supabase.auth.mfa.listFactors().catch(()=>({data:null,error:Error()}));
  if(!alive.current)return;
  // Sem a lista, não há como saber se já existe um autenticador: a tela não oferece criar outro.
  if(failure||!data){setState('failed');return;}
  const active=activeFactor(data.all);
  setFactor(active);setState(active?'ready':unfinishedFactors(data.all).length?'unfinished':'none');
 },'').then(()=>undefined),[run]);
 useEffect(()=>{void load();},[load]);

 const begin=()=>run(async()=>{
  if(!supabase)throw Error();
  setSetup(null);setShowKey(false);setCode('');setIsKey(false);setKey('');
  const {data:list,error:listError}=await supabase.auth.mfa.listFactors();
  if(listError||!list)throw Error();
  const active=activeFactor(list.all);
  if(active){if(alive.current){setFactor(active);setState('ready');}return;}
  // As chaves antigas que não foram confirmadas deixam de valer antes de criar a nova.
  for(const factorId of unfinishedFactors(list.all)){
   const {error:removeError}=await supabase.auth.mfa.unenroll({factorId});
   if(removeError)throw removeError;
  }
  const {data,error:enrollError}=await supabase.auth.mfa.enroll({factorType:'totp',issuer:'Aldus',friendlyName:`${FACTOR_NAME} ${new Date().toISOString()}`});
  if(enrollError||!data)throw Error();
  if(!alive.current)return;
  const image=qrImage(data.totp.qr_code);
  setSetup({id:data.id,key:data.totp.secret,image,link:isAuthenticatorLink(data.totp.uri)?data.totp.uri:null});
  setFactor(data.id);setShowKey(!image||Platform.OS!=='web');
 },'Não foi possível criar o QR code. Confira a internet e tente de novo.');

 const verify=()=>isCode(code)||key?run(async()=>{
  if(!supabase)throw Error();
  // A chave colada vira o código de agora e sai da memória da tela antes de ir ao servidor, dê certo ou não.
  const pasted=key;setKey('');
  const next=pasted?codeFromKey(pasted):code;
  if(!next)throw Error();
  const {error:failure}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code:next});
  if(!alive.current)return;
  setCode('');
  if(failure){setError(verifyMessage(failure));return;}
  setSetup(null);setShowKey(false);setState('ready');onVerified();
 },verifyMessage(null)):Promise.resolve();

 const type=(value:string)=>{
  if(error)setError('');
  if(decodeKey(value)){setKey(value);setCode('');setIsKey(false);return;}
  const next=readCode(value);setCode(next.code);setIsKey(next.isKey);
 };
 const open=(link:string)=>{setError('');void Linking.openURL(link).catch(()=>{if(alive.current){setShowKey(true);setError('Nenhum aplicativo autenticador abriu. Instale um ou digite a chave nele.');}});};

 if(recent)return <View style={{paddingVertical:9,paddingHorizontal:14,marginBottom:14,borderRadius:10,borderWidth:1,borderColor:palette.border,backgroundColor:palette.surface}}><Label>Código confirmado pelo servidor.</Label><Muted>As alterações ficam liberadas por até 10 minutos. Depois, é só digitar um código novo.</Muted></View>;

 const onPhone=Platform.OS!=='web'||width<768;
 const codeRow=<>
  <View style={rowStyle}>
   <View style={{flex:1,minWidth:180}}><Field label="Código de 6 números" value={code} onChange={type} onSubmit={()=>void verify()} numeric/></View>
   <Button title="Confirmar código" disabled={busy||!isCode(code)} onPress={()=>void verify()}/>
  </View>
  {key?<>
   <Label>Chave colada. Ela não aparece na tela e não fica guardada: o Aldus calcula o código e a esquece.</Label>
   <View style={rowStyle}><Button title="Confirmar com a chave" disabled={busy} onPress={()=>void verify()}/><Button title="Apagar a chave" disabled={busy} onPress={()=>setKey('')}/></View>
  </>:<Muted>Ou cole aqui a chave longa do autenticador, e o Aldus calcula o código.</Muted>}
  {isKey?<View accessibilityRole="alert"><Label>Isso não é um código de 6 números nem uma chave do autenticador. Confira se copiou a chave inteira.</Label></View>:null}
 </>;
 return <Card title="Código do autenticador">
  <Muted>Ele protege as alterações do painel, como banir ou excluir contas. Para fazê-las, confirme um código a cada 10 minutos. Ver os dados não pede o código, menos a fila de denúncias.</Muted>
  {state==='loading'?<Muted>Conferindo seu autenticador…</Muted>:null}
  {state==='failed'?<><Label>Não foi possível conferir seu autenticador. Confira a internet e tente de novo.</Label><View style={rowStyle}><Button title="Tentar de novo" disabled={busy} onPress={()=>void load()}/></View></>:null}
  {(state==='none'||state==='unfinished')&&!setup?<>
   <Label>{state==='unfinished'?'A configuração anterior não foi concluída. Comece de novo: a chave antiga será apagada e deixará de valer.':'Você só precisa configurar uma vez. Tenha no celular um aplicativo como Google Authenticator, Microsoft Authenticator ou Authy.'}</Label>
   <View style={rowStyle}><Button title={state==='unfinished'?'Começar de novo':'Configurar autenticador'} disabled={busy} onPress={()=>void begin()}/></View>
  </>:null}
  {setup?<>
   {setup.image&&Platform.OS==='web'?<>
    <Label>{onPhone?'1. Toque em "Abrir no autenticador". Ou, se esta tela estiver em outro aparelho, leia o QR code com o aplicativo.':'1. No celular, abra o aplicativo autenticador, toque em + e leia este QR code.'}</Label>
    <View style={{alignSelf:'flex-start',padding:12,marginVertical:8,borderRadius:10,backgroundColor:'#FFFFFF'}}><Image source={{uri:setup.image}} accessibilityRole="image" accessibilityLabel="QR code para configurar o autenticador" resizeMode="contain" style={{width:200,height:200}}/></View>
   </>:<Label>1. Abra o aplicativo autenticador e adicione o Aldus com a chave abaixo.</Label>}
   <View style={rowStyle}>
    {onPhone&&setup.link?<Button title="Abrir no autenticador" disabled={busy} onPress={()=>open(setup.link!)}/>:null}
    <Button title={showKey?'Esconder a chave':'Não consigo ler: ver a chave'} expanded={showKey} onPress={()=>setShowKey(value=>!value)}/>
    <Button title="Gerar outra chave" disabled={busy} onPress={()=>void begin()}/>
   </View>
   {showKey?<><Label>{groupKey(setup.key)}</Label><Muted>Guarde esta chave num gerenciador de senhas: colada no campo abaixo, ela confirma sem o aplicativo. Quem tiver a chave consegue os códigos, então não mande captura desta tela para ninguém.</Muted></>:null}
   <Label>2. Digite abaixo o código de 6 números que aparece no aplicativo. Ele muda a cada 30 segundos.</Label>
   {codeRow}
  </>:null}
  {state==='ready'&&!setup?<><Label>Digite o código de 6 números do Aldus que aparece no aplicativo autenticador, ou cole a chave.</Label>{codeRow}<Muted>Perdeu o autenticador? Por segurança, ele não pode ser trocado por aqui. A troca é feita no painel do Supabase.</Muted></>:null}
  {error?<View accessibilityRole="alert"><Label>{error}</Label></View>:null}
 </Card>;
}
