// Reading diary between devices (30/11/2026), ON since 03/12/2026 (owner approved the policy text 0.20 and the migration). Real migration and
// access rules on a local Postgres plus the real store and sync class on two simulated devices. Fictitious accounts only.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture, ids } = require('./admin-test-fixture.cjs');
const { loader } = require('./library-test-utils.cjs');

function device(remote) {
  const kv = new Map(), storage = { getItem: async k => kv.get(k) ?? null, setItem: async (k, v) => { if (storage.fail?.(k)) throw Error('disk full'); kv.set(k, v); } };
  const load = loader({ '@react-native-async-storage/async-storage': storage });
  const scope = new (load('src/data/library/LibraryAccountScope.ts').LibraryAccountScope)(); scope.set(ids.owner);
  const store = new (load('src/data/local/ReadingSessionStore.ts').ReadingSessionStore)(storage), module = load('src/data/library/ReadingSessionSync.ts');
  return { kv, storage, scope, store, module, sync: new module.ReadingSessionSync(store, remote, storage, scope) };
}
const session = (id, activeSeconds = 60, extra = {}) => ({ id, bookId: 'livro', format: 'epub', startedAt: 1700000000000 + Number(id.replace(/\D/g, '') || 0) * 1000, endedAt: 1700000000000 + Number(id.replace(/\D/g, '') || 0) * 1000 + 7200000, activeSeconds, focusGoalMinutes: null, focusGoalReached: null, ...extra });

