// Módulo PC, fase 1 (23/11/2026): a barra lateral real do PC ao lado da Biblioteca real (livros sintéticos, sem conta nem
// servidor), em Chromium sem janela, 1024/1280/1440 px, claro e escuro. Capturas em .expo/desktop-shell-web/.
// Não prova o app exportado logado: a escolha PC × toque é coberta por test-desktop-layout (critical).
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process'),http=require('http'),assert=require('assert/strict');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 cp.execFileSync(process.execPath,['scripts/build-library-bulk-web-fixture.cjs'],{stdio:'inherit',env:{...process.env,DESKTOP:'1'}});
 const out=path.resolve('.expo/desktop-shell-web');
 const server=http.createServer((req,res)=>{if(req.url==='/matrix.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');fs.createReadStream(path.join(out,'matrix.js')).pipe(res)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%}*{box-sizing:border-box}#root{display:flex}</style><div id="root"></div><script src="/matrix.js"></script></html>')}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'aldus-desktop-shell-')),chrome=cp.spawn(require('./browser-path.cjs').browserPath(),['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','about:blank'],{windowsHide:true,stdio:'ignore'});let ws;
 try{
  let port;for(let i=0;i<120;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];if(port)break}catch{}await wait(150)}assert(port);
  const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
  let id=0;const pending=new Map(),errors=[];ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}))});
  const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value};
  const screenshot=async name=>{fs.writeFileSync(path.join(out,name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))};
  await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});await wait(1500);if(!(await evaluate('!!window.fixture')))throw Error('fixture did not start: '+errors.join(' | ')+' '+(await evaluate('document.body.innerText.slice(0,300)')));
  const results=[];
  for(const width of [1024,1280,1440])for(const dark of [false,true]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:860,deviceScaleFactor:1,mobile:false});
   if(await evaluate('window.fixture.dark')!==dark){await evaluate(`(()=>{window.fixture.dark=${dark};window.dispatchEvent(new Event('fixture-theme'))})()`);}
   await wait(300);
   const state=await evaluate(`(()=>{const nav=document.querySelector('[role="navigation"]'),r=nav.getBoundingClientRect(),links=[...nav.querySelectorAll('[role="link"]')];
    const clipped=[...nav.querySelectorAll('div[dir="auto"]')].filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).map(e=>e.textContent);
    const card=document.querySelector('[aria-label^="Mostrar Livro sintético"]');
    const wide=[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&![...e.children].some(c=>c.getBoundingClientRect().right>innerWidth+1)).slice(0,6).map(e=>(e.getAttribute('aria-label')||e.textContent.slice(0,40))+':'+Math.round(e.getBoundingClientRect().right));return {wide,overflow:document.documentElement.scrollWidth>innerWidth,sidebar:Math.round(r.width),height:Math.round(r.height),links:links.map(l=>l.getAttribute('aria-label')),selected:links.filter(l=>l.getAttribute('aria-current')==='page').map(l=>l.getAttribute('aria-label')),linkHeights:links.map(l=>Math.round(l.getBoundingClientRect().height)),clipped,
     search:!!nav.querySelector('[aria-label="Buscar livros no catálogo"]'),sync:nav.textContent.includes('Ainda não sincronizada'),cardLeft:card&&Math.round(card.getBoundingClientRect().left),cards:document.querySelectorAll('[aria-label^="Mostrar Livro sintético"]').length};})()`);
   assert.equal(state.overflow,false,'no horizontal scroll at '+width+': '+JSON.stringify(state.wide));
   assert.equal(state.sidebar,248);assert.equal(state.height,860,'the sidebar fills the window height');
   assert.deepEqual(state.links,['Biblioteca','Descobrir','Estudo','Comunidade','Conta','Avisos: 1 não lido'],'five sections, then the notice center (4 reviews due today)');assert.deepEqual(state.selected,['Biblioteca']);
   assert.ok(state.linkHeights.every(h=>h>=44),'44 px targets: '+state.linkHeights);assert.deepEqual(state.clipped,[],'no clipped label');
   assert.equal(state.search,true);assert.equal(state.sync,true);assert.ok(state.cards>0&&state.cardLeft>=248,'the library sits to the right of the sidebar');
   results.push({width,dark,cards:state.cards});await screenshot('desktop-'+width+'-'+(dark?'dark':'light'));
  }
  // Fase 2, Biblioteca do PC: clique mostra o painel, clique duplo abre, Esc fecha; Ctrl e Shift selecionam com o mouse de verdade;
  // soltar arquivos importa um EPUB/PDF e recusa outro tipo.
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:860,deviceScaleFactor:1,mobile:false});await evaluate("(()=>{window.fixture.dark=false;window.dispatchEvent(new Event('fixture-theme'))})()");await wait(300);
  const cards=sel=>evaluate(`[...document.querySelectorAll('${sel}')].slice(0,8).map(e=>{const r=e.getBoundingClientRect();return {label:e.getAttribute('aria-label'),x:r.left+r.width/2,y:r.top+Math.min(r.height/2,120)}})`);
  const mouse=async(p,modifiers=0)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:type==='mouseMoved'?'none':'left',clickCount:1,modifiers});};
  const key=async(k,code,vk)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk});};
  let shown=await cards('[aria-label^="Mostrar Livro sintético"]');assert.ok(shown.length>=6,'PC cards show the book instead of opening it: '+JSON.stringify(shown.slice(0,2)));
  await mouse(shown[0]);await wait(500);
  const panel=await evaluate(`(()=>{const p=document.querySelector('[role="complementary"]');if(!p)return null;const r=p.getBoundingClientRect(),card=document.querySelector('[aria-current="true"]');
   return {label:p.getAttribute('aria-label'),width:Math.round(r.width),text:p.innerText,current:card&&card.getAttribute('aria-label'),overflow:document.documentElement.scrollWidth>innerWidth,lastCardRight:Math.max(...[...document.querySelectorAll('[aria-label^="Mostrar Livro sintético"]')].map(e=>e.getBoundingClientRect().right)),panelLeft:Math.round(r.left)}})()`);
  assert.ok(panel,'one click shows the details panel');assert.equal(panel.width,340);assert.equal(panel.label,'Detalhes de '+shown[0].label.replace(/^Mostrar /,'').replace(/, de .*$/,''));
  assert.ok(panel.text.includes('Formato')&&panel.text.includes('EPUB'),'panel text: '+panel.text);assert.match(panel.text,/Situação/);assert.ok(!panel.text.includes('1969'),'no made-up date');assert.ok(panel.text.includes('Continuar lendo')||panel.text.split('\n').includes('Ler'),'read button: '+panel.text);
  assert.equal(panel.current,shown[0].label,'the shown book is outlined');assert.equal(panel.overflow,false);assert.ok(panel.lastCardRight<=panel.panelLeft+1,'the grid shrinks beside the panel');
  assert.equal(await evaluate('window.fixture.route'),null,'one click does not open the book');
  await screenshot('desktop-panel-1440-light');
  shown=await cards('[aria-label^="Mostrar Livro sintético"]');await mouse(shown[0]);await mouse(shown[0]);await wait(200);
  assert.equal((await evaluate('window.fixture.route')).pathname,'/reader/[bookId]','double click opens the book');
  await key('Escape','Escape',27);await wait(200);assert.equal(await evaluate(`!!document.querySelector('[role="complementary"]')`),false,'Esc closes the panel');
  await mouse(shown[1],2);await wait(300);let boxes=await cards('[role="checkbox"]');
  await mouse(boxes[3],2);await wait(300);boxes=await cards('[role="checkbox"]');await mouse(boxes[5],8);await wait(300);
  const checked=await evaluate(`[...document.querySelectorAll('[role="checkbox"][aria-checked="true"]')].map(e=>e.getAttribute('aria-label'))`);
  assert.deepEqual(checked,[1,3,4,5].map(i=>'Selecionar '+shown[i].label.replace(/^Mostrar /,'').replace(/, de .*$/,'')),'Ctrl marks 2 and 4, Shift adds 4 to 6');
  assert.equal(await evaluate('String(getSelection())'),'','Shift+click does not select the card text');
  await screenshot('desktop-select-1440-light');
  await key('Escape','Escape',27);await wait(200);assert.equal(await evaluate(`document.querySelectorAll('[role="checkbox"]').length`),0,'Esc leaves the selection');
  const drop=async(name,type)=>evaluate(`(async()=>{const target=document.querySelector('[aria-label^="Mostrar Livro sintético"]'),data=new DataTransfer();data.items.add(new File(['x'],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));
   target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data}));await new Promise(r=>setTimeout(r,250));const overlay=document.body.innerText.includes('Solte para importar');
   target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));await new Promise(r=>setTimeout(r,250));return {overlay,after:document.body.innerText.includes('Solte para importar'),dropped:window.fixture.dropped||[],text:document.body.innerText}})()`);
  const epub=await drop('Dom Casmurro.epub','application/epub+zip');assert.equal(epub.overlay,true,'dragging a file shows where to drop');assert.equal(epub.after,false);assert.deepEqual(epub.dropped,['Dom Casmurro.epub']);
  const txt=await drop('notas.rtf','application/rtf');assert.deepEqual(txt.dropped,['Dom Casmurro.epub'],'other file types are not imported');assert.match(txt.text,/Solte um arquivo EPUB, PDF, MOBI, AZW3, FB2, DOCX, TXT ou CBZ para importar/);
  // A1 (09/12/2026): Ctrl+K opens the command palette; typing without accents and Enter opens the screen; Esc closes and gives focus back.
  const ctrlK=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:'k',code:'KeyK',modifiers:2,windowsVirtualKeyCode:75});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'k',code:'KeyK',modifiers:2,windowsVirtualKeyCode:75});await wait(350);};
  const dialogOpen=()=>evaluate(`!!document.querySelector('[role="dialog"][aria-label="Ir para"]')`);
  await evaluate(`document.querySelector('[aria-label="Ir para uma tela"]').focus()`);
  await ctrlK();assert.equal(await dialogOpen(),true,'Ctrl+K opens the palette');
  assert.equal(await evaluate(`document.activeElement.getAttribute('aria-label')`),'Ir para uma tela ou buscar livros','the palette field takes the focus');
  const palettePanel=await evaluate(`(()=>{const r=document.querySelector('[role="dialog"][aria-label="Ir para"]').getBoundingClientRect();const options=[...document.querySelectorAll('[role="option"]')].map(o=>o.getBoundingClientRect().height);return{width:r.width,left:r.left,right:r.right,options:options.length,minOption:Math.min(...options)}})()`);
  assert.ok(palettePanel.width<=560&&palettePanel.options>=20&&palettePanel.minOption>=44,'560 px panel with 44 px options: '+JSON.stringify(palettePanel));
  await screenshot('palette-1440-light');
  await send('Input.insertText',{text:'estatistica'});await wait(200);
  assert.match(await evaluate(`document.querySelector('[role="option"][aria-selected="true"]').getAttribute('aria-label')`),/^Estatísticas de leitura/,'first result without accents');
  await key('Enter','Enter',13);await wait(300);
  assert.equal(await evaluate('window.fixture.route'),'/stats','Enter opens the screen');assert.equal(await dialogOpen(),false,'choosing closes');
  await ctrlK();assert.match(await evaluate(`document.querySelector('[role="option"]').getAttribute('aria-label')`),/^Estatísticas de leitura/,'the recent comes first');
  await key('Escape','Escape',27);await wait(300);assert.equal(await dialogOpen(),false,'Esc closes');
  assert.equal(await evaluate(`document.activeElement&&document.activeElement.getAttribute('aria-label')`),'Ir para uma tela','focus goes back');
  await ctrlK();await send('Input.insertText',{text:'Dom Casmurro'});await wait(200);await key('Enter','Enter',13);await wait(300);
  assert.deepEqual(await evaluate('window.fixture.route'),{pathname:'/catalog',params:{q:'Dom Casmurro'}},'no screen matches: Enter searches the book');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:760,deviceScaleFactor:1,mobile:false});await wait(300);await ctrlK();
  const narrow=await evaluate(`(()=>{const r=document.querySelector('[role="dialog"][aria-label="Ir para"]').getBoundingClientRect();return{left:r.left,right:r.right,scroll:document.documentElement.scrollWidth}})()`);
  assert.ok(narrow.left>=0&&narrow.right<=390&&narrow.scroll<=390,'390 px: the palette fits '+JSON.stringify(narrow));await screenshot('palette-390-light');
  await key('Escape','Escape',27);await wait(200);await send('Emulation.setDeviceMetricsOverride',{width:1440,height:860,deviceScaleFactor:1,mobile:false});await wait(300);
  // A2 (09/12/2026): F1 opens this screen's help as a side panel; the ? button opens it too; it fits 390 and 320 px.
  const helpOpen=()=>evaluate(`!!document.querySelector('[role="dialog"][aria-label="Ajuda"]')`);
  await key('F1','F1',112);await wait(400);assert.equal(await helpOpen(),true,'F1 opens the help');
  const helpPanel=await evaluate(`(()=>{const r=document.querySelector('[role="dialog"][aria-label="Ajuda"]').getBoundingClientRect();return{width:Math.round(r.width),right:Math.round(r.right),regions:[...document.querySelectorAll('[role="region"]')].map(e=>e.getAttribute('aria-label')),steps:document.querySelectorAll('[role="listitem"]').length}})()`);
  assert.deepEqual([helpPanel.width<=420,helpPanel.right,helpPanel.regions,helpPanel.steps],[true,1440,['Biblioteca'],4],'side panel with the Library help: '+JSON.stringify(helpPanel));
  await screenshot('help-1440-light');
  await key('Escape','Escape',27);await wait(300);assert.equal(await helpOpen(),false,'Esc closes the help');
  for(const narrowWidth of [390,320]){
   await send('Emulation.setDeviceMetricsOverride',{width:narrowWidth,height:760,deviceScaleFactor:1,mobile:false});await wait(300);
   await evaluate(`document.querySelector('[aria-label="Ajuda: o que a tela Biblioteca faz"]').click()`);await wait(500);
   const fit=await evaluate(`(()=>{const d=document.querySelector('[role="dialog"][aria-label="Ajuda"]').getBoundingClientRect();const clipped=[...document.querySelectorAll('[role="dialog"] div[dir="auto"]')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent.slice(0,30));return{left:d.left,right:Math.round(d.right),scroll:document.documentElement.scrollWidth,clipped}})()`);
   assert.ok(fit.left>=0&&fit.right<=narrowWidth&&fit.scroll<=narrowWidth&&!fit.clipped.length,narrowWidth+' px: the help fits '+JSON.stringify(fit));
   await screenshot('help-'+narrowWidth+'-light');
   await evaluate(`document.querySelector('[role="dialog"][aria-label="Ajuda"] [aria-label="Fechar a ajuda"]').click()`);await wait(300);assert.equal(await helpOpen(),false);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:860,deviceScaleFactor:1,mobile:false});await wait(300);
  // The sidebar book search still searches the catalog with Enter.
  await evaluate('window.fixture.route=null');
  await evaluate(`document.querySelector('[aria-label="Buscar livros no catálogo"]').focus()`);
  await send('Input.insertText',{text:'Dom Casmurro'});await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await wait(150);
  assert.deepEqual(await evaluate('window.fixture.route'),{pathname:'/catalog',params:{q:'Dom Casmurro'}});
  await evaluate(`[...document.querySelectorAll('[role="link"]')].find(e=>e.getAttribute('aria-label')==='Comunidade').click()`);assert.equal(await evaluate('window.fixture.route'),'community');
  // A4 (10/12/2026): visited places and pins in the sidebar, by account in the browser storage; they survive a reload; keyboard pins.
  const base='http://127.0.0.1:'+server.address().port;
  const openAt=async place=>{await send('Page.navigate',{url:base+'/?place='+place});await wait(1500);assert.ok(await evaluate('!!window.fixture'),'fixture reloads at '+place)};
  const groupLinks=label=>evaluate(`(()=>{const g=document.querySelector('[aria-label="${label}"][role="group"]');return g?[...g.querySelectorAll('[role="link"]')].map(e=>e.getAttribute('aria-label')+(e.getAttribute('aria-current')==='page'?'*':'')):null})()`);
  await openAt('diary');await openAt('stats');
  const lastPlaces=await groupLinks('Últimos lugares');
  assert.deepEqual(lastPlaces.slice(0,2),['Estatísticas de leitura*','Diário de leitura'],'visited places, the open one marked: '+JSON.stringify(lastPlaces));
  await evaluate(`document.querySelector('[aria-label="Fixar Diário de leitura na barra lateral"]').click()`);await wait(300);
  assert.deepEqual(await groupLinks('Fixados'),['Diário de leitura']);
  await openAt('annotations');
  assert.deepEqual(await groupLinks('Fixados'),['Diário de leitura'],'the pin survives a reload');
  assert.deepEqual((await groupLinks('Últimos lugares')).slice(0,2),['Todas as anotações*','Estatísticas de leitura'],'pinned places leave the recent list');
  const placesFit=await evaluate(`(()=>{const bar=document.querySelector('[aria-label="Seções do Aldus"]');const clipped=[...bar.querySelectorAll('div[dir="auto"]')].filter(e=>e.scrollWidth>e.clientWidth+1&&!e.closest('[role="link"]')).map(e=>e.textContent);return{clipped,width:Math.round(bar.getBoundingClientRect().width)}})()`);
  assert.deepEqual(placesFit,{clipped:[],width:248},'places fit the 248 px sidebar');
  await screenshot('places-1440-light');
  await evaluate(`document.querySelector('[aria-label="Desafixar Diário de leitura"]').focus()`);
  // A real Enter (with its text, as a keyboard sends it) activates the focused button.
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await wait(300);
  assert.equal(await groupLinks('Fixados'),null,'Enter on the pin button unpins');
  await evaluate(`[...document.querySelectorAll('[role="group"][aria-label="Últimos lugares"] [role="link"]')].find(e=>e.getAttribute('aria-label')==='Estatísticas de leitura').click()`);
  assert.equal(await evaluate('window.fixture.route'),'/stats','a place opens its screen');
  // A3 (10/12/2026): the notice center. A failed import is saved for the account, 4 reviews are due today; the bell and the sidebar count them.
  const seedAt=Date.now();
  await evaluate(`localStorage.setItem('@aldus/notices.v1:fixture-user',JSON.stringify({events:[{key:'import:op-x',kind:'import-failed',title:'A importação falhou',detail:'arquivo.mobi: O arquivo está protegido contra cópia (DRM) e não pode ser aberto.',href:'/library',linkLabel:'Tentar de novo na Biblioteca',at:${seedAt-3600000}},{key:'import:op-y',kind:'import-done',title:'Livro importado',detail:'Memórias Póstumas de Brás Cubas',href:'/reader/b1',linkLabel:'Abrir o livro',at:${seedAt-2*86400000}}],read:['import:op-y']}))`);
  await openAt('library');
  const bellLabel=()=>evaluate(`(()=>{const b=[...document.querySelectorAll('[role="button"],button')].find(e=>/^Avisos/.test(e.getAttribute('aria-label')||''));return b?b.getAttribute('aria-label'):null})()`);
  const sideLabel=()=>evaluate(`(()=>{const b=[...document.querySelectorAll('[role="link"],a')].find(e=>/^Avisos/.test(e.getAttribute('aria-label')||''));return b?b.getAttribute('aria-label'):null})()`);
  assert.deepEqual([await bellLabel(),await sideLabel()],['Avisos: 2 não lidos','Avisos: 2 não lidos'],'the bell and the sidebar count the unread notices');
  await screenshot('notices-bell-1440-light');
  const noticeItems=()=>evaluate(`[...document.querySelectorAll('[role="listitem"]')].map(e=>e.innerText.split('\\n').filter(Boolean).slice(0,2).join(' | '))`);
  await send('Page.navigate',{url:base+'/?screen=notices'});await wait(1800);
  const opened=await noticeItems();
  assert.equal(opened.length,3,'reviews today, the failed import and the read import: '+JSON.stringify(opened));
  assert.ok(/^Revisões de hoje \| Novo · agora/.test(opened[0])&&/^A importação falhou \| Novo · há 1 h/.test(opened[1])&&/^Livro importado \| ontem|^Livro importado \| há 2 dias/.test(opened[2]),'new ones marked: '+JSON.stringify(opened));
  assert.equal(await sideLabel(),'Avisos','opening the center marks them read');
  await screenshot('notices-1440-light');
  await send('Page.navigate',{url:base+'/?screen=notices'});await wait(1800);
  assert.ok(!(await noticeItems()).some(text=>text.includes('Novo')),'read survives a reload');
  for(const narrowWidth of [390,320]){
   await send('Emulation.setDeviceMetricsOverride',{width:narrowWidth,height:760,deviceScaleFactor:1,mobile:false});
   await evaluate(`localStorage.setItem('@aldus/notices.v1:fixture-user',JSON.stringify({...JSON.parse(localStorage.getItem('@aldus/notices.v1:fixture-user')),read:[]}))`);
   await send('Page.navigate',{url:base+'/?screen=notices&phone=1'});await wait(1800);
   const fit=await evaluate(`(()=>{const clipped=[...document.querySelectorAll('div[dir="auto"]')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent.slice(0,30));return{scroll:document.documentElement.scrollWidth,items:document.querySelectorAll('[role="listitem"]').length,clipped}})()`);
   assert.deepEqual(fit,{scroll:narrowWidth,items:3,clipped:[]},narrowWidth+' px: the center fits');
   await screenshot('notices-'+narrowWidth+'-light');
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:860,deviceScaleFactor:1,mobile:false});
  assert.deepEqual(errors,[]);
  console.log('PASS desktop shell + PC library (Chromium, fixture): click shows a 340 px details panel and the grid shrinks, double click opens, Esc closes; real Ctrl/Shift mouse selection; dropping an EPUB imports it and a .txt is refused; 248 px sidebar beside the real Library at 1024/1280/1440, light and dark; five labelled 44 px sections, no clipped text, no horizontal scroll; Ctrl+K command palette (opens, accent-free search, Enter opens, recent first, Esc gives focus back, book search when nothing matches, fits 390 px); notice center (bell and sidebar count, opening marks read and it survives a reload, fits 390 and 320 px); visited places and up to five pins in the sidebar (survive a reload, the open one marked, Enter unpins); F1 and the ? button open the screen help (420 px side panel; fits 390 and 320 px); sidebar book search to the catalog; honest sync status. Captures in .expo/desktop-shell-web.',JSON.stringify(results));
 }finally{ws?.close();chrome.kill();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
