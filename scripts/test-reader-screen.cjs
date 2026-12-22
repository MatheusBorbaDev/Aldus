// Actual ReaderScreen orchestration; storage, viewers and native hardware boundaries controlled.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),cp=require('node:child_process');
const React=require('../.expo/auth-test-tools/node_modules/react'),{act,create}=require('../.expo/auth-test-tools/node_modules/react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const baseline=process.argv.includes('--baseline'),finalizationBaseline=process.argv.includes('--finalization-baseline'),cache=new Map(),timers=new Map(),listeners=new Set(),writes=[],back=new Set(),brightness=[];let timerId=0,fixture='reflow',hideReadingCounts=false;
let reader={progress:0,controlsVisible:false,setProgress:v=>setReader({progress:v}),setControlsVisible:v=>setReader({controlsVisible:v}),toggleControls:()=>setReader({controlsVisible:!reader.controlsVisible})};
function setReader(next){reader={...reader,...next};listeners.forEach(fn=>fn());}
const readerStore=()=>React.useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn)},()=>reader);readerStore.getState=()=>reader;
const navigation=[],noop=()=>{},widget=name=>props=>React.createElement(name,props,props.children);
const palette={background:'#fff',panel:'#eee',text:'#222',secondaryText:'#777',accent:'#a54'};
const dependencies={highlightRepository:{listByBookId:async()=>[]},openBook:{execute:async id=>({book:{id,title:'Fixture',mimeType:fixture==='epub'?'application/epub+zip':'application/pdf',filePath:'file:///fixture',fileName:'fixture.pdf',fileSize:123,fileHash:'fixture-signature'},chapters:fixture==='epub'?[{id:'epub',title:'Chapter',html:'<p>Text</p>',characterCount:4}]:[],progress:{percentage:fixture==='preview'?0:.5}})},pdfReaderSettings:{get:async()=>({...load('src/domain/types/pdfReader.ts').defaultPdfReaderSettings,mode:fixture==='original'?'original':'reflow',reflowProgress:fixture==='preview'?0:.5,originalProgress:.2}),save:async()=>{}},pdfReflowCache:{findByBookId:async()=>null,save:async()=>{}},updateReadingProgress:{execute:async x=>writes.push(x)}};
function load(file){if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const input=(baseline||finalizationBaseline)&&file.endsWith('ReaderScreen.tsx')?cp.execFileSync('git',['show',(finalizationBaseline?'3df3f5b':'77c490c')+':'+file],{encoding:'utf8'}):fs.readFileSync(file,'utf8');const code=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
new Function('require','exports','setTimeout','clearTimeout',code)(name=>{
if(name==='react')return React;if(name==='react/jsx-runtime')return require('../.expo/auth-test-tools/node_modules/react/jsx-runtime');if(name.includes('ui/tokens'))return require('./community-test-loader.cjs')({'react-native':{Platform:{OS:'android'}}})('src/ui/tokens.ts');if(name==='react-native')return {View:'View',Text:'Text',Pressable:'Pressable',ActivityIndicator:'Spinner',StatusBar:'StatusBar',Platform:{OS:'android'},StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,bottom:0,left:0,right:0}},AppState:{currentState:'active',addEventListener:()=>({remove:noop})},BackHandler:{addEventListener:(_,fn)=>{back.add(fn);return {remove:()=>back.delete(fn)}}},useWindowDimensions:()=>({width:420,height:780})};if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:32,bottom:24,left:5,right:7})};if(name==='expo-router')return {router:{push:(...a)=>navigation.push(['push',...a]),dismissTo:(...a)=>navigation.push(['dismissTo',...a])}};if(name==='expo-brightness')return {isAvailableAsync:async()=>{brightness.push('check');return false;},restoreSystemBrightnessAsync:async()=>{brightness.push('restore');}};if(name.includes('/services/dependencies'))return {appDependencies:dependencies};if(name.includes('/stores/readerStore'))return {useReaderStore:readerStore};if(name.includes('/contexts/ReaderSettingsContext'))return {useReaderSettings:()=>({hideReadingCounts,fontSize:16,fontFamily:'Georgia',marginSize:24,theme:'light',brightness:100,useSystemBrightness:true,palette})};if(name.includes('services/readerFonts'))return {useReaderFontFace:()=>null};if(name.includes('epubOpenMetrics'))return {epubDiagnosticConsole:{log:noop},markEpubOpenEvent:noop,markEpubOpenSpanStart:noop,markEpubOpenSpanEnd:noop};
if(name.endsWith('/StudyPanelControls'))return {studyColorNames:{yellow:'Amarelo',green:'Verde',blue:'Azul',pink:'Rosa',purple:'Roxo'}};
for(const component of ['ReaderShortcutsModal','ReaderSidePanel','ReaderFocusStyles','QuoteCardModal','HighlightSelectionPopup','LookupActions','ReaderLookup','MotionCuesOverlay','StudyBookmarksPanel','ReaderControls','ReaderSettingsPanel','DocumentReaderAdapter','PdfModeChooser','PdfReflowProcessor','PdfReflowPreviewReader','PassageFlashcardComposer','FigureCardComposer'])if(name.endsWith('/'+component))return {[component]:widget(component)};
if(name.startsWith('@/')||name.startsWith('.')){const base=name.startsWith('@/')?name.slice(2):path.posix.join(path.posix.dirname(file),name);return load(['.ts','.tsx'].map(ext=>base+ext).find(p=>fs.existsSync(p)));}return require(name);},exports,file.endsWith('cooperativeWork.ts')?global.setTimeout:fn=>{timers.set(++timerId,fn);return timerId},file.endsWith('cooperativeWork.ts')?global.clearTimeout:id=>timers.delete(id));return exports;}
const flushTimers=async()=>act(async()=>{const due=[...timers.values()];timers.clear();due.forEach(fn=>fn());});
(async()=>{
 const {ReaderScreen}=load('src/presentation/screens/ReaderScreen.tsx');let renderer;
 const builder=load('src/data/local/PdfReflowDocumentBuilder.ts');const valid=builder.buildPdfReflowDocument([{pageNumber:1,pageWidth:500,pageHeight:700,textItems:[{text:'A readable paragraph. '.repeat(100),x:20,y:600,width:300,height:12}],images:[]}],1);
 const restoredPositions=[];await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'reflow',onPositionRestored:id=>restoredPositions.push([id,reader.progress])}));});
 if(baseline){const doc=renderer.root.findByType('DocumentReaderAdapter');assert.equal(doc.props.pdfReflowChapters.length,0);await act(async()=>doc.props.onEpubPageInfo({pageNumber:1,totalPages:1,chapterIndex:0,layoutReady:true}));await flushTimers();assert.equal(writes.at(-1).percentage,0);console.log('REPRODUCED empty Reflow before publication clears saved .5 progress to 0');await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onCancel());const original=renderer.root.findByType('DocumentReaderAdapter');await act(async()=>original.props.onPdfTotalPages(101));assert.equal(renderer.root.findByType('DocumentReaderAdapter').props.pdfPage,51);console.log('REPRODUCED cancel restores Reflow .5 instead of Original .2');await act(async()=>renderer.unmount());return;}
 assert.equal(renderer.root.findAllByType('DocumentReaderAdapter').length,0,'Must not instantiate an empty candidate document during preparation');assert.equal(reader.progress,.5);assert.deepEqual(restoredPositions,[['reflow',.5]],'avisa uma vez que a posição deste livro já está no leitor (M4)');
 await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid));
 const getDoc=()=>renderer.root.findByType('DocumentReaderAdapter');let doc=getDoc();assert.equal(doc.props.initialRestorePending,true);
 const report=async(page,total,ready)=>act(async()=>getDoc().props.onEpubPageInfo({pageNumber:page,totalPages:total,chapterIndex:0,layoutReady:ready}));
 await report(1,3,false);assert.equal(reader.progress,.5);assert.equal(writes.length,0);
 await report(1,101,true);assert.equal(getDoc().props.epubPage,51);assert.equal(getDoc().props.restoreTargetReady,true);assert.equal(writes.length,0);
 await report(51,101,true);await flushTimers();assert.equal(getDoc().props.initialRestorePending,false);assert.equal(writes.at(-1).pageNumber,51);assert.equal(writes.at(-1).percentage,.5);
 const instance=getDoc();for(let i=0;i<10;i++)await act(async()=>reader.toggleControls());assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);
 // Outra tela aberta por cima do leitor (auditoria 08/12/2026, M1): as teclas ficam com ela; de volta ao leitor, voltam, sem reabrir o livro.
 const showReader=async focused=>act(async()=>renderer.update(React.createElement(ReaderScreen,{bookId:'reflow',onPositionRestored:id=>restoredPositions.push([id,reader.progress]),focused})));
 // A barra de status e o brilho também (M2).
 brightness.length=0;await showReader(false);assert.equal(renderer.root.findAllByType('StatusBar').length,0,'escondido: a barra de status é a da tela de cima');
 assert.deepEqual(brightness,['restore'],'escondido: o brilho do sistema volta');assert.equal(getDoc().props.keyboard,false,'escondido: as teclas ficam com a tela de cima');assert.strictEqual(getDoc(),instance,'sem reabrir o livro');
 await showReader(true);assert.equal(renderer.root.findAllByType('StatusBar').length,1);assert.deepEqual(brightness,['restore','check'],'de volta ao leitor, o brilho dele volta');
 assert.equal(getDoc().props.keyboard,true,'de volta ao leitor');assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);
 await act(async()=>renderer.root.findByType('ReaderControls').props.onSettings());assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);
 await act(async()=>renderer.root.findByType('ReaderControls').props.onBack());assert.deepEqual(navigation,[['dismissTo','/(tabs)/library']],'Leaving the reader pops it off the stack instead of pushing the Library over a mounted reader');navigation.length=0;
 hideReadingCounts=true;await act(async()=>setReader({controlsVisible:true}));assert.equal(renderer.root.findByType('ReaderControls').props.hideReadingCounts,true);assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);
 const writesBeforeFocus=writes.length;await act(async()=>renderer.root.findByType('ReaderSettingsPanel').props.onReadInFocus());assert.equal(reader.controlsVisible,false);assert.equal(renderer.root.findByType('ReaderSettingsPanel').props.visible,false);assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);assert.equal(writes.length,writesBeforeFocus);
 await act(async()=>setReader({controlsVisible:true}));assert.equal(getDoc().props.epubPage,51);
 const preferences=renderer.root.findByType('ReaderSettingsPanel');await act(async()=>preferences.props.onPdfSettingsChange({...preferences.props.pdfSettings,fontSize:22,lineHeight:1.8}));assert.strictEqual(getDoc(),instance);assert.equal(getDoc().props.epubPage,51);
 await report(1,101,true);await flushTimers();assert.equal(writes.at(-1).pageNumber,1);assert.equal(writes.at(-1).percentage,0,'An acknowledged real navigation to page 1 must be accepted');
 await act(async()=>renderer.unmount());assert.equal(back.size,0);
 // Back during preparation returns to the preserved Original mode progress.
 writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'cancel'}));});assert.equal(back.size,1);
 // Com outra tela por cima (M2), o voltar do Android é dela; de volta ao leitor, volta a cancelar a preparação.
 await act(async()=>renderer.update(React.createElement(ReaderScreen,{bookId:'cancel',focused:false})));assert.equal(back.size,0,'escondido: o voltar vai para a tela de cima');
 await act(async()=>renderer.update(React.createElement(ReaderScreen,{bookId:'cancel'})));assert.equal(back.size,1);
 await act(async()=>{assert.equal([...back][0](),true)});assert.equal(getDoc().props.pdfReadingMode,'original');
 await act(async()=>getDoc().props.onPdfTotalPages(101));assert.equal(getDoc().props.pdfPage,21);assert.equal(reader.progress,.2);
 // PDF Original word (30/11/2026): only look up, never highlight; stale or closed answers are ignored; the document and progress stay put.
 {const popups=()=>renderer.root.findAllByType('HighlightSelectionPopup'),word=w=>({word:w,context:'the '+w+' of',empty:false}),docBefore=getDoc(),writesBefore=writes.length;
  await act(async()=>getDoc().props.onLongPressText(30,40));const ask=getDoc().props.pdfWordRequest;assert.deepEqual([ask.x,ask.y],[30,40]);
  assert.equal(popups()[0].props.busy,true);assert.equal(popups()[0].props.quote,null);assert.equal(popups()[0].props.lookup,null);
  await act(async()=>getDoc().props.onLongPressText(99,99));assert.strictEqual(getDoc().props.pdfWordRequest,ask,'one word at a time');
  await act(async()=>getDoc().props.onPdfWord(ask.id-1,word('old')));assert.equal(popups()[0].props.quote,null,'stale answer ignored');
  await act(async()=>getDoc().props.onPdfWord(ask.id,word('house')));
  assert.deepEqual([popups()[0].props.quote,popups()[0].props.markable,popups()[0].props.busy],['house',false,false]);
  assert.deepEqual([popups()[0].props.lookup.props.text,popups()[0].props.lookup.props.context,popups()[0].props.lookup.props.target],['house','the house of','pt']);
  await act(async()=>popups()[0].props.onCancel());assert.equal(popups().length,0);assert.equal(getDoc().props.pdfWordRequest,null);
  await act(async()=>getDoc().props.onPdfWord(ask.id,word('late')));assert.equal(popups().length,0,'a late answer does not reopen it');
  await act(async()=>getDoc().props.onLongPressText(1,2));await act(async()=>getDoc().props.onPdfWord(getDoc().props.pdfWordRequest.id,{word:null,context:'',empty:true}));
  assert.match(popups()[0].props.error,/Leitura Livre/);assert.equal(popups()[0].props.lookup,null);await act(async()=>popups()[0].props.onCancel());
  assert.strictEqual(getDoc(),docBefore);assert.equal(getDoc().props.pdfPage,21);assert.equal(writes.length,writesBefore,'looking up a word saves nothing');}
 // Única/Dupla (auditoria 08/12/2026, M5): o PDF recarrega com outra contagem de páginas e fica na página da leitura atual, não na da abertura.
 {const layout=async value=>{const panel=renderer.root.findByType('ReaderSettingsPanel');await act(async()=>panel.props.onPdfSettingsChange({...panel.props.pdfSettings,layout:value}));};
  await act(async()=>getDoc().props.onPdfScrollPage(51));assert.equal(reader.progress,.5);
  await layout('double');await act(async()=>getDoc().props.onPdfTotalPages(202));assert.equal(getDoc().props.pdfPage,102,'Dupla: a página da leitura atual, não a 41 da abertura');
  await layout('single');await act(async()=>getDoc().props.onPdfTotalPages(101));assert.equal(getDoc().props.pdfPage,51,'e de volta à Única');}
 // Cartão de figura (15/12/2026): só no PDF Original. Marcações abre o editor na página da leitura; a imagem é pedida ao visualizador
 // e volta pelo mesmo número; resposta velha não vale; fechar não remonta o documento nem salva posição.
 {const docBefore=getDoc(),writesBefore=writes.length,size={maxSide:1400,maxChars:3000000};
  await act(async()=>renderer.root.findByType('ReaderControls').props.onStudy());
  await act(async()=>renderer.root.findByType('StudyBookmarksPanel').props.onFigureCard());
  assert.equal(renderer.root.findAllByType('StudyBookmarksPanel').length,0,'Marcações fecha');
  const composer=()=>renderer.root.findByType('FigureCardComposer');
  assert.deepEqual([composer().props.page,composer().props.totalPages,composer().props.book.id,composer().props.book.title],[51,101,'cancel','Fixture']);
  let first,image;await act(async()=>{first=composer().props.render(51,null,size);});const old=getDoc().props.pdfFigureRequest;
  await act(async()=>{image=composer().props.render(51,{x:.1,y:.1,width:.5,height:.5},size);});assert.equal(await first,null,'um pedido por vez');
  const ask=getDoc().props.pdfFigureRequest;assert.deepEqual([ask.page,ask.region,ask.maxSide],[51,{x:.1,y:.1,width:.5,height:.5},1400]);assert.notEqual(ask.id,old.id);
  const answer={dataUrl:'data:image/jpeg;base64,AAAA',width:10,height:10};
  await act(async()=>getDoc().props.onPdfFigure(old.id,answer));assert.strictEqual(getDoc().props.pdfFigureRequest,ask,'resposta velha não vale');
  await act(async()=>getDoc().props.onPdfFigure(ask.id,answer));assert.strictEqual(await image,answer);assert.equal(getDoc().props.pdfFigureRequest,null);
  await act(async()=>composer().props.onDone('Cartão de figura criado no deck “Grifos: Fixture”.'));await act(async()=>composer().props.onClose());
  assert.equal(renderer.root.findAllByType('FigureCardComposer').length,0);
  assert.strictEqual(getDoc(),docBefore,'o documento não remonta');assert.equal(getDoc().props.pdfPage,51);assert.equal(writes.length,writesBefore,'o cartão não salva posição');}
 await act(async()=>renderer.unmount());
 for(const terminal of ['onCancel','onError','onComplete']) {
   await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'terminal-'+terminal}));});
   const processor=renderer.root.findByType('PdfReflowProcessor');
   await act(async()=>processor.props[terminal](terminal==='onComplete'?{...valid,extractionQuality:undefined}:'Invalid extracted text'));
   assert.equal(getDoc().props.pdfReadingMode,'original');await act(async()=>getDoc().props.onPdfTotalPages(101));assert.equal(getDoc().props.pdfPage,21);assert.equal(reader.progress,.2);await act(async()=>renderer.unmount());
 }
 // A pending position write must neither revert mode nor be lost on closing.
 await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'mode-race'}));});
 await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid));await report(1,101,true);await report(51,101,true);
 await act(async()=>renderer.root.findByType('ReaderSettingsPanel').props.onPdfModeChange('original'));await flushTimers();assert.equal(getDoc().props.pdfReadingMode,'original');await act(async()=>renderer.unmount());
 writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'close'}));});
 await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid));await report(1,101,true);await report(51,101,true);await act(async()=>renderer.unmount());await flushTimers();assert.equal(writes.at(-1)?.pageNumber,51,'Last acknowledged position must survive immediate close');
 // Cache completion is part of preparation, not an unobserved background write.
 let releaseSave,saveStarted=false,publication,notifySaveStarted;
 const observeSaveStart=()=>new Promise(resolve=>{notifySaveStarted=resolve});
 let saveStartedSignal=observeSaveStart();
 dependencies.pdfReflowCache.save=async()=>{saveStarted=true;await new Promise(resolve=>{releaseSave=resolve;notifySaveStarted()})};
 // The cooperative pipeline crosses real host timers. A fixed number of
 // setImmediate turns can finish before those timers run on a fast CI host.
 const waitForSaveStart=()=>act(async()=>{
   await Promise.race([saveStartedSignal,publication.then(()=>{throw new Error('Publication ended before requesting the cache write')})]);
 });
 await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'cache-cancel'}));});
 await act(async()=>{publication=renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid)});
 await waitForSaveStart();assert.equal(saveStarted,true);
 assert.equal(renderer.root.findAllByType('DocumentReaderAdapter').length,0,'Do not publish Reflow before cache commit');
 assert.equal(renderer.root.findAllByType('PdfReflowProcessor').length,1,'Final cache write must remain cancellable/Back-handled');
 await act(async()=>{[...back][0]()});assert.equal(getDoc().props.pdfReadingMode,'original');
 await act(async()=>{releaseSave();await publication});assert.equal(getDoc().props.pdfReadingMode,'original','Late cache write cannot restore cancelled Reflow');await act(async()=>renderer.unmount());
 saveStarted=false;saveStartedSignal=observeSaveStart();
 await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'cache-commit'}));});
 await act(async()=>{publication=renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid)});
 await waitForSaveStart();assert.equal(saveStarted,true);
 await act(async()=>{releaseSave();await publication});assert.equal(getDoc().props.pdfReadingMode,'reflow');assert.ok(getDoc().props.pdfReflowChapters[0].html.includes('readable'));
 await act(async()=>renderer.unmount());
 dependencies.pdfReflowCache.save=async()=>{};
 fixture='epub';writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'epub'}));});
 await report(1,3,false);assert.equal(getDoc().props.epubPage,1);assert.equal(reader.progress,.5);
 await report(1,101,true);assert.equal(getDoc().props.epubPage,51);await report(51,101,true);await flushTimers();assert.equal(writes.at(-1).pageNumber,51);
 const surface=getDoc().parent.parent.props.style;assert.deepEqual(surface[1],{top:32,bottom:24,left:5,right:7});
 await act(async()=>renderer.unmount());
 // A persisted textual anchor owns restoration until its dedicated ACK, not page-1/layout messages.
 const anchor={version:1,kind:'epub-text',chapterId:'epub',start:0,end:4,quote:'Text',prefix:'',suffix:'',path:[0]};
 const location=load('src/domain/types/readerLocation.ts').encodeReaderLocation('epub',anchor);
 const oldOpen=dependencies.openBook.execute;dependencies.openBook.execute=async id=>{const item=await oldOpen(id);return {...item,progress:{...item.progress,cfiPosition:location}}};
 // Estudo 2.0, fase 2: "Ver no livro" pede um trecho antes de o livro abrir; o leitor só vai até ele depois de restaurar a posição.
 const jump=load('src/presentation/services/readerJump.ts'),jumpAnchor={...anchor,start:10,end:14,quote:'More'};if(!baseline&&!finalizationBaseline)jump.requestReaderJump('anchor-cold',jumpAnchor);
 writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'anchor-cold'}));});
 // B2: o livro leva mais que o prazo do pedido para ficar pronto; o trecho pedido não se perde (o leitor o pegou ao abrir).
 const realDateNow=Date.now;if(!baseline&&!finalizationBaseline)Date.now=()=>realDateNow()+jump.READER_JUMP_TTL_MS+60_000;
 await report(1,101,true);if(!baseline&&!finalizationBaseline)assert.notEqual(getDoc().props.studyRequest?.type,'studyNavigate','the jump waits for the saved position');assert.deepEqual(getDoc().props.restoreTextAnchor,anchor);assert.equal(writes.length,0);assert.equal(getDoc().props.restoreTargetReady,true);
 await act(async()=>getDoc().props.onEpubPageInfo({pageNumber:1,totalPages:101,chapterIndex:0,layoutReady:true,origin:'LAYOUT_RECALC',operationId:0}));assert.equal(writes.length,0);
 // Virar a página antes de a posição salva ser aplicada (auditoria 08/12/2026, M10): o toque, o controle deslizante e o sumário esperam;
 // antes, a virada cancelava a restauração no documento e o leitor ficava preso, sem gravar nada.
 if(!baseline&&!finalizationBaseline){const pending=getDoc().props.epubNavigationRequest;await act(async()=>getDoc().props.onNextPage());await act(async()=>getDoc().props.onProgressChange(.9));
  assert.strictEqual(getDoc().props.epubNavigationRequest,pending,'no navigation while the saved position is being applied');assert.equal(getDoc().props.initialRestorePending,true);}
 const restored={pageNumber:37,totalPages:101,chapterIndex:0,layoutReady:true,origin:'RESTORE',operationId:0,readingAnchor:anchor,anchorRestoreStatus:'exact'};
 await act(async()=>getDoc().props.onEpubPageInfo(restored));assert.equal(getDoc().props.epubPage,37);assert.equal(getDoc().props.initialRestorePending,false);assert.equal(writes.at(-1).cfiPosition,location);
 const committed=writes.length;for(let i=0;i<4;i++)await act(async()=>getDoc().props.onEpubPageInfo({...restored,origin:'LAYOUT_RECALC'}));assert.equal(writes.length,committed);
 // Recontar páginas (painel encaixado, janela, fonte) põe o mesmo trecho noutra página: isso não é leitura e não grava (22/12/2026).
 if(!baseline&&!finalizationBaseline)for(const origin of ['LAYOUT_RECALC','SETTINGS_LAYOUT']){await act(async()=>getDoc().props.onEpubPageInfo({...restored,pageNumber:66,totalPages:180,origin}));assert.equal(writes.length,committed,origin+' with another page count keeps the saved position');}
 if(!baseline&&!finalizationBaseline)await act(async()=>getDoc().props.onEpubPageInfo({...restored,origin:'LAYOUT_RECALC'}));
 if(!baseline&&!finalizationBaseline){await act(async()=>getDoc().props.onNextPage());assert.equal(getDoc().props.epubNavigationRequest?.direction,1,'restored: turning the page works again (M10)');}
 Date.now=realDateNow;
 if(!baseline&&!finalizationBaseline){const go=getDoc().props.studyRequest;assert.equal(go?.type,'studyNavigate','B2: a slow opening keeps the jump');assert.deepEqual(go.anchor,jumpAnchor);assert.equal(jump.takeReaderJump('anchor-cold'),null,'one jump only');
  await act(async()=>getDoc().props.onStudyResult({id:go.id,status:'missing'}));const warned=renderer.root.findByType('StudyBookmarksPanel');assert.match(warned.props.feedback,/Este trecho não foi encontrado nesta edição/,'a missing trecho warns and does not move');assert.equal(getDoc().props.epubPage,37);
  await act(async()=>warned.props.onClose());}
 // Only an explicit selection opens the highlight composer; capturing a marker is separate.
 await act(async()=>renderer.root.findByType('ReaderControls').props.onStudy());
 let panel=()=>renderer.root.findByType('StudyBookmarksPanel');assert.equal(panel().props.onFigureCard,undefined,'EPUB não tem cartão de figura');
 assert.equal(panel().props.selectionCaptured,false);
 await act(async()=>panel().props.onCapture());let request=getDoc().props.studyRequest;
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor}));assert.equal(panel().props.selectionCaptured,false);
 await act(async()=>panel().props.onSelectText());request=getDoc().props.studyRequest;assert.equal(request.type,'studySelection');assert.equal(request.enabled,true);
 assert.equal(renderer.root.findAllByType('StudyBookmarksPanel').length,0);
 await act(async()=>getDoc().props.onStudyResult({id:request.id-1,status:'captured',anchor}));assert.equal(renderer.root.findAllByType('StudyBookmarksPanel').length,0,'Old selection result ignored');
 // Phase B: the selection now ends in the highlight pop-up; "Adicionar nota" opens the panel with the trecho.
 const popup=()=>renderer.root.findAllByType('HighlightSelectionPopup')[0];
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor}));assert.equal(popup().props.quote,anchor.quote);assert.equal(renderer.root.findAllByType('StudyBookmarksPanel').length,0);
 assert.equal(getDoc().props.panelOpen,true,'page touch zones are suspended while the pop-up is open');
 // B13 (auditoria 08/12/2026): com o pop-up do grifo aberto, o voltar do Android fecha o pop-up e não sai do livro.
 {const handlers=[...back];assert.ok(handlers.length>0,'the pop-up takes Back');let handled;await act(async()=>{handled=handlers.at(-1)();});assert.equal(handled,true);
  assert.equal(renderer.root.findAllByType('HighlightSelectionPopup').length,0,'B13: Back closes the pop-up, not the book');assert.equal(back.size,handlers.length-1,'listener released');
  await act(async()=>renderer.root.findByType('ReaderControls').props.onStudy());await act(async()=>panel().props.onSelectText());request=getDoc().props.studyRequest;
  await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor}));assert.equal(popup().props.quote,anchor.quote);}
 await act(async()=>popup().props.onNote());assert.equal(renderer.root.findAllByType('HighlightSelectionPopup').length,0);
 assert.deepEqual([getDoc().props.studyRequest.type,getDoc().props.studyRequest.enabled],['studySelection',false],'document selection is released');
 assert.equal(panel().props.selectionCaptured,true);assert.deepEqual(panel().props.capture,anchor);
 await act(async()=>panel().props.onCaptureConsumed());assert.equal(panel().props.selectionCaptured,false);assert.equal(panel().props.capture,null);
 assert.equal(getDoc().props.epubPage,37);assert.equal(writes.length,committed,'Opening and saving panel state cannot write reading progress');
 // B4 (auditoria 08/12/2026): página só de imagem, sem âncora de texto; a âncora antiga (de outra página) não é gravada com ela.
 if(!baseline&&!finalizationBaseline){await act(async()=>getDoc().props.onEpubPageInfo({pageNumber:38,totalPages:101,chapterIndex:0,layoutReady:true,origin:'NEXT_PAGE',operationId:91}));
  assert.equal(writes.at(-1).pageNumber,38);assert.equal(writes.at(-1).cfiPosition,null,'B4: image page saves no stale text anchor');
  await act(async()=>getDoc().props.onEpubPageInfo({...restored,origin:'PREVIOUS_PAGE',operationId:92}));assert.equal(writes.at(-1).cfiPosition,location,'back on text: the anchor is saved again');assert.equal(getDoc().props.epubPage,37);writes.length-=2;/* as duas gravações desta checagem; as contagens seguintes continuam valendo */}
 // Press-and-hold: word under the finger, adjust, save with one color; a failed save keeps the trecho.
 await act(async()=>panel().props.onClose());assert.equal(typeof getDoc().props.onLongPressText,'function');
 await act(async()=>getDoc().props.onLongPressText(120,300));request=getDoc().props.studyRequest;assert.deepEqual([request.type,request.x,request.y],['studySelectAt',120,300]);assert.equal(popup().props.busy,true);
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'error',message:'Pressione sobre uma palavra do texto.'}));assert.equal(popup().props.quote,null);assert.match(popup().props.error,/Pressione sobre uma palavra/);
 await act(async()=>popup().props.onCancel());assert.equal(renderer.root.findAllByType('HighlightSelectionPopup').length,0);
 // Drag after press-and-hold from the touch zones (23/11/2026): the zones stay mounted while the finger is down, the finger is
 // forwarded with the press request id, and release asks for the final trecho; a press without drag sends nothing more.
 await act(async()=>getDoc().props.onZoneLongPressText(150,320));const press=getDoc().props.studyRequest;assert.equal(press.type,'studySelectAt');
 assert.equal(getDoc().props.textGesture,true,'touch zones stay while the finger is down');assert.equal(getDoc().props.panelOpen,true);
 await act(async()=>getDoc().props.onDragText(200,400,false,true));request=getDoc().props.studyRequest;
 assert.deepEqual([request.type,request.id,request.x,request.y,request.final],['studyDragTo',press.id,200,400,false]);
 await act(async()=>getDoc().props.onStudyResult({id:press.id,status:'captured',anchor:{...anchor,end:anchor.start+3,quote:anchor.quote.slice(0,3)}}));assert.equal(popup().props.quote,anchor.quote.slice(0,3));
 await act(async()=>getDoc().props.onDragText(220,420,true,true));request=getDoc().props.studyRequest;
 assert.deepEqual([request.type,request.id,request.final],['studyDragTo',press.id,true]);assert.equal(popup().props.busy,true);assert.equal(getDoc().props.textGesture,false,'release ends the gesture');
 await act(async()=>getDoc().props.onStudyResult({id:press.id,status:'captured',anchor}));assert.equal(popup().props.quote,anchor.quote,'the dragged trecho replaces the word');assert.equal(popup().props.busy,false);
 await act(async()=>popup().props.onCancel());
 await act(async()=>getDoc().props.onZoneLongPressText(150,320));const still=getDoc().props.studyRequest;
 await act(async()=>getDoc().props.onDragText(150,320,true,false));assert.equal(getDoc().props.studyRequest,still,'a press without drag sends nothing more');assert.equal(getDoc().props.textGesture,false);
 await act(async()=>popup().props.onCancel());
 await act(async()=>getDoc().props.onLongPressText(150,320));request=getDoc().props.studyRequest;
 const word={...anchor,end:anchor.start+3,quote:anchor.quote.slice(0,3)};
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor:word,sentence:{text:'Uma frase com '+word.quote+'.',at:14}}));assert.equal(popup().props.quote,word.quote);
 // Vocabulário (14/12/2026): "Definir" recebe a frase que o documento mandou, o livro e a âncora da palavra.
 if(!baseline&&!finalizationBaseline){const passage=popup().props.lookup.props.passage;assert.equal(passage.sentence,'Uma frase com '+word.quote+'.');assert.equal(passage.at,14);assert.deepEqual(passage.anchor,word);assert.ok(passage.bookId&&passage.bookTitle);}
 await act(async()=>getDoc().props.onStudyResult({id:request.id-1,status:'captured',anchor}));assert.equal(popup().props.quote,word.quote,'old result ignored');
 await act(async()=>popup().props.onAdjust('growEnd'));request=getDoc().props.studyRequest;assert.deepEqual([request.type,request.op,request.anchor.quote],['studyAdjust','growEnd',word.quote]);
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor}));assert.equal(popup().props.quote,anchor.quote);
 // Phase C: "Compartilhar" opens the quote card with this trecho and the book; closing returns to the pop-up.
 await act(async()=>popup().props.onShare());const card=renderer.root.findByType('QuoteCardModal');assert.equal(card.props.quote,anchor.quote);assert.equal(typeof card.props.title,'string');assert.equal(card.props.paletteName,'classic');
 await act(async()=>card.props.onClose());assert.equal(renderer.root.findAllByType('QuoteCardModal').length,0);assert.equal(popup().props.quote,anchor.quote);
 if(!baseline&&!finalizationBaseline){// Estudo 2.0, fase 2: "Estudar" monta o editor de flashcards só agora, com o trecho e o capítulo; fechar desmonta.
  assert.equal(renderer.root.findAllByType('PassageFlashcardComposer').length,0,'no flashcard editor before Estudar');
  await act(async()=>popup().props.onStudy());const composer=renderer.root.findByType('PassageFlashcardComposer');assert.deepEqual(composer.props.passage.anchor,anchor);assert.ok(composer.props.passage.text.length>0);assert.equal(renderer.root.findAllByType('HighlightSelectionPopup').length,0,'the pop-up closes');
  await act(async()=>composer.props.onDone('Flashcard criado no deck “Grifos: Fixture”.'));await act(async()=>composer.props.onClose());assert.equal(renderer.root.findAllByType('PassageFlashcardComposer').length,0);
  await act(async()=>getDoc().props.onLongPressText(150,320));request=getDoc().props.studyRequest;await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor}));assert.equal(popup().props.quote,anchor.quote);}
 const saved=[];dependencies.highlightRepository.save=async h=>{throw Error('Disco cheio.')};
 await act(async()=>popup().props.onColor('green'));assert.equal(popup().props.quote,anchor.quote,'failed save keeps the trecho');assert.match(popup().props.error,/Disco cheio/);
 dependencies.highlightRepository.save=async h=>{saved.push(h)};
 await act(async()=>popup().props.onColor('green'));assert.equal(saved.length,1);assert.equal(saved[0].colorLabel,'green');assert.equal(saved[0].highlightedText,anchor.quote);assert.equal(JSON.parse(saved[0].startCfi).anchor.start,anchor.start);
 assert.equal(renderer.root.findAllByType('HighlightSelectionPopup').length,0);assert.deepEqual([getDoc().props.studyRequest.type,getDoc().props.studyRequest.enabled],['studySelection',false]);
 assert.ok(JSON.stringify(renderer.toJSON()).includes('Grifo salvo em verde.'),'saved notice');
 assert.equal(writes.length,committed,'selecting and saving a highlight never writes reading progress');
 await act(async()=>renderer.unmount());
 writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'anchor-missing'}));});await report(1,101,true);
 await act(async()=>getDoc().props.onEpubPageInfo({...restored,readingAnchor:null,anchorRestoreStatus:'missing',pageNumber:51}));assert.equal(writes.length,0);assert.match(renderer.root.findByType('StudyBookmarksPanel').props.feedback,/trecho salvo/);
 await act(async()=>getDoc().props.onEpubPageInfo({...restored,pageNumber:52,operationId:1,origin:'TAP_NEXT',anchorRestoreStatus:null}));assert.equal(writes.at(-1).pageNumber,52);
 await act(async()=>renderer.unmount());dependencies.openBook.execute=oldOpen;
 // Leitura Livre (owner's report, 18/11): press-and-hold highlights, the highlight panel is available, and each mode shows only its own highlights.
 // 18/11: the processor validates before handing over; the screen no longer repeats that pass (validated=true), and still
 // refuses an unvalidated document from anyone else.
 { const forged={...valid,extractionQuality:{...valid.extractionQuality,version:99}};
   fixture='reflow';await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'validated-skip'}));});
   await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(forged));
   assert.equal(renderer.root.findAllByType('DocumentReaderAdapter').some(d=>d.props.pdfReadingMode==='reflow'&&d.props.pdfReflowChapters.length>0),false,'unvalidated document refused');
   await act(async()=>renderer.unmount());
   await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'validated-skip-2'}));});
   await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(forged,undefined,true));
   assert.equal(getDoc().props.pdfReadingMode,'reflow');assert.ok(getDoc().props.pdfReflowChapters.length>0,'processor-validated document published without a second pass');
   await act(async()=>renderer.unmount()); }
 const study=load('src/domain/usecases/StudyHighlights.ts');
 const reflowAnchor={version:1,kind:'epub-text',chapterId:'reflow-hl-reflow-0',start:2,end:10,quote:'readable',prefix:'A ',suffix:' p',path:[0]};
 const epubOne=study.createStudyHighlight({bookId:'reflow-hl',anchor:{...reflowAnchor,chapterId:'other'},chapterTitle:'EPUB',color:'blue',id:'h-epub',now:1});
 const reflowOne=study.createStudyHighlight({bookId:'reflow-hl',anchor:reflowAnchor,chapterTitle:'Início',color:'pink',id:'h-reflow',now:2,mode:'pdf-reflow'});
 const legacy={id:'h-legacy',bookId:'reflow-hl',chapterId:'c',startCfi:'epubcfi(/6/2)',endCfi:'epubcfi(/6/4)',highlightedText:'old',colorLabel:'yellow',createdAt:0};
 const future={...reflowOne,id:'h-future',startCfi:reflowOne.startCfi.replace('"pdf-reflow"','"pdf-original"')};
 assert.equal(study.readHighlightLocation(future),null,'an unknown mode is never shown in the wrong reader');
 assert.deepEqual(study.highlightsForReaderMode([epubOne,reflowOne,legacy,future],'epub').map(h=>h.id),['h-epub','h-legacy']);
 assert.deepEqual(study.highlightsForReaderMode([epubOne,reflowOne,legacy,future],'pdf-reflow').map(h=>h.id),['h-reflow']);
 assert.ok(!('mode' in JSON.parse(epubOne.startCfi)),'EPUB highlights keep the old format');
 const oldList=dependencies.highlightRepository.listByBookId;dependencies.highlightRepository.listByBookId=async()=>[epubOne,reflowOne];
 fixture='reflow';writes.length=0;saved.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'reflow-hl'}));});
 await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(valid));
 assert.equal(getDoc().props.pdfReadingMode,'reflow');
 assert.deepEqual(getDoc().props.studyHighlights.map(h=>h.id),['h-reflow'],'Leitura Livre draws only its own highlights');
 assert.equal(typeof renderer.root.findByType('ReaderControls').props.onStudy,'function','the highlight panel opens in Leitura Livre');
 assert.equal(typeof getDoc().props.onLongPressText,'function','press-and-hold is enabled in Leitura Livre');
 await act(async()=>getDoc().props.onLongPressText(80,200));request=getDoc().props.studyRequest;assert.equal(request.type,'studySelectAt');
 await act(async()=>getDoc().props.onStudyResult({id:request.id,status:'captured',anchor:reflowAnchor}));assert.equal(popup().props.quote,'readable');
 await act(async()=>popup().props.onColor('yellow'));assert.equal(saved.length,1);
 const savedLocation=study.readHighlightLocation(saved[0]);assert.equal(savedLocation.mode,'pdf-reflow');assert.equal(savedLocation.anchor.chapterId,'reflow-hl-reflow-0');
 assert.equal(writes.length,0,'highlighting never writes reading progress');
 await act(async()=>renderer.root.findByType('ReaderControls').props.onStudy());
 assert.deepEqual(renderer.root.findByType('StudyBookmarksPanel').props.highlights.map(h=>h.id),['h-reflow']);assert.equal(renderer.root.findByType('StudyBookmarksPanel').props.highlightMode,'pdf-reflow');
 assert.equal(renderer.root.findByType('StudyBookmarksPanel').props.onFigureCard,undefined,'a Leitura Livre não tem cartão de figura: a página não é a do PDF');
 await act(async()=>renderer.unmount());dependencies.highlightRepository.listByBookId=oldList;
 // Leitura Livre preview (18/11/2026): offered only from the start, readable while preparing, Back closes it first, never writes
 // progress; the complete book continues from the paragraph at the top of the preview, located by its text.
 {const lines=text=>{const cut=text.lastIndexOf(' ',text.length>>1);return [{text:text.slice(0,cut),x:70,y:700,width:400,height:11},{text:text.slice(cut+1),x:40,y:684,width:430,height:11}];};
  const pageText=n=>Array.from({length:12},(_,i)=>`Frase ${i} da página ${n} conta a vida de Marx em Londres.`).join(' ');
  const full=builder.buildPdfReflowDocument(Array.from({length:6},(_,i)=>({pageNumber:i+1,pageWidth:500,pageHeight:760,images:[],textItems:lines(pageText(i+1))})),6);
  const paragraphs=full.chapters.flatMap(c=>c.blocks).filter(b=>b.type==='paragraph').map(b=>b.text);assert.equal(paragraphs.length,6);
  const preview={pageCount:3,blocks:paragraphs.slice(0,3).map(text=>({type:'paragraph',text}))};
  const offer=()=>renderer.root.findAll(n=>n.props.accessibilityHint==='Abre as primeiras páginas enquanto o restante é preparado'&&typeof n.props.onPress==='function');
  const previewReader=()=>renderer.root.findAllByType('PdfReflowPreviewReader');
  fixture='reflow';await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'saved-place'}));});
  await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onPreview(preview));
  assert.equal(offer().length,0,'a saved position is never replaced by the opening pages');await act(async()=>renderer.unmount());
  fixture='preview';writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'preview'}));});
  assert.equal(offer().length,0);await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onPreview(preview));
  assert.equal(offer().length,1,'offered once the first pages are ready');await act(async()=>offer()[0].props.onPress());
  assert.equal(previewReader().length,1);assert.deepEqual(previewReader()[0].props.preview,preview);
  assert.equal(renderer.root.findAllByType('PdfReflowProcessor').length,1,'preparation goes on underneath');
  await act(async()=>{assert.equal([...back].at(-1)(),true)});assert.equal(previewReader().length,0,'Back closes the preview');assert.equal(renderer.root.findAllByType('PdfReflowProcessor').length,1,'without cancelling the preparation');
  await act(async()=>offer()[0].props.onPress());await act(async()=>previewReader()[0].props.onResumeText(paragraphs[2]));
  await flushTimers();assert.equal(writes.length,0,'reading the preview writes no progress');
  await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(full,undefined,true));
  assert.equal(previewReader().length,0);assert.equal(offer().length,0);
  const resume=getDoc().props.restoreTextAnchor;assert.equal(resume.chapterId,'preview-reflow-0');assert.ok(paragraphs[2].startsWith(resume.quote),'continues at the paragraph read');
  assert.equal(getDoc().props.initialRestorePending,true,'restored by the reader (missing/ambiguous reported), not assumed');assert.equal(writes.length,0);
  await act(async()=>renderer.unmount());
  writes.length=0;await act(async()=>{renderer=create(React.createElement(ReaderScreen,{bookId:'preview-lost'}));});
  await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onPreview(preview));await act(async()=>offer()[0].props.onPress());
  await act(async()=>previewReader()[0].props.onResumeText('Parágrafo que não existe no livro completo.'));
  await act(async()=>renderer.root.findByType('PdfReflowProcessor').props.onComplete(full,undefined,true));
  assert.equal(getDoc().props.restoreTextAnchor,null,'no guessed position');
  assert.ok(renderer.root.findAll(n=>typeof n.props.message==='string'&&n.props.message.includes('não foi localizado com segurança')).length>0,'and the reader is told');
  await act(async()=>renderer.unmount());fixture='reflow';}
 console.log('PASS ReaderScreen Reflow publication/restore/persistence, EPUB layout acknowledgement, controls/settings identity, real page-1 navigation, hardware Back + preserved Original progress, Native safe owner, Leitura Livre preview (start only, Back, no progress writes, continues by text, unlocated told)');
})().catch(e=>{console.error(e);process.exitCode=1;});
