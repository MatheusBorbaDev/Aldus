const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const {loader,sqliteAdapter}=require('./library-test-utils.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
function device(remote,owner='A') {
 const db=new DatabaseSync(':memory:');db.exec('create table library_sync_state(user_id text primary key,state_json text not null)');
 const load=loader({'react-native':{Platform:{OS:'android'}},'@/src/data/database/connection/database':{getDatabase:async()=>sqliteAdapter(db)}});
 const scope=new(load('src/data/library/LibraryAccountScope.ts').LibraryAccountScope)();scope.set(owner);
 const persistence=new(load('src/data/library/LibrarySyncPersistence.ts').DurableLibrarySyncPersistence)();
 const local=new Map();let failLocal=false,applied=0;
 const apply=async(user,e)=>{if(failLocal)throw Error('disk full');assert.equal(user,scope.userId);applied++;local.set(e.key,clone(e));};
 const service=new(load('src/data/library/LibrarySyncService.ts').LibrarySyncService)(persistence,remote,apply,scope);
 return {db,scope,persistence,local,service,apply,applied:()=>applied,setFail:v=>failLocal=v,load};
}
function server() {
 let revision=0;const records=new Map(),receipts=new Map(),pulls=[];let offline=false,loseResponse=false,delay;
 const key=(owner,e)=>`${owner}/${e.kind}:${e.id}`;
 const adapter={
  pull:async(owner,signal,after=0)=>{if(offline)throw Error('offline');if(delay)await delay; if(signal.aborted)throw Error('aborted');pulls.push(after);return clone([...records.values()].filter(r=>r.user_id===owner&&r.revision>after).sort((x,y)=>x.revision-y.revision));},
  apply:async(owner,e,signal)=>{if(offline)throw Error('offline');if(signal.aborted)throw Error('aborted');const receipt=receipts.get(owner+'/'+e.operationId);if(receipt)return clone(receipt);
   const previous=records.get(key(owner,e));if(previous&&(previous.revision!==e.baseRevision||previous.deleted_at))return {accepted:false,row:clone(previous)};
   const row={user_id:owner,kind:e.kind,id:e.id,book_id:e.bookId,payload:clone(e.payload),revision:++revision,updated_at:new Date(1700000000000+revision).toISOString(),deleted_at:e.deleted?new Date(1700000000000+revision).toISOString():null};records.set(key(owner,e),row);
   const result={accepted:true,row};receipts.set(owner+'/'+e.operationId,clone(result));if(loseResponse){loseResponse=false;throw Error('lost response');}return clone(result);
  }
 };return {adapter,records,pulls,offline:v=>offline=v,lose:()=>loseResponse=true,delay:v=>delay=v};
}
(async()=>{
 const remote=server(),a=device(remote.adapter),b=device(remote.adapter);
 const change=(d,kind,id,payload,deleted=false)=>d.service.change(kind,id,'book',payload,deleted,async()=>d.local.set(`${kind}:${id}`,{payload,deleted}));
 remote.offline(true);await change(a,'book','book',{title:'X',format:'epub'});await assert.rejects(a.service.sync(),/offline/);assert.equal(a.service.status.pending,1);
 remote.offline(false);remote.lose();await assert.rejects(a.service.sync(),/lost response/);assert.equal(a.service.status.pending,1);
 await a.service.sync();await b.service.sync();assert.equal(remote.records.size,1);assert.equal(b.local.get('book:book').payload.title,'X');
 await change(a,'progress','book',{percentage:.9});await a.service.sync();await b.service.sync();
 await b.service.markPositionSeen('book');await change(b,'progress','book',{percentage:.1});await b.service.sync();await a.service.sync();
 // Owner's rule (30/11/2026): rereading on B no longer moves A back by itself; A moves only when the person answers.
 assert.equal(a.local.get('progress:book').payload.percentage,.9);assert.equal(a.service.status.conflicts,1);
 await a.service.resolveConflict('progress:book','remote');await a.service.markPositionSeen('book');assert.equal(a.local.get('progress:book').payload.percentage,.1);assert.equal(a.service.status.conflicts,0);
 // Concurrent positions: the account keeps the first one, this device stays where it was, and the person chooses.
 await change(a,'progress','book',{percentage:.2});await change(b,'progress','book',{percentage:.3});await a.service.sync();await b.service.sync();
 assert.equal(b.service.status.conflicts,1);assert.equal(b.local.get('progress:book').payload.percentage,.3);assert.equal([...remote.records.values()].find(r=>r.kind==='progress').payload.percentage,.2);
 await b.service.resolveConflict('progress:book','local');await b.service.sync();await a.service.sync();assert.equal(a.local.get('progress:book').payload.percentage,.3);
 // Audit 08/12 (G3): a sync with nothing new asks only for what came after the last finished pull and applies nothing again.
 await a.service.sync();await b.service.sync();const appliedBefore=b.applied(),pullsBefore=remote.pulls.length;await b.service.sync();
 assert.equal(b.applied(),appliedBefore,'rows already confirmed are not applied again');assert.ok(remote.pulls.slice(pullsBefore).every(after=>after>0),'only rows after the last pull are requested');
 // A row reaches this copy before the journal confirms it: if writing it here fails, the next sync applies it.
 await change(a,'bookmark','mark-g3',{note:'from A'});await a.service.sync();b.setFail(true);await assert.rejects(b.service.sync(),/disk full/);b.setFail(false);
 assert.equal((await b.persistence.read('A')).entries['bookmark:mark-g3'],undefined,'a row this copy did not receive is not confirmed');
 await b.service.sync();assert.equal(b.local.get('bookmark:mark-g3')?.payload.note,'from A');
 // A journal from before this order (no pullCursor) applies every row again once: it may confirm a row its copy never received.
 b.local.delete('bookmark:mark-g3');await b.persistence.mutate('A',s=>{delete s.pullCursor;});await b.service.sync();
 assert.equal(b.local.get('bookmark:mark-g3')?.payload.note,'from A','the first pull in this order repairs a copy left behind');assert.ok((await b.persistence.read('A')).pullCursor>0);
 // A row committed out of revision order, below the cursor, is not lost: the next whole pull (at the latest, the next app session) brings it.
 const used=new Set([...remote.records.values()].map(r=>r.revision));let lateRevision=1;while(used.has(lateRevision))lateRevision++;
 remote.records.set('A/bookmark:late',{user_id:'A',kind:'bookmark',id:'late',book_id:'book',payload:{note:'late commit'},revision:lateRevision,updated_at:new Date(1700000000000+lateRevision).toISOString(),deleted_at:null});
 await b.service.sync();assert.equal(b.local.has('bookmark:late'),false,'an incremental pull does not reach below the cursor');
 const restarted=new(b.load('src/data/library/LibrarySyncService.ts').LibrarySyncService)(b.persistence,remote.adapter,b.apply,b.scope),appliedBeforeRestart=b.applied();await restarted.sync();
 assert.equal(b.local.get('bookmark:late')?.payload.note,'late commit','the whole pull of a new session brings it');assert.equal(b.applied(),appliedBeforeRestart+1,'a whole pull applies only the new row, not the rows already confirmed');
 // Pending annotation on B must not block learning A's book tombstone.
 await change(b,'bookmark','mark',{note:'offline note'});await change(a,'book','book',{title:'X',format:'epub'},true);await a.service.sync();await b.service.sync();
 assert.equal(b.local.get('book:book').deleted,true);assert.equal(b.service.status.pending,0);await assert.rejects(change(b,'book','book',{title:'revive',format:'epub'}),/removido/);
 // Incomplete local write stays durable and replays after restart instead of reaching remote prematurely.
 const recovery=device(remote.adapter);await assert.rejects(recovery.service.change('book','new','new',{title:'New',format:'pdf'},false,async()=>{throw Error('disk full')}),/disk full/);
 const state=await recovery.persistence.read('A');assert.equal(state.entries['book:new'].ready,false);await recovery.service.sync();assert.equal(recovery.local.get('book:new').payload.title,'New');
 let release;remote.delay(new Promise(r=>release=r));const late=a.service.sync();a.scope.set('B');release();await assert.rejects(late,/conta mudou|cancel|aborted/i);assert.equal(a.service.status.lastSync,null);remote.delay(null);
 const foreign=device(remote.adapter,'B');await foreign.service.sync();assert.equal(foreign.local.size,0);
 for(const d of [a,b,recovery,foreign])d.db.close();
 console.log('PASS sync controlled devices + separate real SQLite DBs: durable offline outbox, retry/lost response idempotence, server revisions, reread, concurrent conflict preservation/resolution, incremental pull without reapplying confirmed rows (local copy before journal, one-time repair, whole pull per session), tombstone beats offline child, crash-write replay, stale-account response discard, account isolation.');
})().catch(e=>{console.error(e);process.exitCode=1});
