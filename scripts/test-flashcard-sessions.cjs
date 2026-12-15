const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,deps={}){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>deps[name]??require(name),exports);return exports;}
const types=load('src/domain/types/flashcards.ts'),srs=load('src/domain/study/flashcardSrs.ts'),scoring=load('src/domain/study/flashcardScoring.ts',{'../types/flashcards':types});
const memory=new Map();let fail=false;const storage={getItem:async key=>memory.get(key)??null,setItem:async(key,value)=>{if(fail)throw Error('quota');memory.set(key,value);}};
const {LocalFlashcardRepository}=load('src/data/local/FlashcardRepository.ts',{'./flashcardStorage':{flashcardStorage:storage},'@/src/domain/types/flashcards':types,'@/src/domain/study/flashcardSrs':srs,'@/src/domain/study/flashcardScoring':scoring,'@/src/domain/study/flashcardAnswers':load('src/domain/study/flashcardAnswers.ts',{'@/src/domain/types/flashcards':types,'./flashcardScoring':scoring}),'@/src/domain/study/todayQueue':load('src/domain/study/todayQueue.ts',{'@/src/domain/types/flashcards':types}),...Object.fromEntries(['fsrs','scheduler','mockExam'].map(name=>['@/src/domain/study/'+name,require('./community-test-loader.cjs')({})('src/domain/study/'+name+'.ts')])),'@/src/domain/study/vocabulary':load('src/domain/study/vocabulary.ts',{'@/src/domain/study/flashcardCloze':load('src/domain/study/flashcardCloze.ts',{'@/src/domain/types/flashcards':types}),'@/src/domain/types/flashcards':types}), '@/src/domain/study/bookNotebook':load('src/domain/study/bookNotebook.ts',{'@/src/domain/study/todayQueue':load('src/domain/study/todayQueue.ts',{'@/src/domain/types/flashcards':types})}), '@/src/domain/study/bookEntities':load('src/domain/study/bookEntities.ts',{'@/src/domain/types/flashcards':types})});
(async()=>{
 const repo=new LocalFlashcardRepository(storage,'test-account-A'),other=new LocalFlashcardRepository(storage,'test-account-B');
 const deck={id:'deck',title:'Teste',description:'',category:'',bookIds:[],isGenerated:false,createdAt:0,updatedAt:0};await repo.createDeck(deck);
 const base={id:'card',deckId:'deck',title:'Título',statement:'Afirmação',isTrue:false,explanation:'Explicação',front:'Afirmação',back:'Explicação',status:'approved',difficulty:'MEDIUM',tags:[],interval:1,repetition:0,easeFactor:2.5,dueAt:0,source:types.newFlashcardSource(),createdAt:0,updatedAt:0};
 await repo.createCards([{...base,id:'incomplete',isTrue:undefined},{...base,id:'draft',status:'draft'}]);await assert.rejects(()=>repo.studySession('deck'),/completos/);
 await repo.createCards([base,{...base,id:'second',isTrue:true},base]);assert.equal((await repo.load()).cards.filter(c=>c.id==='card').length,1);
 const session=await repo.studySession('deck');assert.equal(session.cards.length,2);assert.equal(session.score,0);
 // B37 (auditoria 08/12/2026): editar antes de responder vale na sessão em andamento; antes, ela corrigia pelo gabarito antigo.
 await repo.updateCard({...base,isTrue:true,explanation:'Editada'});assert.equal((await repo.studySession('deck')).cards[0].isTrue,true);
 await Promise.all(Array.from({length:8},()=>repo.answerStudy(session.id,'card','XX')));
 let resumed=await new LocalFlashcardRepository(storage,'test-account-A').studySession('deck');assert.equal(resumed.score,-10);assert.equal(resumed.answers.length,1);assert.equal((await repo.load()).reviews.length,1);assert.equal(resumed.index,0);
 await repo.answerStudy(session.id,'card','DOUBLE_CHECK');assert.equal((await repo.studySession('deck')).answers[0].choice,'XX');
 await Promise.all([repo.advanceStudy(session.id,'card'),repo.advanceStudy(session.id,'card')]);resumed=await repo.studySession('deck');assert.equal(resumed.index,1);
 await assert.rejects(()=>repo.advanceStudy(session.id,'second'),/Responda/);
 fail=true;await assert.rejects(()=>repo.answerStudy(session.id,'second','CHECK'),/quota/);fail=false;assert.equal((await repo.studySession('deck')).answers.length,1);
 await repo.answerStudy(session.id,'second','CHECK');resumed=await repo.advanceStudy(session.id,'second');assert.equal(resumed.completed,true);assert.equal(resumed.score,-5);assert.equal(resumed.answers.length,2);
 assert.equal((await repo.studySession('deck')).completed,true);assert.equal((await other.load()).sessions,undefined);assert.equal((await other.load()).cards.length,0);
 const restart=await repo.studySession('deck',true);assert.notEqual(restart.id,session.id);assert.equal(restart.score,0);assert.equal(restart.answers.length,0);assert.equal(restart.cards[0].isTrue,true);
 // Deck inteiro é treino (auditoria 08/12/2026, M28): só o que vence hoje segue o SM-2; acertar antes da hora não mexe na agenda
 // (nem repetir no mesmo dia), errar traz de volta para amanhã.
 const later=Date.now()+20*86400000,answerAll=async(session,choice)=>{for(const card of session.cards){await repo.answerStudy(session.id,card.id,choice(card.id));await repo.advanceStudy(session.id,card.id);}};
 await repo.createDeck({...deck,id:'deck2'});
 await repo.createCards([{...base,id:'early',deckId:'deck2',isTrue:true,interval:20,repetition:3,dueAt:later},{...base,id:'due',deckId:'deck2',isTrue:true,interval:1,repetition:1,dueAt:0}]);
 const reviewsBefore=(await repo.load()).reviews.length,cardOf=async id=>(await repo.load()).cards.find(c=>c.id===id);
 await answerAll(await repo.studySession('deck2'),()=>'CHECK');
 assert.deepEqual(await cardOf('early').then(c=>[c.interval,c.repetition,c.dueAt]),[20,3,later],'acerto antes da hora: agenda igual');
 assert.deepEqual(await cardOf('due').then(c=>[c.interval,c.repetition]),[6,2],'o que venceu segue o SM-2');
 assert.equal((await repo.load()).reviews.length,reviewsBefore+1,'só a revisão do que venceu conta');
 await answerAll(await repo.studySession('deck2',true),id=>id==='early'?'XX':'DOUBLE_CHECK');
 assert.deepEqual(await cardOf('due').then(c=>[c.interval,c.repetition]),[6,2],'repetir no mesmo dia não infla o intervalo');
 const wrong=await cardOf('early');assert.deepEqual([wrong.interval,wrong.repetition],[1,0],'errar antes da hora traz de volta');assert.ok(wrong.dueAt<later);
 console.log('PASS study: atomic/idempotent answers and advance, negative scores, frozen snapshots, remount persistence, storage failure, legacy eligibility, isolated accounts and restart; whole-deck study is practice for cards not yet due (M28).');
})().catch(e=>{console.error(e);process.exitCode=1;});
