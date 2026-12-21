// Actual Native processor React lifecycle; WebView extraction and cache IO are controlled.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),cp=require('node:child_process');
const React=require('../.expo/auth-test-tools/node_modules/react'),{act,create}=require('../.expo/auth-test-tools/node_modules/react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const ocrBaseline=process.argv.includes('--ocr-temp-baseline'),nativeFiles={__esModule:true,cacheDirectory:'file:///controlled-cache/',writeAsStringAsync:async()=>{},deleteAsync:async()=>{}};
const cache=new Map();function load(file){if(!fs.existsSync(file)&&fs.existsSync(file+'x'))file+='x';if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const source=ocrBaseline&&file.endsWith('PdfReflowProcessor.native.tsx')?cp.execFileSync('git',['show','e54bf50:'+file],{encoding:'utf8'}):fs.readFileSync(file,'utf8');const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',code)(name=>{if(name==='react')return React;if(name==='react/jsx-runtime')return require('../.expo/auth-test-tools/node_modules/react/jsx-runtime');if(name.includes('ui/tokens'))return require('./community-test-loader.cjs')({'react-native':{Platform:{OS:'android'}}})('src/ui/tokens.ts');if(name==='react-native')return {View:'View',Text:'Text',Pressable:'Pressable',ActivityIndicator:'Spinner',TextInput:'TextInput',StyleSheet:{create:x=>x}};if(name==='react-native-webview')return {WebView:'WebView'};if(name==='expo-file-system/legacy')return nativeFiles;if(name.endsWith('pdfOcr.native'))return {cancelPdfOcr:async()=>{},beginPdfOcr:async()=>{},recognizePdfPage:(...args)=>recognize(...args)};if(name.includes('reflowDiagnostics'))return {reflowDiagnostic(){}};if(name.startsWith('@/')||name.startsWith('.'))return load((name.startsWith('@/')?name.slice(2):path.posix.join(path.posix.dirname(file),name))+'.ts');return require(name)},exports);return exports;}
let recognize=async()=>[];
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:()=>resolve()}};
const message=payload=>({nativeEvent:{data:JSON.stringify({operationId:1,...payload})}});
(async()=>{
 const {PdfReflowProcessor}=load('src/presentation/components/PdfReflowProcessor.native.tsx');
 for(const mode of ocrBaseline?[]:['cancel-final','unmount-final','error-final','success']){
   let renderer,calls=0,cancelled=0,errors=0,signal;const gate=defer();
   await act(async()=>{renderer=create(React.createElement(PdfReflowProcessor,{uri:'data:application/pdf;base64,AAAA',onProgress(){},onCancel(){cancelled++},onError(){errors++},onComplete:async(document,runSignal)=>{calls++;signal=runSignal;assert.ok(document.characterCount>500);await gate.promise;if(mode==='error-final')throw Error('controlled cache failure')}}))});
   const web=renderer.root.findByType('WebView');
   await act(async()=>{await web.props.onMessage(message({type:'page',page:{pageNumber:1,pageWidth:500,pageHeight:700,textItems:[{text:'Readable prose for finalization. '.repeat(100),x:20,y:600,width:300,height:12}],images:[]} }));await web.props.onMessage(message({type:'complete',totalPages:1}))});
   for(let n=0;n<200&&!calls;n++)await act(async()=>new Promise(r=>setTimeout(r,1)));assert.equal(calls,1);
   assert.equal(signal.aborted,false,'Extraction complete must not finish the operation before cache IO');
   assert.equal(renderer.root.findAllByType('WebView').length,0,'Release extraction WebView/input while finalizing');
   if(mode==='cancel-final'){await act(async()=>renderer.root.findByType('Pressable').props.onPress());assert.equal(cancelled,1);assert.equal(signal.aborted,true)}
   if(mode==='unmount-final'){await act(async()=>renderer.unmount());assert.equal(signal.aborted,true)}
   await act(async()=>{gate.resolve();await new Promise(r=>setTimeout(r,5))});
   assert.equal(calls,1);assert.equal(errors,mode==='error-final'?1:0);assert.equal(cancelled,mode==='cancel-final'?1:0);
   if(mode!=='unmount-final')await act(async()=>renderer.unmount());
 }
 // Native cache write can finish AFTER unmount; its operation must still own cleanup.
 const gate=defer(),removed=[];let entered=false,target,renderer;
 Object.assign(nativeFiles,{cacheDirectory:'file:///controlled-cache/',writeAsStringAsync:async uri=>{target=uri;entered=true;await gate.promise},deleteAsync:async uri=>removed.push(uri)});
 const originalFetch=global.fetch;global.fetch=async()=>new Response('fixture');global.FileReader=class{readAsDataURL(){this.result='data:application/pdf;base64,AAAA';queueMicrotask(()=>this.onload())}abort(){}};
 await act(async()=>{renderer=create(React.createElement(PdfReflowProcessor,{uri:'https://fixture.invalid/book.pdf',onProgress(){},onCancel(){},onError(){},onComplete(){throw Error('Cancelled OCR cannot complete')}}))});
 const web=renderer.root.findByType('WebView');await act(async()=>{await web.props.onMessage(message({type:'page',page:{pageNumber:1,pageWidth:500,pageHeight:700,textItems:[],images:[{src:'fixture',x:0,y:0,width:500,height:700}]}}));await web.props.onMessage(message({type:'complete',totalPages:1}))});
 await act(async()=>renderer.root.findAllByType('Pressable').find(p=>p.findAllByType('Text').some(t=>t.props.children==='Reconhecer texto')).props.onPress());
 for(let n=0;n<100&&!entered;n++)await act(async()=>new Promise(r=>setTimeout(r,1)));assert.equal(entered,true);
 await act(async()=>renderer.unmount());await act(async()=>{gate.resolve();await new Promise(r=>setTimeout(r,5))});assert.ok(removed.includes(target),'Late OCR temp write after unmount must delete its own file');
 // PDF digitalizado com uma página em branco (auditoria 08/12/2026, M12): a página fica como está e o livro abre com o texto das outras;
 // sem texto em página nenhuma, o aviso de OCR continua.
 for(const blankOnly of [false,true]){
   const prose='Texto reconhecido da página digitalizada, com palavras de verdade. '.repeat(30);
   recognize=async(uri,page)=>!blankOnly&&page.pageNumber===1?[{text:prose,x:20,y:600,width:300,height:12}]:[];
   let completed=null,failed=null,scanRenderer;
   await act(async()=>{scanRenderer=create(React.createElement(PdfReflowProcessor,{uri:'https://fixture.invalid/scan.pdf',onProgress(){},onCancel(){},onError(text){failed=text},onComplete:async document=>{completed=document}}))});
   const scanWeb=scanRenderer.root.findByType('WebView'),scan=pageNumber=>({pageNumber,pageWidth:500,pageHeight:700,textItems:[],images:[{src:'fixture',x:0,y:0,width:500,height:700}]});
   await act(async()=>{await scanWeb.props.onMessage(message({type:'page',page:scan(1)}));await scanWeb.props.onMessage(message({type:'page',page:scan(2)}));await scanWeb.props.onMessage(message({type:'complete',totalPages:2}))});
   await act(async()=>scanRenderer.root.findAllByType('Pressable').find(p=>p.findAllByType('Text').some(t=>t.props.children==='Reconhecer texto')).props.onPress());
   for(let n=0;n<400&&!completed&&!failed;n++)await act(async()=>new Promise(r=>setTimeout(r,1)));
   if(blankOnly){assert.equal(completed,null);assert.match(String(failed),/OCR não encontrou texto legível suficiente neste PDF/,'sem texto nenhum: o aviso continua')}
   else{assert.equal(failed,null,'a página em branco não derruba o livro');assert.ok(completed&&completed.characterCount>500,'o livro abre com o texto reconhecido');assert.deepEqual(completed.derivation?.ocrPages,[1],'só a página reconhecida conta como OCR')}
   await act(async()=>scanRenderer.unmount());
 }
 // B8: o Android soma as ilustrações das páginas já lidas; antes mostrava só as da página atual.
 {let seen=[],countRenderer;await act(async()=>{countRenderer=create(React.createElement(PdfReflowProcessor,{uri:'https://fixture.invalid/count.pdf',onProgress(p){seen.push(p.imageCount)},onCancel(){},onError(){},onComplete(){}}))});
  const countWeb=countRenderer.root.findByType('WebView');await act(async()=>{await countWeb.props.onMessage(message({type:'progress',currentPage:1,totalPages:3,imageCount:2}));await countWeb.props.onMessage(message({type:'progress',currentPage:2,totalPages:3,imageCount:0}));await countWeb.props.onMessage(message({type:'progress',currentPage:3,totalPages:3,imageCount:1}))});
  assert.deepEqual(seen.filter(n=>n!==undefined).slice(-3),[2,2,3],'B8: running total');await act(async()=>countRenderer.unmount());}
 // B6 (auditoria 08/12/2026): no Android, senha e PDF danificado têm frase própria; o resto não repete "o PDF Original continua disponível",
 // que o leitor já diz ao voltar a ele.
 for(const [failure,expected] of [[{errorName:'PasswordException',message:'No password given'},'Este PDF tem senha.'],[{errorName:'InvalidPDFException',message:'Invalid PDF structure.'},'Este PDF está danificado'],[{errorName:'Error',message:'Unexpected token'},'']]){
   let failed=null,errorRenderer;await act(async()=>{errorRenderer=create(React.createElement(PdfReflowProcessor,{uri:'https://fixture.invalid/error.pdf',onProgress(){},onCancel(){},onError(text){failed=text},onComplete(){throw Error('no')}}))});
   await act(async()=>{await errorRenderer.root.findByType('WebView').props.onMessage(message({type:'error',...failure}))});
   if(expected)assert.ok(failed.startsWith(expected),failed);else assert.equal(failed,'','generic failure: only the reader sentence, no duplicate');
   assert.doesNotMatch(failed,/PDF Original continua disponível/);await act(async()=>errorRenderer.unmount());
 }
 global.fetch=originalFetch;delete global.FileReader;
 console.log('PASS actual Native processor: password/damaged reasons and no duplicate message (B6), commit lease, cancel in final 1%, unmount, cache failure, single terminal, extraction release and late OCR temp cleanup; a blank scanned page no longer fails OCR of the whole book (M12). Controlled bridge/IO, not device validation.');
})().catch(e=>{console.error(e);process.exitCode=1});
