// Study between devices (Estudo 2.0, phase 6, 18/12/2026; owner decisions: figures carry the image, edits on two devices keep both).
// Real migration and access rules on a local Postgres plus the real repository and sync class on simulated devices. Fictitious data only.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture, ids } = require('./admin-test-fixture.cjs');
const { loader } = require('./library-test-utils.cjs');

const KEY = '@kindle/flashcards.v1';
function device(remote, user = ids.owner) {
  const kv = new Map(), storage = { getItem: async k => kv.get(k) ?? null, setItem: async (k, v) => { if (storage.fail?.(k)) throw Error('disk full'); kv.set(k, v); } };
  const load = loader({ '@react-native-async-storage/async-storage': storage });
  const scope = new (load('src/data/library/LibraryAccountScope.ts').LibraryAccountScope)(); scope.set(user);
  const repoModule = load('src/data/local/FlashcardRepository.ts'), repos = new Map();
  const repoFor = uid => { if (!repos.has(uid)) repos.set(uid, new repoModule.LocalFlashcardRepository(storage, `${KEY}:${uid}`, true)); return repos.get(uid); };
  const module = load('src/data/library/StudySync.ts');
  return { kv, storage, scope, module, repoModule, repo: repoFor(user), repoFor, sync: new module.StudySync(remote, storage, scope, repoFor) };
}
const types = loader()('src/domain/types/flashcards.ts');
const deck = (id, title = 'Dom Casmurro') => ({ id, title, description: '', category: 'Leitura', bookIds: ['livro'], isGenerated: false, createdAt: 1, updatedAt: 1 });
const card = (id, deckId, statement, extra = {}) => ({ id, deckId, kind: 'true-false', title: 'Capítulo 1', statement, isTrue: true, explanation: 'Está no texto.',
  front: statement, back: 'Está no texto.', difficulty: 'MEDIUM', tags: [], status: 'approved', interval: 1, repetition: 0, easeFactor: 2.5,
  dueAt: 1_700_000_000_000, source: types.newFlashcardSource(), createdAt: 1, updatedAt: 1, ...extra });
const review = (id, cardId, rating, reviewedAt) => ({ id, cardId, rating, reviewedAt, durationMs: 4000 });
const content = s => ({ decks: s.decks.map(d => d.id).sort(), cards: s.cards.map(c => [c.id, c.statement, c.title]).sort((a, b) => a[0].localeCompare(b[0])),
  words: (s.vocabulary ?? []).map(w => [w.id, w.word, w.lookups]).sort(), entities: (s.entities ?? []).map(e => [e.id, e.name]).sort(),
  chapters: (s.chapterSentences ?? []).map(c => [c.chapterKey, c.text]).sort(), dailyLimit: s.dailyLimit ?? null, scheduler: s.scheduler ?? null });
const schedule = s => s.cards.map(c => [c.id, c.interval, c.repetition, c.easeFactor, c.dueAt]).sort((a, b) => a[0].localeCompare(b[0]));