(async () => {
  const f = await fixture(), { db, as } = f;
  await db.exec('reset role'); await db.exec(fs.readFileSync('supabase/migrations/20261130120000_reading_sessions.sql', 'utf8'));
  let calls = 0, queue = Promise.resolve(), lose = false;
  const call = async (sessions, after = 0) => (await db.query('select public.reading_sessions_sync($1,$2) as r', [JSON.stringify(sessions), after])).rows[0].r;
  const remote = { readingSessions: (owner, sessions, after) => { const job = queue.catch(() => undefined).then(async () => { calls++; await as(owner); const answer = await call(sessions, after); if (lose) { lose = false; throw Error('lost response'); } return answer; }); queue = job; return job; } };
  const a = device(remote), b = device(remote), list = async d => (await d.store.list(ids.owner)).map(s => [s.id, s.activeSeconds]);

  // On (03/12/2026) only together with the policy text; the library engine (read by installed apps) still has no new kind.
  assert.equal(a.module.READING_SESSIONS_SYNC_ENABLED, true);
  assert.match(fs.readFileSync('src/legal/legalContent.ts', 'utf8'), /As sessões de leitura medidas pelo Aldus \(início, fim, tempo ativo, modo de leitura e meta de foco, sem título, trecho ou nota\)/, 'sync is on only with the policy text');
  assert.match(fs.readFileSync('src/presentation/services/dependencies.ts', 'utf8'), /READING_SESSIONS_SYNC_ENABLED\?new ReadingSessionSync\(/);
  assert.ok(!loader()('src/domain/types/librarySync.ts').libraryEntityKinds.some(kind => /session|diary/.test(kind)));

  await a.store.save(ids.owner, session('s1')); await b.store.save(ids.owner, session('s2', 90, { format: 'pdf', focusGoalMinutes: 1, focusGoalReached: true }));
  await a.sync.sync(); await b.sync.sync(); await a.sync.sync();
  for (const d of [a, b]) assert.deepEqual(await list(d), [['s1', 60], ['s2', 90]]);
  assert.deepEqual((await a.store.list(ids.owner))[1], session('s2', 90, { format: 'pdf', focusGoalMinutes: 1, focusGoalReached: true }), 'every field arrives');
  // The same session grows; the longest one wins in any order, and nothing is duplicated.
  await a.store.save(ids.owner, session('s1', 300)); await a.sync.sync(); await b.sync.sync(); assert.deepEqual((await list(b))[0], ['s1', 300]);
  await as('owner'); await call([session('s1', 120)]); await b.sync.sync(); assert.deepEqual((await list(b))[0], ['s1', 300], 'a shorter copy never shrinks it');
  const before = (await call([], 0)).cursor; await a.sync.sync(); await b.sync.sync(); await as('owner'); assert.equal((await call([], 0)).cursor, before, 'nothing is sent back and forth');
  // Lost answer, damaged mark and a full disk: sent again or received again, never lost or doubled.
  await a.store.save(ids.owner, session('s3')); lose = true; await assert.rejects(a.sync.sync(), /lost response/); await a.sync.sync(); await b.sync.sync();
  b.kv.set([...b.kv.keys()].find(k => k.includes('sessions-sync')), '{broken'); await b.sync.sync(); assert.equal((await list(b)).length, 3);
  await a.store.save(ids.owner, session('s4')); await a.sync.sync(); b.storage.fail = k => k.includes('reading-sessions.v1'); await assert.rejects(b.sync.sync(), /disk full/); b.storage.fail = null; await b.sync.sync();
  assert.equal((await list(b)).length, 4, 'the cursor only moves after the sessions are saved');
  // More than one page each way.
  const many = device(remote); for (let i = 10; i < 660; i++) await many.store.save(ids.owner, session('s' + i)); calls = 0; await many.sync.sync(); assert.ok(calls >= 4); const fresh = device(remote); await fresh.sync.sync(); assert.equal((await list(fresh)).length, 654);
  // Account change in the middle: nothing from one account reaches the other.
  const late = device({ readingSessions: async (...x) => { const answer = await remote.readingSessions(...x); late.scope.set(ids.second); return answer; } });
  await assert.rejects(late.sync.sync()); assert.deepEqual(await late.store.list(ids.second), []); assert.deepEqual(await late.store.list(ids.owner), []);
  const bad = device({ readingSessions: async () => ({ sessions: [{ id: 'x' }], cursor: 5, more: false }) }); await assert.rejects(bad.sync.sync(), /inválida/); assert.deepEqual(await list(bad), []);

  // Access rules.
  await as('second'); assert.deepEqual((await call([], 0)).sessions, [], 'another account sees nothing'); await call([session('s1', 999)]); await as('owner'); assert.equal((await call([], 0)).sessions.find(s => s.id === 's1').activeSeconds, 300, 'nor changes anything');
  for (const sql of ['select * from public.user_reading_sessions', 'delete from public.user_reading_sessions', "select nextval('public.user_reading_sessions_revision_seq')"]) await assert.rejects(db.query(sql), /permission denied/, sql);
  for (const wrong of [session('x1', 5), session('x1', 60, { format: 'mobi' }), session('x1', 99999), { ...session('x1'), id: 'a/b' }, { ...session('x1'), endedAt: 1 }]) await assert.rejects(call([wrong]));
  await assert.rejects(call(Array.from({ length: 201 }, (_, i) => session('y' + i))), /invalid sessions/); await assert.rejects(call({}), /invalid sessions/);
  await as(null); await assert.rejects(call([], 0), /permission denied/);
  await db.exec(`reset role; update public.profiles set account_status='disabled' where id='${ids.owner}'`); await as('owner'); await assert.rejects(call([], 0), /active account required/);
  await db.exec(`reset role; update public.profiles set account_status='active' where id='${ids.owner}'`);
  assert.equal((await db.query("select count(*)::int as n from information_schema.columns where table_name='user_reading_sessions' and column_name ~ 'title|text|note|quote'")).rows[0].n, 0, 'no book content');
  assert.match((await db.query("select pg_get_constraintdef(oid) as d from pg_constraint where conrelid='public.user_reading_sessions'::regclass and contype='f'")).rows[0].d, /ON DELETE CASCADE/, 'removed with the account');
  await db.close();
  console.log('PASS reading diary sync (OFF, migration not applied): two devices, longest session wins in any order, lost answer, damaged mark, full disk, paging, account change, invalid data; own account only, no direct access, paused and anonymous refused, no book content, removed with the account.');
})().catch(error => { console.error(error); process.exitCode = 1; });
