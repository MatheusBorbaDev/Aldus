// Actual PdfPageViewer + PDF.js worker in Chromium, served on loopback only.
// Synthetic PDF and controlled parent props; not ReaderScreen, native PDF or device proof.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function pdfFixture(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R 10 0 R] /Count 4 >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=1;i<=4;i++){const text=`BT /F1 20 Tf 40 680 Td (Pagina sintetica ${i} - Aldus QA) Tj 0 -40 Td (Sem dados pessoais ou servicos externos.) Tj ET`;
 objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 750] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length+2} 0 R >>`,'<< /Length '+Buffer.byteLength(text)+' >>\nstream\n'+text+'\nendstream');}
 let pdf='%PDF-1.4\n',offsets=[0];objects.forEach((v,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${v}\nendobj\n`});const xref=Buffer.byteLength(pdf);pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(pdf);
}
(async()=>{
 const out=path.resolve('.expo/no-device-pdf-viewer');fs.mkdirSync(out,{recursive:true});
 const esbuild=require('../.expo/reader-matrix-tools/node_modules/esbuild');
 const entry=`import React from'react';import{createRoot}from'react-dom/client';import{PdfPageViewer}from'./src/presentation/components/PdfPageViewer.web';import{PdfReflowProcessor}from'./src/presentation/components/PdfReflowProcessor.web';window.fixture={totals:[],state:null,scrolls:[],taps:0,words:[],presses:[],prompts:[],figures:[]};function App(){const[s,set]=React.useState({uri:'/fixture.pdf',pageNumber:3,pageMode:'single',fitMode:'page',zoom:1,rotation:0,open:false,generation:0});window.fixture.state=s;window.fixture.configure=p=>set(v=>({...v,...p}));return <div style={{display:'flex',height:'100%',width:'100%',position:'relative'}}><PdfPageViewer key={s.generation} {...s} onTotalPages={n=>window.fixture.totals.push(n)} onScrollPage={(p,o)=>window.fixture.scrolls.push([p,Math.round(o*100)/100])} onTap={()=>window.fixture.taps++} onLongPress={(x,y)=>window.fixture.presses.push([x,y])} onWord={(id,found)=>window.fixture.words.push({id,found})} onFigure={(id,image)=>window.fixture.figures.push({id,image})} onReloadPrompt={shown=>window.fixture.prompts.push(shown)}/>{s.reflow&&<PdfReflowProcessor key={s.reflow} uri={s.reflow} onProgress={()=>{}} onCancel={()=>{window.fixture.reflow='cancelado'}} onError={m=>{window.fixture.reflow='erro: '+m}} onComplete={async d=>{window.fixture.reflow=d.characterCount}}/>}{s.open&&<div role="dialog" style={{position:'absolute',top:10,right:10,background:'#eee',padding:15}}>Painel controlado do ensaio</div>}</div>}createRoot(document.getElementById('root')).render(<App/>);`;
 await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'pdf-browser-fixture.jsx',loader:'jsx'},outfile:path.join(out,'fixture.js'),bundle:true,platform:'browser',format:'esm',jsx:'automatic',alias:{'react-native':'react-native-web'},define:{'process.env.NODE_ENV':'"production"','__DEV__':'false'}});
 await esbuild.build({entryPoints:['src/presentation/components/pdfjs.worker.ts'],outfile:path.join(out,'pdfjs.worker.ts'),bundle:true,platform:'browser',format:'iife'});
 const locked=require('./pdf-encrypted-fixture.cjs').encryptedPdf('segredo',{pages:4,lines:20});
 const pdf=pdfFixture(),requests=[],timers=new Set();
 // M35: script de entrada desta página × o do /app publicado; o worker some como numa aba aberta antes de uma publicação.
 const site={page:'/_expo/static/js/web/entry-old.js',deployed:'/_expo/static/js/web/entry-old.js',workerMissing:false};
 const server=http.createServer((req,res)=>{
  requests.push(req.url);if(req.url==='/fixture.pdf'||req.url==='/slow.pdf'){const send=()=>{res.setHeader('Content-Type','application/pdf');res.end(pdf)};if(req.url==='/slow.pdf'){const timer=setTimeout(()=>{timers.delete(timer);if(!res.destroyed)send()},2000);timers.add(timer)}else send();}
  else if(req.url.startsWith('/senha')){res.setHeader('Content-Type','application/pdf');res.end(locked)}
  else if(req.url==='/fixture.js'||(req.url==='/pdfjs.worker.ts'&&!site.workerMissing)){res.setHeader('Content-Type','text/javascript');fs.createReadStream(path.join(out,req.url.slice(1))).pipe(res)}
  else if(req.url==='/missing.pdf'||req.url==='/pdfjs.worker.ts'){res.writeHead(404);res.end()}
  else if(req.url==='/app'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><script src="'+site.deployed+'" defer></script></html>')}
  else if(req.url.startsWith('/_expo/static/js/web/entry-')){res.setHeader('Content-Type','text/javascript');res.end('')}
  else {res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%}*{box-sizing:border-box}</style><div id="root"></div><script src="'+site.page+'" defer></script><script type="module" src="/fixture.js"></script></html>')}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'aldus-pdf-viewer-')),chrome=cp.spawn(require('./browser-path.cjs').browserPath(),['--headless=new','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});let ws;const errors=[],blocked=[];
 try{
 let port;for(let n=0;n<150;n++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];if(port)break}catch{}await wait(100)}assert(port);
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const jobs=new Map();
 const command=(method,params={})=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{jobs.delete(key);reject(Error('CDP timeout '+method))},30000);jobs.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}))});
 ws.onmessage=async({data})=>{const m=JSON.parse(data),j=jobs.get(m.id);if(j){clearTimeout(j.timer);jobs.delete(m.id);m.error?j.reject(Error(m.error.message)):j.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);else if(m.method==='Fetch.requestPaused'){const p=m.params;if(new URL(p.request.url).hostname!=='127.0.0.1'){blocked.push(new URL(p.request.url).hostname);await command('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'})}else await command('Fetch.continueRequest',{requestId:p.requestId})}};
 const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});assert(!r.exceptionDetails,r.exceptionDetails?.exception?.description);return r.result.value};
 const until=async(expression,label)=>{for(let n=0;n<300;n++){if(await evaluate(expression))return;await wait(100)}throw Error(label)};
 const ready="Boolean(document.querySelector('canvas')?.width) && !document.body.innerText.includes('Carregando página...') && !document.body.innerText.includes('Não foi possível abrir este PDF.')";
 const configure=async props=>{
  const before=await evaluate('({state:window.fixture.state,totals:window.fixture.totals.length})');
  const reload=['uri','pageMode','generation'].some(key=>key in props&&props[key]!==before.state[key]);
  await evaluate('window.fixture.configure('+JSON.stringify(props)+')');
  await until(Object.entries(props).map(([key,value])=>'window.fixture.state['+JSON.stringify(key)+']==='+JSON.stringify(value)).join(' && '),'Parent props committed');
  if(reload)await until('window.fixture.totals.length>'+before.totals,'New PDF load acknowledged');
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await until(ready,'PDF render readiness');
 };
 const image=()=>evaluate("document.querySelector('canvas').toDataURL()");
 await command('Runtime.enable');await command('Page.enable');await command('Network.enable');await command('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await command('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});await until("Boolean(window.fixture?.state) && "+ready,'Initial actual PDF.js render');assert.equal(await evaluate('window.fixture.totals.at(-1)'),4);
 const baseline=await image();assert(baseline.length>500);const cases=[];
 for(const open of [true,false]){await configure({open});assert.equal(await image(),baseline);assert.equal(await evaluate('window.fixture.state.pageNumber'),3)}cases.push('parent panel open/close preserves canvas');
 for(const rotation of [90,180,270,0])await configure({rotation});assert.equal(await image(),baseline);cases.push('rotation roundtrip');
 await configure({zoom:1.25});assert.notEqual(await image(),baseline);await configure({zoom:1});assert.equal(await image(),baseline);cases.push('zoom roundtrip');
 await configure({pageNumber:4});assert.notEqual(await image(),baseline);await configure({pageNumber:3});assert.equal(await image(),baseline);cases.push('page navigation roundtrip');
 await configure({fitMode:'width'});await configure({fitMode:'page'});assert.equal(await image(),baseline);cases.push('fit roundtrip');
 await configure({pageMode:'double',pageNumber:5});assert.equal(await evaluate('window.fixture.totals.at(-1)'),8);await configure({pageMode:'single',pageNumber:3});assert.equal(await image(),baseline);cases.push('double/single mode');
 await configure({generation:1});assert.equal(await image(),baseline);cases.push('component remount with restored props');
 await command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await configure({pageNumber:4});await configure({pageNumber:3});assert.equal(await image(),baseline);cases.push('already-loaded PDF navigation offline');await command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await evaluate("window.fixture.configure({uri:'/missing.pdf'})");await until("document.body.innerText.includes('O arquivo deste PDF não foi encontrado.')",'Friendly error (PDF WEB 04: 404 is a missing file)');await configure({uri:'/fixture.pdf'});assert.equal(await image(),baseline);cases.push('unavailable file and recovery');
 await evaluate("window.fixture.configure({uri:'/slow.pdf'})");for(let n=0;n<100&&!requests.includes('/slow.pdf');n++)await wait(30);assert(requests.includes('/slow.pdf'));await configure({uri:'/fixture.pdf'});const totals=await evaluate('window.fixture.totals.length');await wait(2200);assert.equal(await evaluate('window.fixture.totals.length'),totals);assert.equal(await image(),baseline);cases.push('cancelled load and late response');
 // Continuous scroll (phase E, 16/11/2026): stacked pages at page 3, report only when the reader scrolls (no echo of the app's own
 // navigation), tap without drag toggles controls, a drag is not a tap, and paged mode comes back unchanged.
 await evaluate("window.fixture.configure({flow:'scroll',pageNumber:3})");
 await until("document.querySelectorAll('[data-pdf-page]').length===4 && document.querySelector('[data-pdf-page=\"3\"] canvas').width>0",'Stacked pages with page 3 drawn');
 await wait(600);
 const scroll=await evaluate(`(async()=>{const c=document.querySelector('[data-pdf-flow="scroll"]'),slot=n=>document.querySelector('[data-pdf-page="'+n+'"]'),sleep=ms=>new Promise(r=>setTimeout(r,ms)),out={};
  out.atThree=Math.abs(c.scrollTop-(slot(3).offsetTop-12))<=2;out.echo=window.fixture.scrolls.length;out.single=!document.querySelector('canvas:not([data-pdf-page] canvas)');
  c.scrollTop=slot(2).offsetTop+5;await sleep(600);out.reported=window.fixture.scrolls.at(-1);
  out.width=Math.round(slot(2).getBoundingClientRect().width);out.viewport=innerWidth;
  const r=c.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+200,fire=(type,yy)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:x,clientY:yy}));
  fire('pointerdown',y);fire('pointerup',y);out.taps=window.fixture.taps;
  fire('pointerdown',y);c.scrollTop+=120;fire('pointerup',y-120);out.tapsAfterDrag=window.fixture.taps;await sleep(600);
  return out;})()`);
 assert.equal(scroll.atThree,true,'opens at page 3');assert.equal(scroll.echo,0,'its own initial position is not reported back');assert.equal(scroll.single,true,'no paged canvas in scroll mode');
 assert.deepEqual(scroll.reported?.[0],2,'scrolling up to page 2 reports page 2 '+JSON.stringify(scroll.reported));assert.ok(scroll.width>=scroll.viewport-24,'pages fill the width');
 assert.equal(scroll.taps,1,'tap without drag');assert.equal(scroll.tapsAfterDrag,1,'a drag is not a tap');
 const reports=await evaluate('window.fixture.scrolls.length');await evaluate("window.fixture.configure({pageNumber:4})");await wait(900);
 assert.equal(await evaluate(`(()=>{const c=document.querySelector('[data-pdf-flow="scroll"]');return Math.abs(c.scrollTop-Math.min(document.querySelector('[data-pdf-page="4"]').offsetTop-12,c.scrollHeight-c.clientHeight))<=2})()`),true,'app navigation scrolls to page 4 (or the end, it is the last page)');
 assert.equal(await evaluate('window.fixture.scrolls.length'),reports,'app navigation is not echoed back');
 await evaluate("window.fixture.configure({flow:'paged',pageNumber:3})");await until(ready+" && !document.querySelector('[data-pdf-flow]')",'Paged mode back');assert.equal(await image(),baseline);
 cases.push('continuous scroll: stacked pages, report on reader scroll only, tap vs drag, back to paged unchanged');
 // Word under the finger (30/11/2026): the page text at the pressed point, in every layout, without redrawing the page.
 let wordId=0;const wordAt=async(x,y)=>{const key=++wordId;await evaluate('window.fixture.configure({wordRequest:{id:'+key+',x:'+x+',y:'+y+'}})');await until('window.fixture.words.some(w=>w.id==='+key+')','Word answer '+key);return evaluate('window.fixture.words.find(w=>w.id==='+key+').found')};
 // "Pagina" starts at (40,680) in a 500x750 page: fractions of the unrotated page, about 15 pt inside the first word.
 const spot=(fx,fy)=>evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect(),b=c.parentElement.getBoundingClientRect();return [r.left-b.left+r.width*'+fx+',r.top-b.top+r.height*'+fy+']})()');
 const expectWord=async(fx,fy,expected,label)=>{const [x,y]=await spot(fx,fy),found=await wordAt(x,y);assert.equal(found&&found.word,expected,label+' '+JSON.stringify(found));return found};
 const first=await expectWord(.11,64/750,'Pagina','first word');assert.match(first.context,/sintetica 3/);assert.equal(first.empty,false);
 await expectWord(.27,64/750,'sintetica','second word');await expectWord(.12,104/750,'Sem','second line');
 assert.deepEqual(await expectWord(.5,.6,null,'blank area'),{word:null,context:'',empty:false});assert.equal(await image(),baseline,'finding a word does not redraw');
 await configure({zoom:1.25});await expectWord(.27,64/750,'sintetica','zoom');await configure({zoom:1});
 await configure({rotation:90});await expectWord(1-64/750,.27,'sintetica','rotated 90');await configure({rotation:0});
 await configure({pageMode:'double',pageNumber:5});await expectWord(.54,64/750,'sintetica','left half of a double page');await configure({pageNumber:6});await expectWord(.12,64/750,'QA','right half reads its own part of the page');await configure({pageMode:'single',pageNumber:3});
 await evaluate("window.fixture.configure({flow:'scroll',pageNumber:2})");await until("document.querySelector('[data-pdf-page=\"2\"] canvas')?.width>0",'Scroll page 2 drawn');await wait(700);
 const press=await evaluate(`(async()=>{const c=document.querySelector('[data-pdf-flow="scroll"]'),r=document.querySelector('[data-pdf-page="2"]').getBoundingClientRect(),b=c.getBoundingClientRect(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),out={};
  const x=r.left+r.width*.27,y=r.top+r.height*64/750,taps=window.fixture.taps,fire=(type,yy=y)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:x,clientY:yy}));
  fire('pointerdown');await sleep(650);fire('pointerup');out.press=window.fixture.presses.at(-1);out.at=[x-b.left,y-b.top];out.taps=window.fixture.taps-taps;
  fire('pointerdown');fire('pointermove',y+30);await sleep(650);fire('pointerup',y+30);fire('pointerdown');fire('pointercancel');await sleep(650);fire('pointerdown');fire('pointerup');await sleep(650);out.total=window.fixture.presses.length;return out})()`);
 assert.deepEqual(press.press,press.at,'press point relative to the viewer');assert.equal(press.taps,0,'a long press is not a tap');assert.equal(press.total,1,'dragging, a cancelled touch and a tap are not long presses');
 const scrolled=await wordAt(...press.press);assert.equal(scrolled.word,'sintetica');assert.match(scrolled.context,/sintetica 2/,'page under the finger, not the first one');
 await evaluate("window.fixture.configure({flow:'paged',pageNumber:3,wordRequest:null})");await until(ready+" && !document.querySelector('[data-pdf-flow]')",'Paged mode back after words');assert.equal(await image(),baseline);
 // Paged mode, first lines: the app's touch zones do not cover the top and bottom 20%, so the viewer reports the long press itself.
 const edge=await evaluate(`(async()=>{const c=document.querySelector('canvas'),r=c.getBoundingClientRect(),b=c.parentElement.getBoundingClientRect(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),n=window.fixture.presses.length,x=r.left+r.width*.27,y=r.top+r.height*64/750,fire=(type,yy=y)=>c.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:x,clientY:yy}));
  fire('pointerdown');await sleep(650);fire('pointerup');const at=window.fixture.presses.at(-1),count=window.fixture.presses.length-n;fire('pointerdown');fire('pointermove',y+20);await sleep(650);fire('pointerup');fire('pointerdown');fire('pointerup');await sleep(650);return {at,expected:[x-b.left,y-b.top],count,total:window.fixture.presses.length-n}})()`);
 assert.deepEqual([edge.at,edge.count,edge.total],[edge.expected,1,1],'one press from the viewer; drag and tap are not presses');assert.equal((await wordAt(...edge.at)).word,'sintetica');assert.equal(await image(),baseline);
 await evaluate("window.fixture.configure({flow:'scroll'})");await until("document.querySelectorAll('[data-pdf-page]').length===4",'Scroll again');await wait(700);const before=await evaluate('window.fixture.presses.length');
 await evaluate("(async()=>{const c=document.querySelector('[data-pdf-flow=\"scroll\"]'),r=c.getBoundingClientRect(),fire=t=>c.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:r.left+60,clientY:r.top+90}));fire('pointerdown');await new Promise(r=>setTimeout(r,700));fire('pointerup')})()");
 assert.equal(await evaluate('window.fixture.presses.length'),before+1,'exactly one press in continuous scroll too');await evaluate("window.fixture.configure({flow:'paged',wordRequest:null})");await until(ready+" && !document.querySelector('[data-pdf-flow]')",'Paged again');assert.equal(await image(),baseline);
 cases.push('word under the finger: single, zoom, rotation, double page, continuous scroll, blank area; long press vs tap, drag and cancel; page unchanged');
 // Figura para o cartão (15/12/2026): canvas à parte, no tamanho pedido; o recorte e a meia página batem, pixel a pixel, com a página inteira na mesma escala.
 {let figureId=0;const totalsBefore=await evaluate('window.fixture.totals.length');
  const figure=async(page,region,maxSide,maxChars=3000000)=>{const key=++figureId;await evaluate('window.fixture.configure({figureRequest:'+JSON.stringify({id:key,page,region,maxSide,maxChars})+'})');await until('window.fixture.figures.some(f=>f.id==='+key+')','Figure answer '+key);return evaluate('window.fixture.figures.find(f=>f.id==='+key+').image')};
  // Cinza de cada pixel, para comparar recortes; "tinta" = fração de pixels escuros numa faixa.
  const gray=image=>evaluate('(async()=>{const i=new Image();i.src='+JSON.stringify(image.dataUrl)+';await i.decode();const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const x=c.getContext("2d");x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data,g=[];for(let n=0;n<d.length;n+=4)g.push(Math.round((d[n]+d[n+1]+d[n+2])/3));return {width:c.width,height:c.height,g}})()');
  const ink=(p,x0,x1,y0,y1)=>{let dark=0,all=0;for(let y=Math.floor(y0*p.height);y<Math.floor(y1*p.height);y++)for(let x=Math.floor(x0*p.width);x<Math.floor(x1*p.width);x++){all++;if(p.g[y*p.width+x]<128)dark++}return dark/all};
  const strong=(whole,part,left,top)=>{let count=0;for(let y=0;y<part.height;y++)for(let x=0;x<part.width;x++)if(Math.abs(part.g[y*part.width+x]-whole.g[(y+top)*whole.width+x+left])>100)count++;return count};
  const differs=(whole,part,left,top)=>{let sum=0;for(let y=0;y<part.height;y++)for(let x=0;x<part.width;x++)sum+=Math.abs(part.g[y*part.width+x]-whole.g[(y+top)*whole.width+x+left]);return sum/(part.width*part.height)};
  const page3=await figure(3,null,1400);assert.ok(page3?.dataUrl.startsWith('data:image/jpeg;base64,'));assert.deepEqual([page3.width,page3.height],[933,1400],'whole page at the asked size');
  const whole=await gray(await figure(3,null,1500));assert.deepEqual([whole.width,whole.height],[1000,1500]);
  assert.ok(ink(whole,.08,.46,.07,.1)>.02,'title ink');assert.equal(ink(whole,0,1,.9,1),0,'blank bottom');assert.equal(ink(whole,.8,1,0,.12),0,'blank top right');
  // Recorte {x .08, y .06, 40% × 8%} na escala 2: 400×120 px, a partir de (80, 90) da página inteira.
  const crop=await figure(3,{x:.08,y:.06,width:.4,height:.08},400);assert.deepEqual([crop.width,crop.height],[400,120]);const cropped=await gray(crop);
  assert.ok(ink(cropped,0,1,0,1)>.02,'the crop has the title');assert.ok(differs(whole,cropped,80,90)<6,'crop matches the page: '+differs(whole,cropped,80,90));assert.ok(differs(whole,cropped,80,150)>20,'and not a shifted part of it');
  const card=await figure(3,{x:.1,y:.1,width:.5,height:.5},1280,900000);assert.deepEqual([card.width,card.height],[853,1280],'card size');
  assert.equal(strong(whole,await gray(await figure(3,null,1500)),0,0),0,'the same page twice is the same picture');
  assert.ok(strong(whole,await gray(await figure(1,null,1500)),0,0)>200,'another page is drawn from its own content (the page numbers differ)');
  for(const page of [0,9])assert.equal(await figure(page,null,1400),null,'no figure for page '+page);
  assert.equal(await figure(3,null,1400,5000),null,'over the size limit: null');
  // Girada 90°: lados trocados; o título vai para a direita.
  await configure({rotation:90});const turned=await figure(3,null,1400);assert.deepEqual([turned.width,turned.height],[1400,933]);const sideways=await gray(turned);
  assert.ok(ink(sideways,.88,.95,.05,.5)>.01,'rotated title on the right');assert.equal(ink(sideways,0,.15,0,1),0,'rotated: blank left');await configure({rotation:0});
  // Duas páginas por folha: a página 5 é a metade esquerda da folha 3; a 6, a direita. Cada uma bate com a sua metade da página inteira.
  await configure({pageMode:'double',pageNumber:5});const left=await gray(await figure(5,null,1500)),right=await gray(await figure(6,null,1500));
  assert.deepEqual([left.width,left.height,right.width,right.height],[500,1500,500,1500]);assert.ok(differs(whole,left,0,0)<6,'left half: '+differs(whole,left,0,0));assert.ok(differs(whole,right,500,0)<6,'right half: '+differs(whole,right,500,0));
  const inRight=await gray(await figure(6,{x:.2,y:.12,width:.6,height:.18},300));assert.deepEqual([inRight.width,inRight.height],[300,270]);assert.ok(ink(inRight,0,1,0,1)>.005);assert.ok(differs(whole,inRight,600,180)<6,'crop inside the right half: '+differs(whole,inRight,600,180));
  await configure({pageMode:'single',pageNumber:3,figureRequest:null});assert.equal(await image(),baseline,'the page on screen did not change');assert.equal(await evaluate('window.fixture.state.pageNumber'),3);
  assert.equal(await evaluate('window.fixture.totals.length'),totalsBefore+2,'only the page mode reloads, as before');
  cases.push('figure for a card: whole page at the asked size, crop and half pages pixel-matched to the page, rotation, other page, invalid page and size limit give null; page on screen unchanged');}
 // Arquivo e página trocados juntos num documento recém-aberto (17/12/2026): a página 2 ainda não foi lida, e o desenho não pode
 // pedir a página ao documento já fechado (antes o erro aparecia no lugar do pedido de senha).
 await configure({generation:await evaluate('window.fixture.state.generation')+1});
 // PDF protegido (14/12/2026): pergunta, recusa a errada, abre com a certa; nesta sessão não pergunta de novo.
 {const form="document.body.innerText.includes('Este PDF tem senha')",field="document.querySelector('input')",count=()=>evaluate('window.fixture.totals.length');
  const type=async text=>{await evaluate(field+'.focus()');await command('Input.insertText',{text});await wait(50);for(const kind of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type:kind,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:kind==='keyDown'?'\r':undefined})};
  const opened=await count(),taps=await evaluate('window.fixture.taps');await evaluate("window.fixture.configure({uri:'/senha.pdf',pageNumber:2})");await until(form,'Asks for the password');
  assert.equal(await evaluate('window.fixture.prompts.at(-1)'),true,'touch zones leave the field');assert.equal(await evaluate(field+'.type'),'password');assert.equal(await evaluate('document.activeElement==='+field),true,'the field is focused');
  await evaluate("document.querySelector('[aria-label=\"Mostrar senha\"]').click()");await wait(50);assert.equal(await evaluate(field+'.type'),'text');
  await type('errada');await until("document.body.innerText.includes('Senha incorreta. Confira e tente de novo.')",'Wrong password');assert.equal(await count(),opened);
  fs.writeFileSync(path.join(out,'senha-390.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await type('segredo');await until('!('+form+') && '+ready,'Opens with the right password');assert.equal(await evaluate('window.fixture.totals.at(-1)'),4);assert.equal(await evaluate('window.fixture.prompts.at(-1)'),false);assert.equal(await evaluate('window.fixture.taps'),taps);
  await configure({generation:await evaluate('window.fixture.state.generation')+1});assert.equal(await evaluate(form),false,'not asked again in this session');
  // Leitura Livre: a mesma sessão não pergunta; outro arquivo pergunta, e Cancelar volta ao Original.
  const reflow=async uri=>{await evaluate('window.fixture.reflow=null;window.fixture.configure({reflow:'+JSON.stringify(uri)+'})');await until('window.fixture.reflow!==null||'+form,'Reflow '+uri)};
  await reflow('/senha.pdf');assert.ok(await evaluate('window.fixture.reflow')>2000,'reflow of a protected PDF: '+await evaluate('window.fixture.reflow'));
  await reflow('/senha-outro.pdf');assert.equal(await evaluate(form),true);await type('errada');await until("document.body.innerText.includes('Senha incorreta')",'Reflow refuses');
  await evaluate("[...document.querySelectorAll('[role=button]')].find(b=>b.innerText.trim()==='Cancelar').click()");await until("window.fixture.reflow==='cancelado'",'Reflow cancel');
  await reflow('/senha-mais.pdf');await type('segredo');await until('window.fixture.reflow!==null','Reflow opens');assert.ok(await evaluate('window.fixture.reflow')>2000);await evaluate('window.fixture.configure({reflow:null})');
  await evaluate('window.fixture.prompts.length=0');await configure({uri:'/fixture.pdf',pageNumber:3});assert.equal(await image(),baseline);await evaluate('window.fixture.prompts.length=0');
  cases.push('password-protected PDF: asks, refuses, opens, not asked again in the session, also in the Reflow (asks, refuses, cancels, opens)');}
 fs.writeFileSync(path.join(out,'pdf-original-page3.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
 // M35 (auditoria 08/12/2026): aba aberta antes de uma publicação. Sem o worker e com a mesma versão publicada, a falha de sempre
 // (antes o pdf.js esperava para sempre); com outra versão, o aviso para recarregar com o botão. Tocar fora dele mostra os controles,
 // e o botão recarrega a página, que abre o PDF com a versão nova.
 const notice='O Aldus foi atualizado. Recarregue a página para abrir este arquivo.',reloadButton="[...document.querySelectorAll('[role=button]')].find(b=>b.innerText.trim()==='Recarregar')";
 const click=async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1})};
 site.workerMissing=true;await evaluate('window.fixture.configure({generation:window.fixture.state.generation+1})');
 await until("document.body.innerText.includes('Não foi possível abrir este PDF.')",'Missing worker fails instead of waiting forever');
 assert.equal(await evaluate('Boolean('+reloadButton+')'),false,'same deployed version: no reload notice');
 site.deployed='/_expo/static/js/web/entry-new.js';await evaluate('window.fixture.configure({generation:window.fixture.state.generation+1})');
 await until('document.body.innerText.includes('+JSON.stringify(notice)+') && Boolean('+reloadButton+')','Stale tab reload notice');
 assert.equal(requests.filter(url=>url==='/app').length,2,'the deployed page is checked once per failure');
 assert.deepEqual(await evaluate('window.fixture.prompts'),[true],'the reader is told to free the button');
 await command('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:true});await wait(150);
 const box=await evaluate('(()=>{const r='+reloadButton+'.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,height:r.height,x:r.left+r.width/2,y:r.top+r.height/2,width:innerWidth,scroll:document.documentElement.scrollWidth}})()');
 assert.ok(box.left>=0&&box.right<=box.width&&box.height>=44&&box.scroll<=box.width,'reload button fits at 320 px: '+JSON.stringify(box));
 fs.writeFileSync(path.join(out,'app-updated-320.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
 const tapsBefore=await evaluate('window.fixture.taps');await click(12,12);await until('window.fixture.taps==='+(tapsBefore+1),'Tap outside the button shows the controls');
 await evaluate('window.fixture.configure({generation:window.fixture.state.generation+1})');await until('window.fixture.prompts.length===3','Remount clears and shows the notice again');
 assert.deepEqual(await evaluate('window.fixture.prompts'),[true,false,true],'the notice is withdrawn when the viewer goes away');
 site.page=site.deployed;site.workerMissing=false;await evaluate('window.beforeReload=true');await click(box.x,box.y);
 let reloaded=false;for(let n=0;n<100&&!reloaded;n++){try{reloaded=await evaluate("!window.beforeReload && performance.getEntriesByType('navigation')[0]?.type==='reload' && Boolean(window.fixture?.state)")}catch{}if(!reloaded)await wait(100)}
 assert.ok(reloaded,'Recarregar reloads the page');await until(ready,'Reloaded page opens the PDF with the new version');
 cases.push('stale tab: missing worker fails instead of waiting, newer deploy shows the reload notice (fits 320 px), tap outside shows the controls, button reloads and the PDF opens');
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({scope:'Actual PdfPageViewer, PDF.js worker and generated four-page PDF on loopback. Controlled props and parent overlay; no native PDF, ReaderScreen preference persistence or physical device proof.',cases,canvasSHA256:crypto.createHash('sha256').update(baseline).digest('hex'),externalRequestsBlocked:blocked,errors},null,2));console.log('PASS actual PDF.js viewer: '+cases.join(', '));
 }finally{ws?.close();chrome.kill();for(const timer of timers)clearTimeout(timer);server.closeAllConnections();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
