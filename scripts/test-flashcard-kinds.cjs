// Estudo 2.0, fase 1 (07/12/2026): tipos de flashcard (pergunta, lacuna, V/F, alternativas). Domínio, repositório real com
// armazenamento em memória e componentes reais (editor e sessão) com react-test-renderer. Não é prova em Android nem no navegador.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const React=require('../.expo/auth-test-tools/node_modules/react'),{act,create}=require('../.expo/auth-test-tools/node_modules/react-test-renderer');global.IS_REACT_ACT_ENVIRONMENT=true;
const cache=new Map(),listeners=new Map(),storage=new Map(),pushed=[];let studyRepository;const no=()=>{};let generatedId=0;
const palette={background:'#12171A',card:'#1E2529',surface:'#1B2125',surfaceSecondary:'#20292D',text:'#EEF2F4',secondaryText:'#AAB6BA',textSecondary:'#AAB6BA',separator:'#2F383D',accent:'#E59A76',accentSoft:'#3A2A22',panel:'#1B2125',success:'#86EFAC',danger:'#FCA5A5',onDanger:'#000'};
const navigation={addListener:(event,fn)=>{listeners.set(event,fn);return()=>listeners.delete(event);},dispatch:no};
function load(file){if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function('require','exports',code)(name=>{
 if(name==='react')return React;if(name==='react/jsx-runtime')return require('../.expo/auth-test-tools/node_modules/react/jsx-runtime');
 if(name==='@/src/utils/coverHelper')return {getBookCover:()=>null};if(name==='@/src/ui')return load('src/ui/index.ts');
 if(name==='react-native')return {AppState:{addEventListener:()=>({remove(){}})},View:'View',Text:'Text',Pressable:'Pressable',TextInput:'TextInput',Image:'Image',ScrollView:'ScrollView',KeyboardAvoidingView:'KeyboardAvoidingView',ActivityIndicator:'Spinner',Modal:({visible,children,...props})=>visible?React.createElement('Modal',props,children):null,Platform:{OS:'android',select:o=>o.android??o.default},useWindowDimensions:()=>({width:390,height:844}),StyleSheet:{create:x=>x,hairlineWidth:1,absoluteFill:{}},PanResponder:{create:x=>({panHandlers:x})},AccessibilityInfo:{isReduceMotionEnabled:async()=>true,addEventListener:()=>({remove:no})},Animated:{View:'AnimatedView',Value:class{setValue(){}stopAnimation(){}interpolate(){return 0;}},timing:()=>({start:no,stop:no})}};
 if(name==='expo-router')return {useNavigation:()=>navigation,useLocalSearchParams:()=>({deckId:'deck'}),router:{back:no,canGoBack:()=>false,replace:no,push:route=>pushed.push(route)}};if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:32,bottom:24})};if(name==='@expo/vector-icons')return {Ionicons:'Icon'};
 if(name.includes('/contexts/AuthContext'))return {useAuth:()=>({user:{id:'00000000-0000-4000-8000-000000000001'},canUse:()=>true})};if(name.includes('/contexts/AppThemeContext'))return {useAppTheme:()=>({palette})};
 if(name==='@react-native-async-storage/async-storage')return {getItem:async key=>storage.get(key)??null,setItem:async(key,value)=>storage.set(key,value)};
 if(name==='expo-document-picker')return {getDocumentAsync:async()=>({canceled:true})};
 if(name==='expo-file-system/legacy')return {EncodingType:{Base64:'base64'},readAsStringAsync:async()=> 'AAAA'};
 if(name.includes('/data/local/FlashcardRepository')&&!file.includes('FlashcardRepository'))return {createFlashcardId:()=> `created-card-${++generatedId}`,flashcardsForUser:()=>studyRepository};
 if(name.startsWith('@/')||name.startsWith('.')){const base=name.startsWith('@/')?name.slice(2):path.posix.join(path.posix.dirname(file),name);return load(['.ts','.tsx'].map(ext=>base+ext).find(p=>fs.existsSync(p)));}
 return require(name);
},exports);return exports;}
const text=node=>typeof node==='string'?node:(node.children??[]).map(text).join('');
const pressables=r=>r.root.findAllByType('Pressable');
const byText=(r,label)=>pressables(r).find(n=>text(n)===label);
const byLabel=(r,label)=>pressables(r).find(n=>n.props.accessibilityLabel===label);
const press=async(node,what)=>{assert.ok(node,'Missing control '+what);await act(async()=>{await node.props.onPress();});};

