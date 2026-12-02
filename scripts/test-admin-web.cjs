// Exported Expo app -> controlled HTTP -> actual isolated PostgreSQL/PGlite migrations.
// Auth/session/TOTP are fixture identities, never real Supabase accounts or verified JWTs.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),http=require('node:http');
const {fixture}=require('./admin-test-fixture.cjs');
const {loader}=require('./library-test-utils.cjs');
const crypto=require('node:crypto'),TOTP=require('./saas-test-totp.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function cdp(url){const socket=new WebSocket(url);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});const pending=new Map();let id=0;socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(m.method==='Runtime.exceptionThrown')console.error('BROWSER_EXCEPTION',m.params.exceptionDetails.exception?.description?.slice(0,500)||m.params.exceptionDetails.text);if(p){pending.delete(m.id);m.error?p.j(Error(m.error.message)):p.r(m.result);}});const command=(method,params={})=>new Promise((r,j)=>{pending.set(++id,{r,j});socket.send(JSON.stringify({id,method,params}));});return{command,close:()=>socket.close(),evaluate:async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;}};}
(async()=>{
 const f=await fixture({quota:true});await f.db.query('select aldus_admin_private.bootstrap_owner($1,$2)',[f.ownerEmail,f.ids.owner]);
 await f.as('owner');assert.equal((await f.change('member','admin',0,{role:'ADMIN',active:true,permissions:['users.read','metrics.read']})).ok,true);
 await f.db.exec('reset role');
 for(const file of ['20261202120000_public_settings.sql','20261117120000_account_deletion.sql','20261129120000_account_moderation.sql','202610130001_community_foundation.sql','20261112120000_community_social_graph.sql','20261116120000_community_clubs_forums.sql','20261130180000_community_moderation.sql'])await f.db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
 // Synthetic accounts only: enough for a second page and every chart.
 for(let i=1;i<=30;i++){const uid='99999999-9999-4999-8999-'+String(i).padStart(12,'0'),n=String(i).padStart(2,'0');
  await f.db.query("insert into auth.users(id,email,email_confirmed_at,created_at,last_sign_in_at,raw_user_meta_data) values($1,$2,now(),now()-make_interval(days=>$3::int),case when $3::int%4=0 then null else now()-make_interval(days=>$3::int/3) end,$4)",[uid,'leitor'+n+'@example.invalid',5+i*9,JSON.stringify({username:'leitor_'+n,display_name:'Conta sintética '+n})]);
  for(let b=0;b<i%13;b++)await f.db.query("insert into public.user_library_items(user_id,kind,id,book_id,payload) values($1,'book',$2,$2,'{}')",[uid,'livro-'+b]);
  if(i%9===0){await f.db.query("update public.profiles set account_status='disabled' where id=$1",[uid]);await f.db.query("insert into aldus_admin_private.account_restrictions(user_id,kind,until_at,created_by) values($1,$2,$3,$4)",[uid,i===18?'banned':'paused',i===9?new Date(Date.now()+6*86400000).toISOString():null,f.ids.owner]);}
 }
 // One reported topic, by synthetic accounts; the queue must never show who reported it.
 await f.db.query("update public.profiles set username='autor_ficticio' where id=$1",[f.ids.user]);await f.db.query("update public.profiles set username='denunciante_ficticio' where id=$1",[f.ids.second]);
 await f.as('user');const topic=(await f.db.query("select public.community_create_thread('Título denunciado sintético','Texto sintético',true) as r")).rows[0].r;
 await f.as('second');await f.db.query("select public.community_report_content('thread',$1,'harassment','Detalhe sintético')",[topic]);await f.db.exec('reset role');
 const deletedFiles=[];
 const {createAccountAdminDeleteHandler}=loader()('supabase/functions/account-admin-delete/handler.ts');
 const exported=path.resolve('dist'),bundleName=fs.readdirSync(path.join(exported,'_expo/static/js/web')).find(n=>n.startsWith('entry-'));
 const bundle=fs.readFileSync(path.join(exported,'_expo/static/js/web',bundleName),'utf8'),project=bundle.match(/https:\/\/([a-z0-9-]+)\.supabase\.co/);assert.ok(project);
 // The pre-existing public legal contact can equal the bootstrap email. Authorization
 // must not use that address; the admin-specific source/transport suite checks this.
 let queue=Promise.resolve(),mutations=0,mfaReady=false;const removedFactors=[];
 // QR code como o Supabase devolve: SVG sem codificar, com "#" nas cores. Metade preta, para conferir se aparece mesmo.
 const QR='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#ffffff"/><rect width="100" height="200" fill="#000000"/></svg>';const challenges=new Map();
 await f.db.exec('reset role');await f.db.query("update auth.mfa_factors set status='unverified' where user_id=$1",[f.ids.owner]);
 const enqueue=task=>{const current=queue.then(task);queue=current.catch(()=>{});return current};
 const server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://fixture');const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
  if(u.pathname.startsWith('/fixture/auth/factors')){
   const uid=u.searchParams.get('uid');if(uid!==f.ids.owner){json({},403);return;}
   const chunks=[];for await(const c of req)chunks.push(c);const args=JSON.parse(Buffer.concat(chunks).toString()||'{}');
   if(u.pathname.endsWith('/challenge')){const id=crypto.randomUUID();challenges.set(id,Date.now()+60000);json({id,type:'totp',expires_at:Math.floor(Date.now()/1000)+60});return;}
   if(u.pathname.endsWith('/verify')){
    if((challenges.get(args.challenge_id)??0)<Date.now()||!TOTP.verify(args.code)){challenges.delete(args.challenge_id);json({code:422,error_code:'mfa_verification_failed',msg:'SYNTHETIC invalid TOTP'},422);return;}
    challenges.delete(args.challenge_id);await enqueue(async()=>{await f.db.exec('reset role');await f.db.query("update auth.mfa_factors set status='verified' where user_id=$1",[uid]);});mfaReady=true;
    const user={id:uid,aud:'authenticated',role:'authenticated',email:f.ownerEmail,email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString(),factors:[{id:uid,factor_type:'totp',status:'verified'}]};
    const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:uid,session_id:uid,aal:'aal2',exp:Math.floor(Date.now()/1000)+86400})).toString('base64url'),'fixture-signature'].join('.');
    json({access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:86400,user});return;
   }
   if(req.method==='DELETE'){const removed=u.pathname.split('/').pop();assert.notEqual(removed,uid,'A working factor is never removed');removedFactors.push(removed);json({id:removed});return;}
   json({id:uid,type:'totp',totp:{secret:TOTP.secret,uri:'otpauth://totp/ALDUS_SYNTHETIC?secret='+TOTP.secret,qr_code:QR}});return;
  }
  if(u.pathname.startsWith('/fixture/rpc/')){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const args=JSON.parse(Buffer.concat(chunks).toString()||'{}');
   let claims;try{claims=JSON.parse(Buffer.from((req.headers.authorization??'').split('.')[1],'base64url'))}catch{}
   const name=u.pathname.split('/').pop(),user=Object.keys(f.ids).find(key=>f.ids[key]===claims?.sub);
   // Configurações do painel que valem no app (02/12): leitura pública, também sem conta.
   if(name==='aldus_public_settings'){await enqueue(async()=>{await f.as(null);json((await f.db.query('select public.aldus_public_settings() as r')).rows[0].r);});return;}
   if(!user){json({},401);return;}
   await enqueue(async()=>{await f.as(user,user!=='owner'||mfaReady);try{
    let result;if(name==='aldus_admin_session')result=await f.session();
    else if(name==='aldus_admin_read')result=await f.read(args.p_section,args.p_filters);
    else if(name==='aldus_admin_change'){mutations++;result=await f.change(args.p_action,args.p_target,args.p_expected_revision,args.p_payload,{requestId:args.p_request_id,reason:args.p_reason,confirmation:args.p_confirmation});if(!result.ok)console.log('SYNTHETIC_CHANGE_REJECTED',JSON.stringify({action:args.p_action,expectedRevision:args.p_expected_revision,code:result.code}));}
    else if(name==='aldus_accounts_read')result=(await f.db.query('select public.aldus_accounts_read($1) as r',[JSON.stringify(args.p_filters)])).rows[0].r;
    else if(name==='aldus_account_overview')result=(await f.db.query('select public.aldus_account_overview($1) as r',[args.p_target])).rows[0].r;
    else if(name==='aldus_account_restriction')result=(await f.db.query('select public.aldus_account_restriction() as r')).rows[0].r;
    else if(name==='aldus_account_moderate'){mutations++;result=(await f.db.query('select public.aldus_account_moderate($1,$2,$3,$4,$5,$6,$7,$8) as r',[args.p_request_id,args.p_action,args.p_target,args.p_expected_revision,args.p_until,args.p_message,args.p_reason,args.p_confirmation])).rows[0].r;if(!result.ok)console.log('SYNTHETIC_MODERATION_REJECTED',args.p_action,result.code);}
    else if(name==='aldus_community_reports_read')result=(await f.db.query('select public.aldus_community_reports_read($1,$2) as r',[args.p_status,args.p_page])).rows[0].r;
    else if(name==='aldus_community_moderate'){mutations++;result=(await f.db.query('select public.aldus_community_moderate($1,$2,$3,$4,$5,$6,$7) as r',[args.p_request_id,args.p_kind,args.p_target,args.p_action,args.p_expected_revision,args.p_seen_until,args.p_reason])).rows[0].r;}
    else if(name==='account-admin-delete'){
     const handler=createAccountAdminDeleteHandler((_url,key)=>key==='fixture-service'?{auth:{admin:{deleteUser:async uid=>{await f.db.exec('reset role');await f.db.query('delete from auth.sessions where user_id=$1',[uid]);await f.db.query('delete from auth.users where id=$1',[uid]);return{error:null};}}},storage:{from:()=>({remove:async()=>({error:null})})}}
      :{rpc:async(_name,a)=>({data:(await f.db.query('select public.aldus_account_delete_authorize($1,$2,$3,$4,$5) as r',[a.p_request_id,a.p_target,a.p_expected_revision,a.p_reason,a.p_confirmation])).rows[0].r,error:null})},
      key=>({SUPABASE_URL:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',SUPABASE_ANON_KEY:'fixture-public'})[key],async(_s,uid)=>{deletedFiles.push(uid);return[];},'fixture');
     const answer=await handler(new Request('http://fixture',{method:'POST',headers:{'content-type':'application/json',authorization:req.headers.authorization},body:JSON.stringify(args)}));
     json(await answer.json(),answer.status);return;
    }
    else if(name==='aldus_app_notice')result=(await f.db.query('select public.aldus_app_notice() as v')).rows[0].v;
    else{json({},404);return;}if(name==='aldus_admin_read'&&mutations>0)await wait(150);json(result);
   }catch(error){json({code:error.code??'42501'},403);}});return;
  }
  let target=path.resolve(exported,'.'+decodeURIComponent(u.pathname));if(!target.startsWith(exported+path.sep)){res.writeHead(403);res.end();return;}
  if(!fs.existsSync(target)||fs.statSync(target).isDirectory())target=path.join(exported,u.pathname==='/'?'index.html':'app.html');
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg'})[path.extname(target)]??'application/octet-stream');fs.createReadStream(target).pipe(res);
 }catch(error){console.error(error);res.writeHead(500);res.end('Local fixture error')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'aldus-admin-browser-')),shots=path.resolve('.expo/admin-validation');fs.mkdirSync(shots,{recursive:true});
 const chrome=cp.spawn(process.env.SOURCE_LIBRARY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0','--window-size=1440,1000',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});let client;
 try{
  let port;for(let i=0;i<100;i++){const file=path.join(profile,'DevToolsActivePort');if(fs.existsSync(file)){port=fs.readFileSync(file,'utf8').split('\n')[0];break;}await wait(100);}assert.ok(port,'Chrome CDP must start');
  const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json();client=await cdp(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await client.command('Page.enable');await client.command('Runtime.enable');
  await client.command('Page.addScriptToEvaluateOnNewDocument',{source:`if(window.top===window){
   document.addEventListener('DOMContentLoaded',()=>{const banner=document.createElement('div');banner.textContent='HOMOLOGAÇÃO LOCAL — DADOS SINTÉTICOS — AUTH/STORAGE CONTROLADOS';banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:2147483647;background:#663c00;color:white;font:12px sans-serif;padding:5px;pointer-events:none';document.body.appendChild(banner);});
   setInterval(()=>{const b=[...document.querySelectorAll('[role="button"]')].find(e=>['Continuar','Entendi'].includes((e.getAttribute('aria-label')||e.textContent||'').trim()));if(b)b.click();},120);
   const ids=${JSON.stringify(f.ids)},identity=localStorage.getItem('fixture-admin-identity')||'owner',uid=ids[identity];
   const user={id:uid,aud:'authenticated',role:'authenticated',email:identity+'@example.invalid',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString(),factors:identity==='owner'&&!localStorage.getItem('fixture-totp-done')?[{id:'99999999-9999-4999-8999-999999999999',factor_type:'totp',status:'unverified',friendly_name:'Aldus Admin inacabada'}]:[{id:uid,factor_type:'totp',status:'verified',friendly_name:'SYNTHETIC'}]};
   const token=[btoa(JSON.stringify({alg:'HS256',typ:'JWT'})),btoa(JSON.stringify({sub:uid,aal:'aal2',exp:Math.floor(Date.now()/1000)+86400})),'fixture-signature'].join('.');
   localStorage.setItem('sb-${project[1]}-auth-token',JSON.stringify({access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user}));
   const originalFetch=window.fetch.bind(window);window.fetch=(input,options)=>{const url=typeof input==='string'?input:input.url;
    if(url.includes('/auth/v1/factors'))return originalFetch(location.origin+'/fixture/auth/factors'+url.split('/auth/v1/factors')[1]+'?uid='+uid,options).then(response=>{if(options&&options.method==='DELETE'&&response.ok)user.factors=[];if(url.endsWith('/verify')&&response.ok){localStorage.setItem('fixture-totp-done','1');user.factors=[{id:uid,factor_type:'totp',status:'verified'}];}return response;});
    if(url.includes('/auth/v1/user'))return Promise.resolve(new Response(JSON.stringify(user)));
    if(url.includes('/rest/v1/profiles'))return Promise.resolve(new Response(JSON.stringify({id:uid,username:'fixture_'+identity,display_name:'Local '+identity,role:'master',account_status:localStorage.getItem('fixture-blocked')?'disabled':'active'})));
    if(url.includes('/rest/v1/user_feature_overrides')||url.includes('/rest/v1/user_library_items'))return Promise.resolve(new Response('[]'));
    if(url.includes('/rest/v1/rpc/aldus_')||url.includes('/functions/v1/account-admin-delete')){if(localStorage.getItem('fixture-admin-offline'))return Promise.reject(Error('offline'));return originalFetch(location.origin+'/fixture/rpc/'+url.split('/').pop(),options);}
    if(url.includes('.supabase.co/'))return Promise.resolve(new Response('{}',{status:404}));
    if(/^https?:/.test(url)&&!url.startsWith(location.origin))return Promise.reject(Error('External requests blocked'));
    return originalFetch(input,options);
   };
  }`});
  const text=()=>client.evaluate('document.body?.innerText??""');
  const until=async snippet=>{const start=Date.now();while(Date.now()-start<45000){if((await text()).includes(snippet))return;await wait(100);}await shot('operation-error');throw Error('Missing '+snippet+': '+(await text()).slice(-1800));};
  const click=async label=>{const start=Date.now();let stable=0;while(Date.now()-start<12000){
   // React Native Web turns the press handler on just after aria-disabled goes away: click only a control seen enabled twice.
   const enabled=await client.evaluate(`(()=>{const el=[...document.querySelectorAll('[role="button"],[role="radio"]')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)});return !!el&&el.getAttribute('aria-disabled')!=='true'})()`);
   stable=enabled?stable+1:0;if(stable<2){await wait(100);continue;}
   const clicked=await client.evaluate(`(()=>{const el=[...document.querySelectorAll('[role="button"],[role="radio"]')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)});if(!el||el.getAttribute('aria-disabled')==='true')return false;el.click();return true})()`);if(clicked)return;await wait(100);}throw Error('Enabled control missing '+label+': '+(await text()).slice(0,2000));};
  const setInput=(label,value)=>client.evaluate(`(()=>{const el=document.querySelector('[aria-label='+CSS.escape(${JSON.stringify(label)})+']');if(!el)throw Error('Input missing');Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const input=async(label,value)=>{const start=Date.now();while(Date.now()-start<12000){if(await client.evaluate(`!!document.querySelector('[aria-label='+CSS.escape(${JSON.stringify(label)})+']')`))return setInput(label,value);await wait(100);}await shot('operation-error');throw Error('Input missing '+label+': '+(await text()).slice(-1200));};
  const navigate=async(route,identity)=>{if(identity)await client.evaluate(`localStorage.setItem('fixture-admin-identity',${JSON.stringify(identity)})`);await client.command('Page.navigate',{url:origin+route});};
  const shot=async name=>{const png=await client.command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(shots,name+'.png'),Buffer.from(png.data,'base64'));};
  const confirm=async target=>{await input('Motivo administrativo (mínimo 8 caracteres, sem dados sensíveis)','Local browser regression');await input('Digite CONFIRMAR '+target,'CONFIRMAR '+target);await click('Confirmar operação');await until('Alteração confirmada e auditada pelo servidor.');};
  await navigate('/admin');await until('Contas com mais livros');await until('A configuração anterior não foi concluída');
  await click('Denúncias');await until('Para ler a fila, confirme o código do autenticador');assert.ok(!(await text()).includes('denunciado sintético'),'Nothing reported before the second factor');await click('Usuários');
  assert.deepEqual(removedFactors,[]);await click('Começar de novo');await until('leia este QR code');assert.deepEqual(removedFactors,['99999999-9999-4999-8999-999999999999'],'The unfinished setup stops working first');
  const secretShown=async()=>(await text()).replace(/\s/g,'').includes(TOTP.secret);assert.equal(await secretShown(),false,'Key hidden until asked');
  const drawn=await client.evaluate(`(async()=>{const holder=document.querySelector('[aria-label="QR code para configurar o autenticador"]'),image=holder.querySelector('img')||holder;await image.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=20;const context=canvas.getContext('2d');context.drawImage(image,0,0,20,20);const box=holder.getBoundingClientRect();return {left:context.getImageData(4,10,1,1).data[0],right:context.getImageData(15,10,1,1).data[0],width:box.width,height:box.height,image:image.currentSrc.slice(0,26)}})()`);
  assert.deepEqual([drawn.left,drawn.right,drawn.width,drawn.height,drawn.image],[0,255,200,200,'data:image/svg+xml;charset'],'QR code really drawn: '+JSON.stringify(drawn));await shot('authenticator-desktop');
  for(const width of [390,320]){await client.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});await until('Abrir no autenticador');await wait(500);const fits=await client.evaluate(`({overflow:document.documentElement.scrollWidth>innerWidth,small:[...document.querySelectorAll('[role="button"]')].filter(e=>/autenticador|chave|Confirmar código/.test(e.getAttribute('aria-label')||'')).map(e=>e.getBoundingClientRect()).filter(r=>r.height<44||r.right>innerWidth).length})`);assert.deepEqual(fits,{overflow:false,small:0},width+' px');await client.evaluate(`document.querySelector('[aria-label="QR code para configurar o autenticador"]').scrollIntoView({block:'center'})`);await wait(300);await shot('authenticator-'+width);}
  await client.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await wait(600);
  await click('Não consigo ler: ver a chave');await until('não mande captura desta tela');assert.equal(await secretShown(),true);await click('Esconder a chave');
  await input('Código de 6 números',TOTP.secret);await until('Chave colada');assert.equal(await client.evaluate(`document.querySelector('[aria-label="Código de 6 números"]').value`),'');assert.equal(await secretShown(),false);await click('Apagar a chave');
  const invalid=[...Array(10)].map((_,i)=>String(i).padStart(6,'0')).find(code=>!TOTP.verify(code));
  await input('Código de 6 números',invalid);await click('Confirmar código');await until('Código errado ou vencido');assert.equal(mfaReady,false);
  // Pedido de 02/12: a chave colada confirma sem o aplicativo; o código sai dela no navegador e o servidor confere como sempre.
  await input('Código de 6 números',TOTP.secret.toLowerCase().match(/.{1,4}/g).join(' '));await until('Chave colada');await click('Confirmar com a chave');await until('Código confirmado pelo servidor.');assert.equal(await secretShown(),false);assert.equal(mfaReady,true);await until('Contas com mais livros');await shot('owner-desktop');
  assert.ok((await text()).includes('35 contas no total'));await click('Visão Geral');await until('Usuários cadastrados');
  assert.ok((await text()).includes('Aguardando integração de pagamentos'));assert.ok(!(await text()).includes('PRIVATE_CONTENT_CANARY'));
  assert.ok(await client.evaluate('!!document.querySelector(\'[data-testid="admin-sidebar"]\')'),'Desktop sidebar');
  assert.ok(!(await text()).includes('R$ 0'),'No invented financial zero');
  assert.ok(await client.evaluate('!(/\\b(OWNER|ADMIN|Free|Storage|Churn)\\b/.test(document.querySelector(\'[data-testid="admin-shell"]\').innerText))'),'Administrative labels in pt-BR');
  assert.ok(await client.evaluate('document.documentElement.scrollWidth<=window.innerWidth+2'),'Desktop responsive width');
  await client.evaluate("localStorage.setItem('@kindle/appTheme','light')");await client.command('Page.reload');await until('Contas com mais livros');
  assert.ok(await client.evaluate('Number(getComputedStyle(document.querySelector(\'[data-testid="admin-shell"]\')).backgroundColor.match(/\\d+/)[0])>200'),'Light theme applies saved preference');await shot('owner-desktop-light');
  await client.evaluate("localStorage.setItem('@kindle/appTheme','dark')");await client.command('Page.reload');await until('Contas com mais livros');
  for(const [label,ready] of [['Assinaturas','Assinaturas e financeiro'],['Armazenamento','Armazenamento privado'],['Métricas','Cadastros por dia'],['Administradores','UUID da conta a promover'],['Auditoria','Auditoria administrativa'],['Saúde do Sistema','Banco de dados: conexão confirmada']]){await click(label);await until(ready);await click('Atualizar dados');await until(ready);}
  // Report queue: only what was reported, never who reported it; hide, restore and close.
  const hidden=()=>new Promise((resolve,reject)=>{enqueue(async()=>{await f.db.exec('reset role');resolve((await f.db.query('select hidden_at is not null as h from public.community_threads where id=$1',[topic])).rows[0].h);}).catch(reject);});
  const internal='Motivo interno (mínimo 8 caracteres, só na auditoria)';
  await click('Denúncias');await until('Título denunciado sintético');for(const words of ['Texto sintético','Assédio','Detalhe sintético','@autor_ficticio'])assert.ok((await text()).includes(words),words);assert.ok(!(await text()).includes('denunciante_ficticio'));await shot('reports-desktop');
  for(const w of [390,320]){await client.command('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});await wait(500);assert.ok(await client.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),'Report queue at '+w);
   assert.ok(await client.evaluate(`[...document.querySelectorAll('[data-testid="admin-shell"] [role="button"]')].every(e=>{const r=e.getBoundingClientRect();return !r.width||(r.height>=43.5&&r.right<=innerWidth-8&&r.left>=8)})`),'Queue targets at '+w);await client.evaluate("[...document.querySelectorAll('[dir=auto]')].find(e=>e.textContent==='Título denunciado sintético').scrollIntoView({block:'center'})");await wait(200);await shot('reports-'+w);}
  await client.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await wait(400);
  await click('Ocultar publicação');await input(internal,'Local browser regression');await wait(200);await shot('report-dialog');await click('Confirmar: Ocultar publicação');await until('Nenhuma denúncia aberta.');assert.equal(await hidden(),true);
  await click('Encerradas');await until('Oculta pela moderação.');await click('Restaurar publicação');await input(internal,'Local browser regression');await click('Confirmar: Restaurar publicação');
  for(let i=0;i<50&&await hidden();i++)await wait(100);assert.equal(await hidden(),false);await until('Título denunciado sintético');
  await enqueue(async()=>{await f.as('second');await f.db.query("select public.community_report_content('thread',$1,'spam','De novo')",[topic]);await f.db.exec('reset role');});
  await click('Abertas');await until('De novo');await click('Encerrar sem ocultar');await input(internal,'Local browser regression');await click('Confirmar: Encerrar sem ocultar');await until('Nenhuma denúncia aberta.');assert.equal(await hidden(),false);
  await enqueue(async()=>{await f.db.exec('reset role');const rows=(await f.db.query('select action,outcome,changes from public.aldus_admin_audit where resource=$1 order by id',['community:thread:'+topic])).rows;assert.deepEqual(rows.map(r=>[r.action,r.outcome]),[['community_hide','success'],['community_restore','success'],['community_close','success']]);assert.ok(!JSON.stringify(rows).includes('sintético'),'The audit never keeps the text');});
  await click('Usuários');await until('Contas com mais livros');
  // Charts filter the list and the summary together; a second tap clears.
  await click('Situação: Banidas, 1 (3%)');await until('1 conta com os filtros aplicados');assert.ok((await text()).includes('leitor_18'));await shot('accounts-filtered');
  await click('Limpar filtros');await until('35 contas no total');await click('Usuários: próxima página');await until('Página 2 de 2');await click('Usuários: página anterior');await until('Página 1 de 2');
  await client.evaluate("[...document.querySelectorAll('[role=heading]')].find(e=>e.textContent==='Usuários'&&e.getBoundingClientRect().height)?.scrollIntoView()");await client.evaluate("document.querySelector('[aria-label=\"Ordenar contas\"]').scrollIntoView()");await wait(300);await shot('accounts-list');
  const find=async value=>{await input('Nome, usuário, e-mail ou identificador',value);await click('Pesquisar usuários');await until('1 conta com os filtros aplicados');};
  const reasonLabel='Motivo interno (mínimo 8 caracteres, só na auditoria)';
  await find('unverified@');await click('Gerenciar '+f.ids.unverified);await until('Para excluir, primeiro pause ou bana a conta.');
  await click('Pausar conta');await until('Duração da pausa');await click('30 dias');await input('Mensagem para a pessoa (opcional, ela vai ler)','Pausa de teste.');await input(reasonLabel,'Local browser regression');await wait(200);await shot('pause-dialog');
  await click('Confirmar: Pausar conta');await until('Conta pausada.');await until('Volta em');await shot('account-360-paused');
  await click('Reativar conta');await input(reasonLabel,'Local browser regression');await click('Confirmar: Reativar conta');await until('Conta reativada.');
  await click('Banir conta');await input(reasonLabel,'Local browser regression');await input('Para confirmar, digite: BANIR unverified@example.invalid','BANIR unverified@example.invalid');await click('Confirmar: Banir conta');await until('Conta banida.');
  await click('Desfazer banimento');await input(reasonLabel,'Local browser regression');await click('Confirmar: Desfazer banimento');await until('Banimento desfeito.');
  await click('Pausar conta');await click('Sem prazo');await input(reasonLabel,'Local browser regression');await click('Confirmar: Pausar conta');await until('Sem prazo para voltar');
  await click('Excluir conta');await input(reasonLabel,'Local browser regression');await input('Para confirmar, digite: EXCLUIR unverified@example.invalid','EXCLUIR unverified@example.invalid');await wait(200);await shot('delete-dialog');
  await click('Confirmar: Excluir para sempre');await until('Conta excluída.');
  await enqueue(async()=>{await f.db.exec('reset role');assert.equal((await f.db.query('select 1 from auth.users where id=$1',[f.ids.unverified])).rows.length,0);assert.equal((await f.db.query("select count(*)::int as n from public.aldus_admin_audit where action='account_deleted' and actor=$1",[f.ids.owner])).rows[0].n,1);});
  assert.deepEqual([...new Set(deletedFiles)],[f.ids.unverified]);await click('Limpar filtros');await until('34 contas no total');
  await find(f.ids.user);await click('Gerenciar autor_ficticio');await until('Visão 360');assert.ok(!(await text()).includes('LEGACY_'));await shot('account-360');
  await click('Gerenciar benefícios');await click('Conceder Pro temporário');await until('Digite CONFIRMAR');await confirm(f.ids.user);
  await enqueue(async()=>{await f.as('owner');const detail=await f.read('user',{id:f.ids.user});assert.equal(detail.data.subscription.grant_source,'trusted_backend');assert.ok(detail.data.subscription.ends_at);});
  await click('Revogar benefício Pro');await confirm(f.ids.user);await enqueue(async()=>{await f.as('owner');assert.equal((await f.read('user',{id:f.ids.user})).data.subscription.status,'revoked');});
  await click('Conceder Pro temporário');await confirm(f.ids.user);
  await click('Preparar concessão premium');await confirm(f.ids.user);await enqueue(async()=>{await f.as('owner');assert.equal((await f.read('user',{id:f.ids.user})).data.features.premium_future,true);});
  await click('Voltar para a lista');await click('Limpar filtros');await until('34 contas no total');
  for(const w of [390,320]){await client.command('Emulation.setDeviceMetricsOverride',{width:w,height:844,deviceScaleFactor:1,mobile:true});await wait(500);assert.ok(await client.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),'Accounts panel at '+w);
   assert.ok(await client.evaluate(`[...document.querySelectorAll('[data-testid="admin-shell"] [role="button"]')].every(e=>{const r=e.getBoundingClientRect();return !r.width||(r.height>=43.5&&r.right<=innerWidth-8&&r.left>=8)})`),'Targets of at least 44 px inside the screen at '+w);await shot('accounts-'+w);}
  await click('Gerenciar autor_ficticio');await until('Visão 360');await wait(300);assert.ok(await client.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),'360 view at 320');await shot('account-360-320');
  await client.evaluate(`document.querySelectorAll('[dir=auto]').forEach(e=>{const s=getComputedStyle(e);e.style.fontSize=(parseFloat(s.fontSize)*1.4)+'px';e.style.lineHeight='1.5'})`);assert.ok(await client.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),'360 view with large text');await shot('account-360-large-text');
  await client.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await wait(400);
  await click('Administradores');await until('UUID da conta a promover');await input('UUID da conta a promover',f.ids.second);await click('Conceder associação administrativa');await confirm(f.ids.second);await click('Revogar associação '+f.ids.second);await confirm(f.ids.second);
  await enqueue(async()=>{await f.as('owner');assert.equal((await f.read('members')).data.rows.find(m=>m.user_id===f.ids.second).active,false);});
  await click('Planos e Preços');await until('Nome comercial Pro');await input('Preço mensal em centavos Pro (vazio = indefinido)','3490');await input('Preço anual em centavos Pro (vazio = indefinido)','34900');await click('Salvar plano Pro');await confirm('pro');
  await enqueue(async()=>{await f.as('owner');assert.equal((await f.read('plans')).data.rows.find(p=>p.id==='pro').price_brl_centavos,3490);});
  await click('Configurações');await until('Aviso do aplicativo · Não definido');await shot('settings-summary');await click('Aviso do aplicativo · Não definido');await until('Conteúdo da configuração');await shot('settings-editor');await input('Conteúdo da configuração','Aviso controlado do painel');await click('Revisar alteração');await confirm('app.notice');
  await navigate('/settings');await until('Aviso controlado do painel');await until('Aldus Admin');await shot('reader-settings-desktop');
  await client.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await shot('reader-settings-mobile');
  await click('Legal e informações');await until('Sobre o Aldus Reader');await shot('reader-legal-mobile');assert.ok((await text()).includes('Licenças de terceiros'));
  await navigate('/settings');await until('Aldus Admin');await click('Tema do aplicativo');await until('Claro ou escuro');await click('Claro');await shot('reader-theme-light');await click('Escuro');await shot('reader-theme-dark');
  await navigate('/settings');await until('Aldus Admin');
  await client.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await client.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.ok(await client.evaluate(`['button','radio','link'].includes(document.activeElement?.getAttribute('role'))`));
  await client.evaluate(`document.querySelectorAll('[dir=auto]').forEach(e=>{const s=getComputedStyle(e);e.style.fontSize=(parseFloat(s.fontSize)*1.4)+'px';e.style.lineHeight='1.5'})`);
  assert.ok(await client.evaluate('document.documentElement.scrollWidth<=innerWidth+2'));await shot('reader-settings-large-text');
  await navigate('/settings');await until('Aldus Admin');await click('Aldus Admin');await until('Contas com mais livros');
  await client.command('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
  await click('Configurações');await until('Aviso do aplicativo · Aviso controlado do painel');await click('Aviso do aplicativo · Aviso controlado do painel');await click('Histórico de revisões');await click('Restaurar revisão 0');await confirm('app.notice');
  await enqueue(async()=>{await f.as('owner');assert.equal((await f.read('settings')).data.rows.find(v=>v.key==='app.notice').value,'');});
  await click('Visão Geral');await until('Usuários cadastrados');
  await client.command('Emulation.setDeviceMetricsOverride',{width:430,height:932,deviceScaleFactor:1,mobile:true});await shot('owner-mobile');
  assert.ok(await client.evaluate('document.documentElement.scrollWidth<=window.innerWidth+2'),'Mobile responsive width');
  await click('Abrir navegação');await until('Navegação administrativa');await click('Auditoria');await until('Pesquisar nesta página da auditoria');
  await navigate('/admin','admin');await until('Papel verificado: Administrador');await until('Contas com mais livros');assert.equal(await client.evaluate(`!!document.querySelector('[aria-label="Denúncias"]')`),false,'No queue without users.write');assert.ok(!(await text()).includes('Planos e Preços'));assert.ok(!(await text()).includes('Administradores'));await shot('delegated-admin');
  await navigate('/admin','user');await until('Acesso administrativo indisponível');assert.ok(!(await text()).includes('Contas com mais livros'));await shot('direct-route-denied');
  await navigate('/settings','user');await until('Conta e plano');await wait(500);assert.ok(!(await text()).includes('Abrir Aldus Admin'));
  // Configurações valendo (02/12): o dono liga o aviso de manutenção e desliga a Comunidade; quem não é admin vê a faixa, sem aba nem atalho da Comunidade.
  assert.ok((await text()).includes('Comunidade literária'),'Comunidade ligada: atalho nos Ajustes');
  const setPublic=async(values)=>enqueue(async()=>{await f.as('owner');for(const [key,value] of Object.entries(values)){const row=(await f.read('settings')).data.rows.find(r=>r.key===key);const r=await f.change('setting',key,row.revision,{value});assert.equal(r.ok,true,key+' '+JSON.stringify(r));}});
  await setPublic({'operation.maintenance_notice':'Manutenção de teste às 22h','features.community_enabled':false});
  await navigate('/settings','user');await until('Manutenção de teste às 22h');await wait(500);
  assert.ok(!(await text()).includes('Comunidade literária'),'atalho some');assert.equal(await client.evaluate(`[...document.querySelectorAll('a,[role="tab"],[role="link"],[role="button"]')].filter(e=>e.offsetParent!==null&&/^Comunidade$/.test((e.getAttribute('aria-label')||e.textContent||'').trim())).length`),0,'aba some');
  for(const width of [390,320]){await client.command('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:true});await wait(400);assert.ok(await client.evaluate('document.documentElement.scrollWidth<=window.innerWidth+2'),'faixa cabe em '+width);}
  await shot('public-settings-maintenance');await client.command('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
  await navigate('/community','user');await until('Comunidade desligada');
  await setPublic({'operation.maintenance_notice':'','features.community_enabled':true});
  await navigate('/settings','user');await until('Comunidade literária');assert.ok(!(await text()).includes('Manutenção de teste'),'aviso apagado some');
  // What a paused person sees on the site after signing in.
  await enqueue(async()=>{await f.as('owner');const revision=(await f.read('user',{id:f.ids.second})).data.revision;await f.db.exec('reset role');await f.db.query('delete from public.aldus_admin_members where user_id=$1',[f.ids.second]);await f.as('owner');
   const r=(await f.db.query('select public.aldus_account_moderate($1,$2,$3,$4,$5,$6,$7,null) as r',[crypto.randomUUID(),'pause',f.ids.second,revision,new Date(Date.now()+7*86400000).toISOString(),'Pausa de teste: volte na semana que vem.','Motivo interno PRIVADO'])).rows[0].r;assert.equal(r.ok,true);});
  await client.evaluate("localStorage.setItem('fixture-blocked','1')");await navigate('/auth/continue','second');await until('Conta pausada');await until('Pausa de teste: volte na semana que vem.');assert.ok(!(await text()).includes('PRIVADO'));await shot('blocked-account-mobile');
  await client.evaluate("localStorage.removeItem('fixture-blocked')");
  await navigate('/admin','owner');await until('Contas com mais livros');await enqueue(async()=>{await f.db.exec('reset role');await f.db.query('delete from auth.sessions where user_id=$1',[f.ids.owner]);});
  await click('Revalidar permissões');await until('Acesso administrativo indisponível');
  await client.evaluate("localStorage.setItem('fixture-admin-offline','1')");await client.command('Page.reload');await until('Acesso administrativo indisponível');assert.ok(!(await text()).includes('Contas com mais livros'));
  assert.ok(mutations>=3);assert.equal(challenges.size,0,'Challenges consumed after successful verification');console.log('PASS exported Admin Web -> controlled HTTP -> PostgreSQL/PGlite: all ten sections, synthetic TOTP enroll/wrong code/pasted key, owner/delegated role/Pro denial, session revocation/offline, audited Pro grant/revoke, report queue (second factor first, only what was reported, hide, restore, reopen, close; 320/390 px), accounts panel with chart filters and paging, pause/reactivate/ban/unban/delete, 360 view at 320/390 px and large text, blocked-account notice, entitlement, admin grant/revoke, price/config/rollback forms, Settings notice and desktop/mobile. Auth and Storage are fixtures, not managed-service proof; screenshots .expo/admin-validation.');
 }finally{client?.close();chrome.kill();await wait(350);server.closeAllConnections();await new Promise(r=>server.close(r));await queue;await f.db.close();if(fs.existsSync(profile)&&path.dirname(fs.realpathSync(profile)).toLowerCase()===fs.realpathSync(os.tmpdir()).toLowerCase()&&path.basename(profile).startsWith('aldus-admin-browser-'))try{fs.rmSync(profile,{recursive:true,maxRetries:5,retryDelay:100})}catch{}}
})().catch(error=>{console.error(error);process.exitCode=1});