(async () => {
  const f = await fixture(), { db, as } = f;
  await db.exec('reset role'); await db.exec(fs.readFileSync('supabase/migrations/20261218120000_study_sync.sql', 'utf8'));
  let calls = 0, queue = Promise.resolve(), lose = false;
  const call = async (request, owner = 'owner') => { await as(owner); return (await db.query('select public.study_sync($1,$2,$3,$4) as r', [JSON.stringify(request.items), JSON.stringify(request.reviews), request.after, request.afterReviews])).rows[0].r; };
  const remote = { studySync: (owner, request) => { const job = queue.catch(() => undefined).then(async () => { calls++; const answer = await call(request, owner); if (lose) { lose = false; throw Error('lost response'); } return answer; }); queue = job; return job; } };
  const a = device(remote), b = device(remote), both = async () => { await a.sync.sync(); await b.sync.sync(); await a.sync.sync(); };

  // On only together with the policy text; the library engine (read by installed apps) still has no new kind.
  assert.equal(a.module.STUDY_SYNC_ENABLED, true);
  assert.match(fs.readFileSync('src/legal/legalContent.ts', 'utf8'), /O que você cria no Estudo também é sincronizado com a conta/, 'sync is on only with the policy text');
  assert.match(fs.readFileSync('src/presentation/services/dependencies.ts', 'utf8'), /STUDY_SYNC_ENABLED\?new StudySync\(libraryAdapter\)/);
  assert.ok(!loader()('src/domain/types/librarySync.ts').libraryEntityKinds.some(kind => /study|card|deck/.test(kind)));

  // Everything the person creates arrives on the other device.
  await a.repo.createDeck(deck('d1')); await a.repo.createCards([card('c1', 'd1', 'Capitu tem olhos de ressaca.'), card('c2', 'd1', 'Bento é o narrador.')]);
  await a.repo.rememberWord({ bookId: 'livro', bookTitle: 'Dom Casmurro', word: 'ressaca', sentence: 'Olhos de ressaca.', chapterTitle: 'XXXII', anchor: null });
  const entity = await a.repo.createEntity({ id: 'livro', title: 'Dom Casmurro' }, { kind: 'character', name: 'Capitu', description: 'Olhos de ressaca.' });
  await a.repo.setChapterSentence('livro', 'cap/32', 'Os olhos de Capitu.'); await a.repo.setDailyLimit(30);
  const figure = 'data:image/jpeg;base64,' + 'A'.repeat(880_000);
  await a.repo.createCards([card('fig', 'd1', '', { kind: 'occlusion', title: undefined, statement: undefined, imageUrl: figure })]);
  await both();
  assert.deepEqual(content(await b.repo.load()), content(await a.repo.load()));
  assert.equal((await b.repo.load()).cards.find(c => c.id === 'fig').imageUrl, figure, 'the figure carries its image');
  assert.equal((await b.repo.load()).dailyLimit, 30); assert.equal((await b.repo.load()).entities[0].id, entity);
  const quiet = calls; await both(); assert.equal(calls - quiet, 3, 'nothing goes back and forth: one call per device to ask');
  await as('owner'); assert.deepEqual((await call({ items: [], reviews: [], after: 0, afterReviews: 0 })).refused, []);

  // Studying on both devices never conflicts: reviews add up and both reach the same next date.
  await a.repo.recordReview(card('c1', 'd1', ''), review('r1', 'c1', 4, 1_700_000_100_000));
  await b.repo.recordReview(card('c1', 'd1', ''), review('r2', 'c1', 3, 1_700_100_000_000));
  await both(); await b.sync.sync();
  const sa = await a.repo.load(), sb = await b.repo.load();
  assert.equal(sa.reviews.length, 2); assert.equal(sb.reviews.length, 2); assert.deepEqual(schedule(sa), schedule(sb));
  assert.equal(sa.cards.find(c => c.id === 'c1').repetition, 2, 'replayed in order: two good answers'); assert.equal(sa.cards.length, 3, 'no copy');

  // Edited on both devices: the account version stays and this device's one becomes a copy beside it; nothing is lost.
  const edit = async (d, id, statement) => d.repo.updateCard({ ...(await d.repo.load()).cards.find(c => c.id === id), statement, front: statement });
  await edit(a, 'c2', 'Bento Santiago narra.'); await edit(b, 'c2', 'Dom Casmurro narra.');
  const session = await b.repo.studySession('d1');
  await both();
  for (const d of [a, b]) {
    const cards = (await d.repo.load()).cards.filter(c => c.statement?.includes('narra'));
    assert.deepEqual(cards.map(c => [c.statement, c.title]).sort(), [['Bento Santiago narra.', 'Capítulo 1'], ['Dom Casmurro narra.', 'Capítulo 1 (cópia deste aparelho)']]);
  }
  assert.equal((await b.repo.load()).sessions.find(s => s.id === session.id).cards.find(c => c.id === 'c2').statement, 'Bento Santiago narra.', 'the open session follows the edit');
  // Deleted there and edited here: the edit survives as a copy; deleted there and untouched here: it goes.
  await a.repo.removeCard('c1'); await edit(b, 'c1', 'Capitu tem olhos oblíquos.'); await both();
  for (const d of [a, b]) { const s = await d.repo.load(); assert.ok(!s.cards.some(c => c.id === 'c1')); assert.ok(s.cards.some(c => c.statement === 'Capitu tem olhos oblíquos.')); }
  assert.ok(!(await b.repo.load()).sessions.some(s => s.id === session.id), 'a session showing a removed card is dropped');
  await a.repo.forgetWords([(await a.repo.load()).vocabulary[0].id]); await a.repo.setChapterSentence('livro', 'cap/32', ''); await a.repo.removeEntity(entity); await both();
  assert.deepEqual([(await b.repo.load()).vocabulary, (await b.repo.load()).chapterSentences, (await b.repo.load()).entities], [[], undefined, undefined]);
  await b.repo.setChapterSentence('livro', 'cap/32', 'De novo.'); await both(); assert.equal((await a.repo.load()).chapterSentences[0].text, 'De novo.', 'a cleared sentence can come back');
  // A stale device cannot bring a deleted card back.
  await as('owner'); const stale = await call({ items: [{ kind: 'card', id: 'c1', base: 0, deleted: false, payload: card('c1', 'd1', 'velho') }], reviews: [], after: 0, afterReviews: 0 });
  assert.equal(stale.accepted.length, 0); assert.equal(stale.rejected[0].deleted, true);
  // Deck deleted there while this device has unsent cards in it (one edited, one new): the deck comes back as a copy holding them;
  // the untouched card goes with the deck. Nothing is left without a deck.
  await a.repo.createDeck(deck('dx', 'Memórias póstumas')); await a.repo.createCards([card('x1', 'dx', 'Brás Cubas morre.'), card('x2', 'dx', 'Virgília casa.')]); await both();
  await a.repo.removeDeck('dx'); await edit(b, 'x2', 'Virgília casa com Lobo Neves.'); await b.repo.createCards([card('x3', 'dx', 'Quincas Borba aparece.')]); await both();
  for (const d of [a, b]) {
    const s = await d.repo.load(), copies = s.decks.filter(x => x.title === 'Memórias póstumas (cópia deste aparelho)');
    assert.ok(!s.decks.some(x => x.id === 'dx') && copies.length === 1, 'one deck copy replaces the deleted deck');
    assert.ok(s.cards.every(c => s.decks.some(x => x.id === c.deckId)), 'no card without a deck');
    assert.deepEqual(s.cards.filter(c => c.deckId === copies[0].id).map(c => c.statement).sort(), ['Quincas Borba aparece.', 'Virgília casa com Lobo Neves.']);
    assert.ok(!s.cards.some(c => c.statement === 'Brás Cubas morre.'));
  }
  // Settings: the scheduler switch reaches the other device and reschedules there.
  await a.repo.setScheduler('fsrs'); await both(); assert.equal((await b.repo.load()).scheduler, 'fsrs');

  // Lost answer, damaged mark and a full disk: sent again or received again, never lost, doubled or copied.
  await a.repo.createCards([card('c3', 'd1', 'Escobar é amigo de Bento.')]); lose = true; await assert.rejects(a.sync.sync(), /lost response/); await both();
  const count = async d => (await d.repo.load()).cards.length, total = await count(a);
  assert.equal(await count(b), total);
  b.kv.set([...b.kv.keys()].find(k => k.includes('study-sync')), '{broken'); await b.sync.sync(); await a.sync.sync(); assert.equal(await count(b), total); assert.equal(await count(a), total);
  await a.repo.createCards([card('c4', 'd1', 'José Dias gosta de superlativos.')]); await a.sync.sync();
  b.storage.fail = k => k.startsWith(KEY); await assert.rejects(b.sync.sync(), /disk full/); b.storage.fail = null; await b.sync.sync();
  assert.ok((await b.repo.load()).cards.some(c => c.id === 'c4'), 'the cursor only moves after the study is saved');

  // More than one page each way, and a fresh device receives everything.
  const many = device(remote); await many.sync.sync(); const cardsMany = []; for (let i = 0; i < 260; i++) cardsMany.push(card('m' + i, 'd1', 'Frase ' + i));
  await many.repo.createCards(cardsMany); for (let i = 0; i < 700; i++) await many.repo.recordReview(cardsMany[i % 260], review('mr' + i, 'm' + (i % 260), 3, 1_700_000_000_000 + i * 1000));
  calls = 0; await many.sync.sync(); assert.ok(calls >= 3);
  const fresh = device(remote); await fresh.sync.sync(); const fs1 = await fresh.repo.load(), fs2 = await many.repo.load();
  assert.deepEqual(content(fs1), content(fs2)); assert.equal(fs1.reviews.length, fs2.reviews.length); assert.deepEqual(schedule(fs1), schedule(fs2));

  // Space limit (30 MB): what does not fit stays on this device and the person is told; the rest still syncs.
  const big = device(remote, ids.second); await big.repo.createDeck(deck('bd'));
  const figures = []; for (let i = 0; i < 36; i++) figures.push(card('big' + i, 'bd', '', { kind: 'occlusion', title: undefined, statement: undefined, imageUrl: 'data:image/jpeg;base64,' + String(i).padStart(4, '0') + 'B'.repeat(895_000) }));
  await big.repo.createCards(figures); await big.repo.createCards([card('small', 'bd', 'Cabe.')]);
  await assert.rejects(big.sync.sync(), new RegExp(big.module.STUDY_FULL_MESSAGE.slice(0, 40)));
  const other = device(remote, ids.second); await other.sync.sync(); const got = await other.repo.load();
  assert.ok(got.cards.some(c => c.id === 'small')); assert.ok(got.cards.length < 37 && got.cards.length > 30);
  calls = 0; await assert.rejects(big.sync.sync()); assert.equal(calls, 1, 'what was refused is not sent again within a day');

  // Account change in the middle: nothing from one account reaches the other.
  const late = device({ studySync: async (...x) => { const answer = await remote.studySync(...x); late.scope.set(ids.user); return answer; } });
  await assert.rejects(late.sync.sync()); assert.deepEqual((await late.repoFor(ids.user).load()).cards, []); assert.deepEqual((await late.repoFor(ids.owner).load()).cards, []);
  const bad = device({ studySync: async () => ({ accepted: [], rejected: [], refused: [], items: [{ kind: 'card', id: 'x', revision: 5, deleted: false, payload: { id: 'y' } }], cursor: 5, more: false, reviews: [], reviewCursor: 0, moreReviews: false }) });
  await assert.rejects(bad.sync.sync(), /inválida/); assert.deepEqual((await bad.repo.load()).cards, []);

  // Access rules.
  const empty = { items: [], reviews: [], after: 0, afterReviews: 0 };
  assert.ok(!(await call(empty, 'user')).items.length, 'another account sees nothing');
  await call({ ...empty, items: [{ kind: 'deck', id: 'd1', base: 0, deleted: false, payload: deck('d1', 'Invasor') }] }, 'user');
  assert.equal((await call(empty)).items.find(i => i.id === 'd1').payload.title, 'Dom Casmurro', 'nor changes another account');
  await as('owner');
  for (const sql of ['select * from public.user_study_items', 'select * from public.user_study_reviews', 'delete from public.user_study_items', "select nextval('public.user_study_revision_seq')"]) await assert.rejects(db.query(sql), /permission denied/, sql);
  const bad1 = [{ kind: 'book', id: 'x', base: 0, deleted: false, payload: {} }, { kind: 'card', id: '', base: 0, deleted: false, payload: {} }, { kind: 'card', id: 'x', base: -1, deleted: false, payload: {} },
    { kind: 'chapter', id: 'x', base: 0, deleted: true, payload: null }, { kind: 'card', id: 'x', base: 0, deleted: false, payload: [] }, { kind: 'card', id: 'x', base: 0, deleted: false, payload: { big: 'x'.repeat(1_600_000) } }];
  for (const item of bad1) await assert.rejects(call({ ...empty, items: [item] }));
  for (const r of [review('z', 'c', 5, 1), review('z', 'c', 3, 0), { ...review('z', 'c', 3, 1), durationMs: -1 }]) await assert.rejects(call({ ...empty, reviews: [r] }));
  await assert.rejects(call({ ...empty, items: Array.from({ length: 101 }, (_, i) => ({ kind: 'deck', id: 'q' + i, base: 0, deleted: false, payload: deck('q' + i) })) }), /invalid study/);
  await assert.rejects(call({ ...empty, after: -1 }), /invalid study/);
  await assert.rejects(call(empty, null), /permission denied/);
  await db.exec(`reset role; update public.profiles set account_status='disabled' where id='${ids.owner}'`); await assert.rejects(call(empty), /active account required/);
  await db.exec(`reset role; update public.profiles set account_status='active' where id='${ids.owner}'`);
  for (const table of ['user_study_items', 'user_study_reviews']) assert.match((await db.query(`select pg_get_constraintdef(oid) as d from pg_constraint where conrelid='public.${table}'::regclass and contype='f'`)).rows[0].d, /ON DELETE CASCADE/, 'removed with the account');
  await db.close();
  console.log('PASS study sync: decks, cards with figure image, words, entities, chapter sentences and settings reach the other device; reviews add up with the same next date; edits on two devices keep both (copy beside), deletion vs edit keeps the edit, no resurrection; open session follows edits; lost answer, damaged mark, full disk, paging, fresh device, 30 MB limit, account change, invalid data; own account only, no direct access, disabled and anonymous refused, cascade on account removal');
})().catch(error => { console.error(error); process.exitCode = 1; });