const types=load('src/domain/types/flashcards.ts'),cloze=load('src/domain/study/flashcardCloze.ts'),answers=load('src/domain/study/flashcardAnswers.ts');
const card=(over={})=>({id:'c',deckId:'deck',front:'',back:'',difficulty:'MEDIUM',tags:[],status:'approved',interval:1,repetition:0,easeFactor:2.5,dueAt:0,source:types.newFlashcardSource(),createdAt:0,updatedAt:0,...over});

// ---- Domínio: validação por tipo ------------------------------------------------------------------------------------------
const legacy=card({title:'T',statement:'A Terra é plana.',isTrue:false,explanation:'Não é.'});
assert.equal(types.flashcardKind(legacy),'true-false','Sem kind = V/F (gravado antes de 07/12)');
assert.equal(types.isPlayableFlashcard(legacy),true);assert.equal(types.isBattleReadyFlashcard(legacy),true);
assert.match(types.validateFlashcardContent({...legacy,title:''}),/título/);
assert.match(types.validateFlashcardContent({...legacy,isTrue:undefined}),/gabarito/);
const question=card({id:'q',kind:'question',statement:'Como Bentinho descreve os olhos de Capitu?',explanation:'Olhos de ressaca.'});
assert.equal(types.validateFlashcardContent(question),null,'Pergunta não exige título');
assert.equal(types.isBattleReadyFlashcard(question),false,'Batalha só recebe V/F');
assert.match(types.validateFlashcardContent({...question,explanation:' '}),/resposta/);
const future=card({kind:'image-occlusion',statement:'x',explanation:'y'});
assert.equal(types.flashcardKind(future),null);assert.equal(types.isPlayableFlashcard(future),false,'Tipo de versão mais nova fica fora do estudo');
const mc=card({id:'m',kind:'multiple-choice',statement:'Quem narra Dom Casmurro?',options:['Bentinho','Capitu','Escobar'],correctOption:0});
assert.equal(types.validateFlashcardContent(mc),null);
assert.match(types.validateFlashcardContent({...mc,options:['Só uma']}),/2 a 5/);
assert.match(types.validateFlashcardContent({...mc,options:['A','a']}),/diferentes/);
assert.match(types.validateFlashcardContent({...mc,options:['A','']}),/vazias/);
assert.match(types.validateFlashcardContent({...mc,correctOption:3}),/correta/);
assert.match(types.validateFlashcardContent({...mc,options:['a','b','c','d','e','f']}),/2 a 5/);

// ---- Lacunas ----------------------------------------------------------------------------------------------------------------
const sentence='Capitu tinha olhos de ressaca, oblíquos e dissimulados.';
const words=cloze.clozeWords(sentence);assert.deepEqual(words.map(w=>w.text),['Capitu','tinha','olhos','de','ressaca','oblíquos','e','dissimulados'],'Acentos contam; pontuação fica de fora');
const w=t=>words.find(x=>x.text===t);
let gaps=[];for(const t of ['olhos','de','ressaca','oblíquos'])gaps=cloze.toggleClozeWord(sentence,gaps,w(t));
assert.deepEqual(gaps.map(g=>sentence.slice(g.start,g.end)),['olhos de ressaca','oblíquos'],'Palavras lado a lado viram uma lacuna; a vírgula separa');
gaps=cloze.toggleClozeWord(sentence,gaps,w('de'));assert.deepEqual(gaps.map(g=>sentence.slice(g.start,g.end)),['olhos','ressaca','oblíquos'],'Mostrar a do meio divide a lacuna');
assert.equal(cloze.clozeFrontText(sentence,gaps),'Capitu tinha [ … ] de [ … ], [ … ] e dissimulados.');
assert.equal(types.validateFlashcardContent(card({kind:'cloze',statement:sentence,clozes:gaps})),null);
assert.match(types.validateFlashcardContent(card({kind:'cloze',statement:sentence,clozes:[]})),/Toque/);
assert.match(types.validateFlashcardContent(card({kind:'cloze',statement:sentence,clozes:[{start:12,end:13}]})),/Toque/,'Lacuna só de espaço é recusada');
assert.match(types.validateFlashcardContent(card({kind:'cloze',statement:'x'.repeat(2001),clozes:[{start:0,end:1}]})),/2\.000/);
const edited='Capitu tinha olhos de ressaca, oblíquos e falsos.';
assert.deepEqual(cloze.retainClozes(sentence,edited,gaps),gaps,'Editar depois das lacunas mantém');
assert.deepEqual(cloze.retainClozes(sentence,'A '+sentence,gaps),[],'Texto antes das lacunas mudou as posições: saem');
const trimmed=cloze.trimClozeText('  '+sentence+' ',[{start:2+13,end:2+18}]);assert.equal(trimmed.text,sentence);assert.equal(trimmed.text.slice(trimmed.clozes[0].start,trimmed.clozes[0].end),'olhos');
let many=[];const longText=Array.from({length:21},(_,i)=>`p${i},`).join(' ');for(const word of cloze.clozeWords(longText).slice(0,20))many=cloze.toggleClozeWord(longText,many,word);
assert.equal(many.length,20);assert.equal(cloze.toggleClozeWord(longText,many,cloze.clozeWords(longText)[20]),null,'21ª lacuna é recusada');

// ---- Respostas e pontos -----------------------------------------------------------------------------------------------------
assert.deepEqual(answers.evaluateMultipleChoice(1,1,'HIGH'),{isCorrect:true,points:10});
assert.deepEqual(answers.evaluateMultipleChoice(1,1,'LOW'),{isCorrect:true,points:5});
assert.deepEqual(answers.evaluateMultipleChoice(1,0,'HIGH'),{isCorrect:false,points:-10});
assert.deepEqual(answers.evaluateMultipleChoice(1,2,'LOW'),{isCorrect:false,points:-5});
assert.throws(()=>answers.answerFlashcard(question,{kind:'true-false',choice:'XX'}),/não combina/);
assert.throws(()=>answers.answerFlashcard(legacy,{kind:'self',rating:4}),/não combina/,'V/F não aceita autoavaliação');
assert.throws(()=>answers.answerFlashcard(mc,{kind:'multiple-choice',option:7,confidence:'HIGH'}),/alternativas/);
const self=answers.answerFlashcard(question,{kind:'self',rating:3});assert.equal(self.answer.points,0);assert.equal(self.answer.isCorrect,true);assert.equal(self.rating,3);
assert.equal(answers.answerFlashcard(question,{kind:'self',rating:2}).answer.isCorrect,false,'Lembrar em parte conta como erro na revisão');
const order=answers.seededOrder('s1:m',5);assert.deepEqual([...order].sort(),[0,1,2,3,4]);assert.deepEqual(answers.seededOrder('s1:m',5),order,'Mesma semente, mesma ordem');
const copy=answers.sessionCopy(mc,'s1');assert.equal(copy.options[copy.correctOption],'Bentinho','O gabarito acompanha a nova ordem');assert.deepEqual(mc.options,['Bentinho','Capitu','Escobar'],'O original não muda');

(async()=>{
 // ---- Repositório real: sessão mista, durável e idempotente -------------------------------------------------------------------
 const mem=new Map();let fail=false;const store={getItem:async k=>mem.get(k)??null,setItem:async(k,v)=>{if(fail)throw Error('quota');mem.set(k,v);}};
 const {LocalFlashcardRepository}=load('src/data/local/FlashcardRepository.ts');
 const repo=new LocalFlashcardRepository(store,'acc-A'),other=new LocalFlashcardRepository(store,'acc-B');
 const deck={id:'deck',title:'Dom Casmurro',description:'',category:'',bookIds:[],isGenerated:false,createdAt:0,updatedAt:0};await repo.createDeck(deck);
 await repo.createCards([{...legacy,id:'v'},question,card({id:'z',kind:'cloze',statement:sentence,clozes:[{start:13,end:29}]}),mc]);
 const s1=await repo.studySession('deck');assert.equal(s1.cards.length,4,'Os quatro tipos entram na sessão');
 const sessionMc=s1.cards.find(c=>c.id==='m');assert.equal(sessionMc.options[sessionMc.correctOption],'Bentinho');
 const resumed=await repo.studySession('deck');assert.deepEqual(resumed.cards.find(c=>c.id==='m').options,sessionMc.options,'Retomar mantém a ordem das alternativas');
 // B37 (auditoria 08/12/2026): editar o flashcard com a sessão em andamento muda o gabarito ainda não respondido; o já respondido fica.
 await repo.updateCard({...mc,correctOption:1});{const edited=(await repo.studySession('deck')).cards.find(c=>c.id==='m');assert.equal(edited.options[edited.correctOption],'Capitu','a sessão retomada corrige pela versão nova');assert.deepEqual(edited.options,sessionMc.options,'mesma ordem embaralhada');}
 await repo.updateCard(mc);assert.equal((await repo.studySession('deck')).cards.find(c=>c.id==='m').correctOption,sessionMc.correctOption);
 const before=mem.get('acc-A');await assert.rejects(()=>repo.answerStudy(s1.id,'v',{kind:'self',rating:4}),/não combina/);assert.equal(mem.get('acc-A'),before,'Resposta recusada não grava nada');
 let s=await repo.answerStudy(s1.id,'v','DOUBLE_CHECK');assert.equal(s.score,-10,'Escolha V/F antiga continua aceita');s=await repo.answerStudy(s1.id,'v','XX');assert.equal(s.answers.length,1,'Repetir não conta duas vezes');
 await repo.advanceStudy(s1.id,'v');
 {const answered=(await repo.studySession('deck')).cards.find(c=>c.id==='v');await repo.updateCard({...legacy,id:'v',statement:'Enunciado novo'});assert.deepEqual((await repo.studySession('deck')).cards.find(c=>c.id==='v'),answered,'B37: o já respondido não muda');}
 fail=true;await assert.rejects(()=>repo.answerStudy(s1.id,'q',{kind:'self',rating:3}),/quota/);fail=false;
 assert.equal((await repo.studySession('deck')).answers.length,1,'Falha de gravação não deixa resposta pela metade');
 s=await repo.answerStudy(s1.id,'q',{kind:'self',rating:3});assert.equal(s.score,-10,'Pergunta não soma pontos');await repo.advanceStudy(s1.id,'q');
 s=await repo.answerStudy(s1.id,'z',{kind:'self',rating:1});await repo.advanceStudy(s1.id,'z');
 s=await repo.answerStudy(s1.id,'m',{kind:'multiple-choice',option:sessionMc.correctOption,confidence:'HIGH'});assert.equal(s.score,0,'Alternativa certa com certeza: +10');
 s=await repo.advanceStudy(s1.id,'m');assert.equal(s.completed,true);
 const snap=await repo.load();assert.deepEqual(snap.reviews.map(r=>[r.cardId,r.rating]),[['v',1],['q',3],['z',1],['m',4]],'Cada resposta vira revisão com a nota certa');
 assert.equal(snap.cards.find(c=>c.id==='q').repetition,1);assert.equal(snap.cards.find(c=>c.id==='z').repetition,0,'Não lembrei volta ao começo');
 assert.equal((await other.load()).cards.length,0,'Conta B não vê os flashcards da conta A');

 // ---- Editor real ------------------------------------------------------------------------------------------------------------
 const {FlashcardCreateModal}=load('src/presentation/components/flashcards/FlashcardCreateModal.tsx');let saved=[];
 const open=async()=>{let r;await act(async()=>{r=create(React.createElement(FlashcardCreateModal,{visible:true,decks:[deck],palette,onClose:no,onSave:async c=>{saved.push(c);}}));});return r;};
 const input=(r,label)=>r.root.findAllByType('TextInput').find(n=>n.props.accessibilityLabel===label);
 let r=await open();assert.equal(byLabel(r,'Pergunta e resposta').props.accessibilityState.checked,true,'Novo flashcard começa em Pergunta');
 await press(byText(r,'Salvar'),'Salvar');assert.equal(saved.length,0);assert.ok(text(r.root).includes('Escreva a pergunta.'));
 await act(async()=>{input(r,'Pergunta').props.onChangeText('Como Bentinho descreve os olhos de Capitu?');input(r,'Resposta').props.onChangeText('Olhos de ressaca.');});
 await press(byText(r,'Prévia (Frente)'),'Prévia');assert.ok(!text(r.root).includes('Olhos de ressaca'),'A frente não mostra a resposta');await press(byText(r,'Edição'),'Edição');
 await press(byText(r,'Salvar'),'Salvar');assert.equal(saved[0].kind,'question');assert.equal(saved[0].title,undefined);assert.equal(saved[0].isTrue,undefined);assert.equal(saved[0].explanation,'Olhos de ressaca.');await act(async()=>r.unmount());
 r=await open();await press(byLabel(r,'Lacuna'),'Lacuna');
 await act(async()=>input(r,'Texto da lacuna').props.onChangeText('  '+sentence));
 await press(byText(r,'Salvar'),'Salvar');assert.equal(saved.length,1);assert.ok(text(r.root).includes('Toque em pelo menos uma palavra'));
 for(const t of ['olhos','de','ressaca'])await press(byLabel(r,'Esconder '+t),t);
 assert.ok(text(r.root).includes('Frente:   Capitu tinha [ … ], oblíquos'));
 await press(byLabel(r,'Mostrar de'),'mostrar de');await press(byLabel(r,'Esconder de'),'esconder de');
 await press(byText(r,'Salvar'),'Salvar');const savedCloze=saved[1];assert.equal(savedCloze.kind,'cloze');assert.equal(savedCloze.statement,sentence,'Espaços das pontas cortados');
 assert.deepEqual(savedCloze.clozes.map(g=>savedCloze.statement.slice(g.start,g.end)),['olhos de ressaca'],'Lacuna deslocada junto com o corte');assert.equal(savedCloze.options,undefined);await act(async()=>r.unmount());
 r=await open();await press(byLabel(r,'Alternativas'),'Alternativas');await act(async()=>input(r,'Pergunta').props.onChangeText('Quem narra Dom Casmurro?'));
 await press(byText(r,'Adicionar alternativa'),'Adicionar');await act(async()=>{input(r,'Alternativa A').props.onChangeText('Capitu');input(r,'Alternativa B').props.onChangeText('Bentinho');input(r,'Alternativa C').props.onChangeText('Escobar');});
 await press(byText(r,'Salvar'),'Salvar');assert.equal(saved.length,2);assert.ok(text(r.root).includes('Marque a alternativa correta.'));
 await press(byLabel(r,'Marcar a alternativa B como correta'),'correta');await press(byLabel(r,'Remover a alternativa A'),'remover A');
 await press(byText(r,'Salvar'),'Salvar');assert.deepEqual(saved[2].options,['Bentinho','Escobar']);assert.equal(saved[2].correctOption,0,'Remover uma alternativa acima mantém a correta');await act(async()=>r.unmount());

 // ---- Sessão real: pergunta e alternativas ------------------------------------------------------------------------------------
 storage.clear();studyRepository=new LocalFlashcardRepository();await studyRepository.createDeck(deck);
 await studyRepository.createCards([{...saved[0],id:'one'},{...saved[2],id:'two',dueAt:1}]);
 assert.equal((await studyRepository.load()).cards[0].title,undefined,'Tipo novo sem título não ganha "Flashcard" de enfeite');
 const {FlashcardStudyScreen}=load('src/presentation/screens/FlashcardStudyScreen.tsx');await act(async()=>r=create(React.createElement(FlashcardStudyScreen)));
 await press(byText(r,'Iniciar estudo'),'Iniciar');assert.ok(text(r.root).includes('Como Bentinho descreve'));assert.ok(!text(r.root).includes('Olhos de ressaca'),'Pergunta: resposta escondida');
 assert.equal(byLabel(r,'Lembrei com esforço'),undefined,'Autoavaliação só depois de ver a resposta');
 await press(byLabel(r,'Mostrar resposta'),'Mostrar resposta');assert.ok(text(r.root).includes('Olhos de ressaca'));assert.equal((await studyRepository.studySession('deck')).answers.length,0,'Mostrar a resposta não grava nada');
 await press(byLabel(r,'Lembrei com esforço'),'Lembrei com esforço');assert.ok(text(r.root).includes('Você marcou: Lembrei com esforço'));assert.equal((await studyRepository.studySession('deck')).answers[0].rating,3);
 await press(byText(r,'Próximo flashcard'),'Próximo');assert.ok(text(r.root).includes('Quem narra'));assert.equal(byText(r,'Tenho certeza'),undefined,'Confirmação só depois de escolher');
 const optionB=pressables(r).find(n=>n.props.accessibilityLabel?.endsWith(': Bentinho'));await press(optionB,'Bentinho');await press(byLabel(r,'Tenho certeza'),'certeza');
 assert.ok(text(r.root).includes('Você acertou!'));assert.ok(text(r.root).includes('+10'));await press(byText(r,'Concluir e ver resultado'),'Concluir');
 assert.ok(text(r.root).includes('10 pontos'));assert.ok(text(r.root).includes('Lembrei com esforço'));assert.ok(text(r.root).includes('Com certeza · Acerto · +10 pontos'));await act(async()=>r.unmount());

 // Sessão só de pergunta/lacuna não mostra placar.
 storage.clear();studyRepository=new LocalFlashcardRepository();await studyRepository.createDeck(deck);await studyRepository.createCards([{...savedCloze,id:'only'}]);
 await act(async()=>r=create(React.createElement(FlashcardStudyScreen)));await press(byText(r,'Iniciar estudo'),'Iniciar');
 assert.ok(!text(r.root).includes('pontos'),'Sem pontos numa sessão só de lacuna');assert.ok(text(r.root).includes('[ … ]'));assert.ok(!text(r.root).includes('olhos de ressaca'),'Frente da lacuna esconde o trecho');
 await press(byLabel(r,'Mostrar resposta'),'Mostrar');assert.ok(text(r.root).includes('olhos de ressaca'));await act(async()=>r.unmount());
 // ---- Estudo 2.0, fase 2: do trecho ao flashcard e "Ver no livro" -----------------------------------------------------------
 const {passageFlashcardDraft,flashcardSourceAnchor,bookDeckFor,newBookDeck}=load('src/domain/study/passageFlashcard.ts');const jump=load('src/presentation/services/readerJump.ts');
 const quote='olhos de ressaca';const passageAnchor={version:1,kind:'epub-text',chapterId:'c32',start:40,end:40+quote.length,quote,prefix:'Capitu tinha ',suffix:'.',path:[3,1]};
 const fromPassage=passageFlashcardDraft({id:'p1',deckId:'deck',bookId:'dom',chapterTitle:' XXXII ',anchor:passageAnchor,text:`  ${quote} `,now:5});
 assert.equal(fromPassage.kind,'cloze');assert.equal(fromPassage.statement,quote,'Trecho sem espaços das pontas');assert.equal(fromPassage.source.chapterTitle,'XXXII');assert.equal(fromPassage.source.chapterId,'c32');
 assert.match(types.validateFlashcardContent(fromPassage),/lacuna|palavra/i,'Rascunho não vira flashcard sem você escolher a lacuna');
 const longText='palavra '.repeat(400);const longDraft=passageFlashcardDraft({id:'p2',deckId:'deck',bookId:'dom',chapterTitle:null,anchor:passageAnchor,text:longText,now:5});
 assert.equal(longDraft.kind,'question','Trecho maior que o limite da lacuna vira pergunta');assert.equal(longDraft.statement,'','Sem pergunta inventada');assert.equal(longDraft.explanation,longText.trim(),'O trecho é a resposta');
 assert.deepEqual(flashcardSourceAnchor(fromPassage),{bookId:'dom',anchor:passageAnchor});
 assert.equal(flashcardSourceAnchor({source:{...fromPassage.source,anchor:undefined}}),null,'Flashcard antigo de grifo (só texto) não ganha o botão');
 assert.equal(flashcardSourceAnchor({source:{...fromPassage.source,anchor:{...passageAnchor,end:1}}}),null,'Âncora corrompida não leva a lugar nenhum');
 assert.equal(flashcardSourceAnchor({source:{...fromPassage.source,bookId:null}}),null);
 const bookDeck=newBookDeck({id:'dom',title:'  '},'bd',1);assert.equal(bookDeck.title,'Grifos: Livro');assert.equal(bookDeckFor([deck,bookDeck],{id:'dom',title:'x'}),bookDeck);assert.equal(bookDeckFor([deck],{id:'dom',title:'x'}),null);
 jump.requestReaderJump('dom',passageAnchor);assert.equal(jump.takeReaderJump('outro'),null,'Pedido é só do livro certo');assert.deepEqual(jump.takeReaderJump('dom'),passageAnchor);assert.equal(jump.takeReaderJump('dom'),null,'O salto acontece uma vez');jump.requestReaderJump('dom',passageAnchor,1000);assert.equal(jump.takeReaderJump('dom',1000+jump.READER_JUMP_TTL_MS+1),null,'Pedido que o leitor não recebeu logo expira');assert.equal(jump.takeReaderJump('dom'),null);
 storage.clear();studyRepository=new LocalFlashcardRepository();await studyRepository.createDeck(deck);await studyRepository.createCards([{...fromPassage,deckId:'deck',clozes:[{start:9,end:16}]}]);
 await act(async()=>r=create(React.createElement(FlashcardStudyScreen)));await press(byText(r,'Iniciar estudo'),'Iniciar');
 assert.equal(byLabel(r,'Ver no livro'),undefined,'Frente não entrega o trecho');await press(byLabel(r,'Mostrar resposta'),'Mostrar');
 await press(byLabel(r,'Ver no livro'),'Ver no livro');assert.deepEqual(pushed.at(-1),{pathname:'/reader/[bookId]',params:{bookId:'dom'}},'Abre o leitor do livro sem o trecho no endereço');
 assert.deepEqual(jump.takeReaderJump('dom'),passageAnchor,'O leitor recebe a âncora pela memória');assert.equal((await studyRepository.studySession('deck')).answers.length,0,'Ir ao livro não responde o flashcard');
 await act(async()=>r.unmount());
 storage.clear();studyRepository=new LocalFlashcardRepository();await studyRepository.createDeck(deck);await studyRepository.createCards([{...savedCloze,id:'manual'}]);
 await act(async()=>r=create(React.createElement(FlashcardStudyScreen)));await press(byText(r,'Iniciar estudo'),'Iniciar');await press(byLabel(r,'Mostrar resposta'),'Mostrar');
 assert.equal(byLabel(r,'Ver no livro'),undefined,'Flashcard sem trecho de origem não tem o botão');await act(async()=>r.unmount());
 console.log('PASS flashcard kinds: validation per kind, cloze by word taps (merge, split, trim, limits), multiple-choice scoring and seeded order, durable/idempotent mixed session (failed write, legacy V/F choice, review ratings, isolated accounts), real editor for question/cloze/alternatives and real study screen (reveal not saved, self-grade, confirmation, no score for self-graded only), passage draft (cloze/long question, no invented text), source anchor (legacy/corrupt → no button), one-shot reader jump and "Ver no livro" on the back only. Battle stays V/F. Not Android/browser runtime proof.');
})().catch(e=>{console.error(e);process.exitCode=1;});
