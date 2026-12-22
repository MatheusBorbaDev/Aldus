// Same account on two devices (30/11/2026): real repositories, real sync engine and separate SQLite databases against the real
// migrations, CAS/receipts and row level security on a local Postgres (sync-two-devices-fixture.cjs). Fictitious accounts only.
// Owner's rules: nothing is lost in a conflict, deleted-here/edited-there asks, and the furthest position never goes back by itself.
// Not proof of the managed Supabase service, a real session, a browser profile or a phone: that is the manual script in
// docs/context/biblioteca-sync.md.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const F = require('./sync-two-devices-fixture.cjs');
const { device } = require('./test-library-reading-sync.cjs');
const { loader } = require('./library-test-utils.cjs');
const OWNER = '11111111-1111-4111-8111-111111111111', B = F.BOOK;
const at = async d => (await d.progress.findByBookId(B))?.percentage ?? null;
const entry = async (d, key) => (await d.persistence.read(OWNER)).entries[key];
const server = async (r, kind = 'progress', id = B) => (await r.row(kind, id))?.payload.percentage;
const notes = async d => (await d.highlights.listByBookId(B)).map(F.noteOf).sort();
const offline = async (r, name, d) => { r.offline(name, true); await assert.rejects(d.synchronize(), /offline/); };
const P = loader()('src/domain/library/syncPosition.ts'), T = loader()('src/domain/library/syncConflictText.ts');
const choice = async d => P.positionChoice(await d.persistence.read(OWNER), B);
async function scenario(name, run) { const r = await F.server(); try { await run(r, await F.start(r)); } catch (error) { error.message = `${name}: ${error.message}`; throw error; } finally { await r.close(); } }

async function ownersScript() {
  await scenario('owner script', async (r, { a, b, both }) => {
    await a.progress.save(F.position(0.2)); await both(); assert.equal(await at(b), 0.2, 'progress reaches the other device');
    await a.highlights.save(F.highlight('h1', 'primeira nota')); await a.highlights.save(F.highlight('h2', 'vai sair')); await a.marks.save(F.bookmark('m1', 'nota do marcador')); await both();
    assert.deepEqual(await notes(b), ['primeira nota', 'vai sair']); assert.equal((await b.marks.findById('m1')).note, 'nota do marcador');
    await b.highlights.remove('h2'); await both(); assert.deepEqual(await notes(a), ['primeira nota'], 'deletion reaches the other device');
    // B goes offline, works, and comes back; A keeps working meanwhile.
    await offline(r, 'b', b); await b.progress.save(F.position(0.5)); await b.highlights.save(F.highlight('h3', 'feito sem internet')); await b.marks.remove('m1');
    await assert.rejects(b.synchronize(), /offline/); assert.equal(b.sync.status.pending, 3, 'waiting, visible to the person'); assert.equal(await at(b), 0.5);
    await a.highlights.save(F.highlight('h4', 'feito no outro')); await a.synchronize();
    r.offline('b', false); await both();
    for (const d of [a, b]) { assert.deepEqual(await notes(d), ['feito no outro', 'feito sem internet', 'primeira nota']); assert.equal(await d.marks.findById('m1'), null); assert.equal(await at(d), 0.5); assert.equal(d.sync.status.pending, 0); assert.equal(d.sync.status.conflicts, 0); }
    const revision = (await r.row('progress', B)).revision; await both(); assert.equal((await r.row('progress', B)).revision, revision, 'nothing is sent back and forth');
  });
}

async function positions() {
  await scenario('offline furthest', async (r, { a, b, both }) => {
    await a.progress.save(F.position(0.2)); await both(); await offline(r, 'a', a); await a.progress.save(F.position(0.7)); await b.progress.save(F.position(0.3)); await b.synchronize();
    r.offline('a', false); await a.synchronize();
    assert.equal(await at(a), 0.7, 'A stays at 70%'); assert.equal(await server(r), 0.3, 'and nothing is overwritten'); assert.deepEqual(await choice(a), { here: 0.7, there: 0.3 });
    // Keeps reading before answering: saved here, not sent, still asking; repeated syncs and a local reseed change nothing.
    await a.progress.save(F.position(0.72)); await both(); assert.equal(await at(a), 0.72); assert.equal(await server(r), 0.3); assert.deepEqual(await choice(a), { here: 0.72, there: 0.3 }); assert.equal(a.sync.status.conflicts, 1);
    await a.sync.resolvePosition(B, 'local'); await both(); assert.equal(await at(b), 0.72); assert.equal(await server(r), 0.72); assert.equal(await choice(a), null);
  });
  await scenario('goes back on one device', async (r, { a, b, both }) => {
    await a.progress.save(F.position(0.7)); await both(); await b.sync.markPositionSeen(B); await b.progress.save(F.position(0.1)); await b.synchronize(); await a.synchronize();
    assert.equal(await at(a), 0.7); assert.equal(await at(b), 0.1, 'rereading on B is respected'); assert.deepEqual(await choice(a), { here: 0.7, there: 0.1 });
    await b.progress.save(F.position(0.15)); await b.synchronize(); await a.synchronize(); assert.deepEqual(await choice(a), { here: 0.7, there: 0.15 }, 'shows where the other device is now');
    await a.sync.resolvePosition(B, 'remote'); assert.equal(await at(a), 0.15); assert.equal((await a.progress.findByBookId(B)).cfiPosition, F.position(0.15).cfiPosition, 'with the exact text anchor');
    // The old screen turns one more page before it reloads: the answer stands.
    await a.progress.save(F.position(0.05)); await both(); assert.equal(await server(r), 0.15);
    await a.sync.resolvePosition(B, 'remote'); await a.sync.markPositionSeen(B); await a.progress.save(F.position(0.05)); await a.synchronize(); assert.equal(await server(r), 0.05, 'after reopening, going back is the reader\'s own choice');
  });
  await scenario('open book left behind', async (r, { a, b, both }) => {
    await a.progress.save(F.position(0.3)); await both(); await a.sync.markPositionSeen(B); await b.progress.save(F.position(0.7)); await b.synchronize(); await a.synchronize();
    assert.equal(await at(a), 0.7, 'a more advanced position arrives by itself'); assert.deepEqual(await choice(a), { here: null, there: 0.7 }, 'and the open book can offer it');
    await a.progress.save(F.position(0.31)); await both(); assert.equal(await server(r), 0.7, 'turning a page does not undo it'); assert.equal(await at(b), 0.7); assert.equal(await at(a), 0.31); assert.deepEqual(await choice(a), { here: 0.31, there: 0.7 });
    await a.progress.save(F.position(0.75)); await both(); assert.equal(await at(b), 0.75, 'reading past it needs no answer'); assert.equal(await choice(a), null); assert.equal(a.sync.status.conflicts, 0);
    // Opening the book first makes its position known: from there the reader decides.
    await b.progress.save(F.position(0.9)); await b.synchronize(); await a.synchronize(); await a.sync.markPositionSeen(B); assert.equal(await choice(a), null);
  });
  await scenario('refused while editing', async (r, { a, b, both }) => {
    // A's 40% is refused while 41% is already saved: 41% must not be sent over B's 80%.
    await a.progress.save(F.position(0.35)); await both(); await b.progress.save(F.position(0.8)); await a.progress.save(F.position(0.4));
    const apply = a.sync.remote.apply; await b.synchronize(); let once = true;
    a.sync.remote.apply = async (...x) => { const answer = await apply(...x); if (once) { once = false; assert.equal(answer.accepted, false); await a.progress.save(F.position(0.41)); } return answer; };
    await a.synchronize(); a.sync.remote.apply = apply; await both();
    assert.equal(await server(r), 0.8); assert.equal(await at(a), 0.41); assert.deepEqual(await choice(a), { here: 0.41, there: 0.8 });
  });
  await scenario('same edit race on a highlight', async (r, { a, b, both }) => {
    await a.highlights.save(F.highlight('h1', 'original')); await both(); await b.highlights.save(F.highlight('h1', 'de B')); await b.synchronize(); await a.highlights.save(F.highlight('h1', 'A1'));
    const apply = a.sync.remote.apply; let once = true; a.sync.remote.apply = async (...x) => { const answer = await apply(...x); if (once) { once = false; await a.highlights.save(F.highlight('h1', 'A2')); } return answer; };
    await a.synchronize(); a.sync.remote.apply = apply; await both();
    assert.equal(F.noteOf((await r.row('highlight', 'h1')).payload), 'de B', 'B is not overwritten unseen'); assert.equal(F.noteOf((await entry(a, 'highlight:h1')).conflict.payload), 'A2');
  });
  // PDF: Original and Leitura Livre are independent, device appearance stays local, and one answer settles both records.
  await scenario('pdf', async (r, { a, b, both }) => {
    const D = a.load('src/domain/types/pdfReader.ts').defaultPdfReaderSettings, pdf = (d, mode, originalProgress, reflowProgress, fontSize = 18) => d.pdf.save(B, { ...D, mode, originalProgress, reflowProgress, fontSize });
    const plain = percentage => ({ ...F.position(percentage), cfiPosition: null });
    await pdf(a, 'original', 0.6, 0.1); await a.progress.save(plain(0.6)); await both(); await b.sync.markPositionSeen(B);
    await pdf(a, 'reflow', 0.6, 0.2); await a.progress.save(plain(0.2)); await both(); assert.deepEqual(await choice(b), { here: null, there: 0.2 }, 'Leitura Livre moved forward'); assert.equal(b.sync.status.conflicts, 0, 'changing modes is not going back');
    await b.sync.markPositionSeen(B); await pdf(b, 'original', 0.3, 0.2, 25); await b.progress.save(plain(0.3)); await b.synchronize(); await a.synchronize();
    assert.equal((await a.pdf.get(B)).originalProgress, 0.6, 'Original stays at 60% on A'); assert.equal(a.sync.status.conflicts, 1, 'two records, one decision'); assert.deepEqual(await choice(a), { here: 0.2, there: 0.2 });
    await pdf(a, 'original', 0.6, 0.2, 30); assert.deepEqual(await choice(a), { here: 0.6, there: 0.3 }); assert.equal((await a.pdf.get(B)).fontSize, 30, 'appearance is still saved');
    await a.sync.resolvePosition(B, 'remote'); assert.equal((await a.pdf.get(B)).originalProgress, 0.3); assert.equal((await a.pdf.get(B)).fontSize, 30); assert.equal((await a.persistence.read(OWNER)).entries['progress:' + B].conflict, undefined); await both(); assert.equal(a.sync.status.conflicts, 0);
  });
  const same = (a, b) => P.positionRetreats('progress', F.position(0.4, 1, a), F.position(0.39, 1, b));
  assert.equal(same(5000, 4000), false, 'less than a page in the same chapter'); assert.equal(same(5000, 3000), true); assert.equal(P.positionRetreats('progress', F.position(0.5, 1, 4000), F.position(0.4, 1, 4000)), false, 'same text, another screen size');
  assert.equal(P.positionRetreats('pdf_position', { originalProgress: 0.5, reflowProgress: null }, { originalProgress: null, reflowProgress: 0.9 }), true, 'an unknown position is never progress');
}

async function annotations() {
  for (const keep of ['local', 'remote']) await scenario(`edited here, deleted there (${keep})`, async (r, { a, b, both }) => {
    await a.highlights.save(F.highlight('h1', 'original')); await a.marks.save(F.bookmark('m1', 'original')); await both();
    await offline(r, 'b', b); await b.highlights.save(F.highlight('h1', 'nota longa feita sem internet')); await b.marks.save(F.bookmark('m1', 'marcador editado'));
    await a.highlights.remove('h1'); await a.marks.remove('m1'); await a.synchronize(); r.offline('b', false); await both();
    assert.equal(b.sync.status.conflicts, 2, 'the person is asked'); assert.equal(F.noteOf((await entry(b, 'highlight:h1')).conflict.payload), 'nota longa feita sem internet');
    await both(); assert.equal(b.sync.status.conflicts, 2, 'and the question stays until answered');
    if (keep === 'remote') { for (const key of ['highlight:h1', 'bookmark:m1']) await b.sync.resolveConflict(key, 'remote'); await both(); for (const d of [a, b]) { assert.deepEqual(await notes(d), []); assert.deepEqual(await d.marks.listByBookId(B), []); } }
    else {
      // Interrupted right after the copy is written: answering again must not create a second one.
      const mutate = b.persistence.mutate.bind(b.persistence); let calls = 0; b.persistence.mutate = async (...x) => { if (++calls === 3) throw Error('interrupted'); return mutate(...x); };
      await assert.rejects(b.sync.resolveConflict('highlight:h1', 'local'), /interrupted/); b.persistence.mutate = mutate;
      await b.sync.resolveConflict('highlight:h1', 'local'); await b.sync.resolveConflict('bookmark:m1', 'local'); await both();
      for (const d of [a, b]) { assert.deepEqual(await notes(d), ['nota longa feita sem internet'], 'kept once, on both devices'); assert.deepEqual((await d.marks.listByBookId(B)).map(m => m.note), ['marcador editado']); assert.equal(await d.highlights.findById('h1'), null, 'under a new identity'); }
    }
    for (const d of [a, b]) { assert.equal(d.sync.status.conflicts, 0); assert.equal(d.sync.status.pending, 0); }
  });
  for (const keep of ['local', 'remote']) await scenario(`deleted here, edited there (${keep})`, async (r, { a, b, both }) => {
    await a.highlights.save(F.highlight('h1', 'original')); await both(); await offline(r, 'b', b); await b.highlights.remove('h1'); await a.highlights.save(F.highlight('h1', 'editado em A')); await a.synchronize(); r.offline('b', false); await both();
    assert.deepEqual(await notes(b), ['editado em A'], 'the edit is not lost while waiting'); assert.equal((await entry(b, 'highlight:h1')).conflict.deleted, true);
    await b.sync.resolveConflict('highlight:h1', keep); await both(); for (const d of [a, b]) { assert.deepEqual(await notes(d), keep === 'local' ? [] : ['editado em A']); assert.equal(d.sync.status.conflicts, 0); }
  });
  await scenario('several versions', async (r, { a, b, both }) => {
    await a.highlights.save(F.highlight('h1', 'original')); await both();
    for (const round of [1, 2]) { await offline(r, 'b', b); await b.highlights.save(F.highlight('h1', 'B' + round)); await a.highlights.save(F.highlight('h1', 'A' + round)); await a.synchronize(); r.offline('b', false); await both(); }
    await b.highlights.save(F.highlight('h1', 'edição depois do conflito')); await both();
    const state = await entry(b, 'highlight:h1'); assert.deepEqual([state.conflict, ...state.earlier].map(v => F.noteOf(v.payload)), ['B2', 'B1'], 'no version is dropped by a new conflict or a new edit');
    assert.deepEqual(await notes(a), ['edição depois do conflito']);
    await b.sync.resolveConflict('highlight:h1', 'remote'); assert.equal(F.noteOf((await entry(b, 'highlight:h1')).conflict.payload), 'B1', 'one question at a time');
    await b.sync.resolveConflict('highlight:h1', 'local'); await both(); assert.deepEqual(await notes(a), ['B1']); assert.equal(b.sync.status.conflicts, 0);
  });
  // Owner's rule of 22/12/2026: the same book added on two devices, each with its own date, is not a question; the oldest date stays.
  const TWIN = 'livro-ficticio-dois', twin = (addedDate, extra = {}) => ({ ...F.book(OWNER), id: TWIN, addedDate, ...extra });
  for (let [name, here, there, oldest] of [['oldest date on this device', 3, 9, 3], ['oldest date in the account', 20, 9, 9]]) await scenario(name, async (r, { a, b, both }) => {
    await offline(r, 'b', b); await b.books.save(twin(here)); await a.books.save(twin(there)); await a.synchronize(); r.offline('b', false); await both(); await both();
    for (const d of [a, b]) { assert.equal((await d.books.findById(TWIN)).addedDate, oldest, `${name}: both devices keep the oldest date`); assert.equal(d.sync.status.conflicts, 0, 'nothing to choose'); assert.equal(d.sync.status.pending, 0); }
    const row = async () => (await r.rows('book')).find(item => item.id === TWIN) ?? null;
    assert.equal((await row())?.payload.addedDate ?? (await entry(a, `book:${TWIN}`)).shadow.payload.addedDate, oldest, 'and so does the account');
    const revision = (await entry(a, `book:${TWIN}`)).shadow.revision; await both(); assert.equal((await entry(a, `book:${TWIN}`)).shadow.revision, revision, 'nothing goes back and forth');
    // A choice saved before the rule (this device newer, then older than the account) is settled on the next sync too.
    for (const date of [oldest + 5, oldest - 1]) {
      await b.persistence.mutate(OWNER, s => { const e = s.entries[`book:${TWIN}`]; e.conflict = { payload: { ...e.shadow.payload, addedDate: date }, deleted: false }; });
      await b.sync.refreshStatus(); assert.equal(b.sync.status.conflicts, 1); await both(); await both();
      const kept = Math.min(oldest, date);
      for (const d of [a, b]) { assert.equal(d.sync.status.conflicts, 0, 'a saved choice of dates only is settled'); assert.equal((await d.books.findById(TWIN)).addedDate, kept); }
      assert.equal((await entry(a, `book:${TWIN}`)).shadow.payload.addedDate, kept);
      oldest = kept;
    }
  });
  await scenario('date and title differ', async (r, { a, b, both }) => {
    await offline(r, 'b', b); await b.books.save(twin(3, { title: 'Título deste aparelho' })); await a.books.save(twin(9)); await a.synchronize(); r.offline('b', false); await both();
    assert.equal(b.sync.status.conflicts, 1, 'any other difference still asks'); assert.equal((await entry(b, `book:${TWIN}`)).conflict.payload.title, 'Título deste aparelho');
  });
  await scenario('nothing to ask', async (r, { a, b, both }) => {
    for (const id of ['h1', 'h2']) await a.highlights.save(F.highlight(id, 'original')); await both();
    await offline(r, 'b', b); await b.highlights.remove('h1'); await b.highlights.save(F.highlight('h2', 'igual')); await a.highlights.remove('h1'); await a.highlights.save(F.highlight('h2', 'igual')); await a.synchronize(); r.offline('b', false); await both();
    for (const d of [a, b]) { assert.deepEqual(await notes(d), ['igual']); assert.equal(d.sync.status.conflicts, 0, 'both deleted, or the same edit, is not a conflict'); }
  });
  await scenario('book removed', async (r, { a, b, both }) => {
    await a.highlights.save(F.highlight('h1', 'original')); await a.progress.save(F.position(0.4)); await both(); await offline(r, 'b', b); await b.highlights.save(F.highlight('h1', 'editado')); await a.books.softDelete(B); await a.synchronize(); r.offline('b', false); await both();
    assert.equal(F.noteOf((await entry(b, 'highlight:h1')).conflict.payload), 'editado', 'the note stays archived'); await assert.rejects(b.sync.resolveConflict('highlight:h1', 'local'), /removido/); assert.equal(await choice(b), null);
  });
  assert.equal(T.describeSyncVersion('highlight', F.highlight('h', 'minha nota', 'blue'), false), '“Ao verme que primeiro roeu” · nota: minha nota · cor azul');
  assert.equal(T.describeSyncVersion('highlight', F.highlight('h'), true), 'Removido'); assert.equal(T.describeSyncVersion('bookmark', F.bookmark('m', 'nota'), false), '“Prévia fictícia” · nota: nota');
  assert.equal(T.describeSyncVersion('progress', { percentage: 0.424 }, false), '42%'); assert.equal(T.describeSyncVersion('pdf_position', { originalProgress: 0.5, reflowProgress: null }, false), 'PDF Original: 50%'); assert.equal(T.describeSyncVersion('organization', {}, false), 'Sem detalhes para mostrar');
  // Livro com título e autor iguais dos dois lados: a janela diz o que difere (22/12/2026, achado no site com conta real).
  const book = { title: 'Livro fictício', author: 'Autora fictícia', fileHash: 'a', fileSize: 10, totalChapters: 3, totalWords: 900, addedDate: '2026-01-01' };
  const same = (payload, deleted = false) => ({ payload, deleted });
  assert.equal(T.describeSyncDifference('book', same(book), same({ ...book, fileHash: 'b', fileSize: 11, totalWords: 950 })), 'O que difere: arquivo do livro, contagem de capítulos e palavras.');
  assert.equal(T.describeSyncDifference('book', same(book), same({ ...book, catalogId: 'c1', extraField: 1 })), 'O que difere: ligação ao catálogo, outros dados.');
  assert.equal(T.describeSyncDifference('book', same(book), same({ totalWords: 900, addedDate: '2026-01-01', author: 'Autora fictícia', title: 'Livro fictício', fileSize: 10, fileHash: 'a', totalChapters: 3 })), 'O conteúdo é o mesmo nas duas versões; qualquer escolha mantém o livro como está.');
  assert.equal(T.describeSyncDifference('book', same(book), same({ ...book, title: 'Outro título' })), null, 'the two descriptions already show the difference');
  assert.equal(T.describeSyncDifference('book', same(book), same(book, true)), null, 'a removal is already shown');
}

async function failures() {
  await scenario('lost response and restart', async (r, { a, b, both }) => {
    await both(); r.loseNextResponse(); await a.highlights.save(F.highlight('h1', 'uma vez só')); await assert.rejects(a.synchronize(), /lost response/); await both();
    assert.deepEqual(await notes(b), ['uma vez só']); assert.equal(a.sync.status.conflicts, 0, 'a lost answer is not a conflict');
  });
  // The pending choice is durable: closing the app neither loses nor answers it.
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-sync-')), r = await F.server();
  try {
    const kv = new Map(), file = path.join(directory, 'a.sqlite'); let { a, b, both } = await F.start(r, { a: { path: file, kv } });
    await a.progress.save(F.position(0.6)); await both(); await b.sync.markPositionSeen(B); await b.progress.save(F.position(0.2)); await b.synchronize(); await a.synchronize(); await a.progress.save(F.position(0.62));
    a.db.close(); a = await device({ adapter: r.adapter('a') }, { path: file, kv }); await a.synchronize();
    assert.equal(await at(a), 0.62); assert.deepEqual(await choice(a), { here: 0.62, there: 0.2 }); assert.equal(await server(r), 0.2);
    // Access rules: another account sees nothing; a paused account is refused and its changes wait.
    const { f } = r; await f.as('second'); assert.equal((await f.db.query('select * from public.user_library_items')).rows.length, 0);
    await assert.rejects(f.db.query("select public.library_apply($1,$2,'bookmark','x',0,'{}',false)", [f.id(), B]), /unavailable/);
    await assert.rejects(f.db.query("update public.user_library_items set payload='{}'"), /permission denied/);
    await f.db.exec(`reset role; update public.profiles set account_status='disabled' where id='${OWNER}'`);
    await b.highlights.save(F.highlight('h9', 'espera')); await assert.rejects(b.synchronize(), /active account required/); assert.equal(b.sync.status.pending, 1); assert.deepEqual(await notes(b), ['espera']);
    await f.db.exec(`reset role; update public.profiles set account_status='active' where id='${OWNER}'`); await b.synchronize(); assert.equal(b.sync.status.pending, 0);
    a.db.close();
  } finally { await r.close(); fs.rmSync(directory, { recursive: true, force: true }); }
}

/** Random work on both devices, offline or not. Positions only go back by the reader's own hand or answer; every note survives. */
async function random(seed) {
  const n = max => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % max;
  const r = await F.server();
  try {
    const { a, b, both } = await F.start(r), D = [['a', a, false], ['b', b, false]], log = [];
    // Notes nobody replaced or removed on a device that was showing them: each must still exist somewhere, at every step.
    const alive = new Set(); let count = 0;
    const replaced = async (d, id) => { const current = F.noteOf(await d.highlights.findById(id)); if (current) alive.delete(current); };
    const everywhere = async () => {
      const found = new Set((await r.rows('highlight')).map(row => F.noteOf(row.payload)));
      for (const d of [a, b]) {
        for (const item of await d.highlights.listByBookId(B)) found.add(F.noteOf(item));
        for (const e of Object.values((await d.persistence.read(OWNER)).entries)) if (e.kind === 'highlight') for (const version of [...(e.conflict ? [e.conflict] : []), ...(e.earlier ?? [])]) if (!version.deleted) found.add(F.noteOf(version.payload));
      }
      return found;
    };
    for (let step = 0; step < 90; step++) {
      const item = D[n(2)], [name, d] = item, action = n(10), before = { a: await at(a), b: await at(b) };
      let own = null;
      if (action < 3) { await d.sync.markPositionSeen(B); const value = (n(99) + 1) / 100; log.push(`${name} reads ${value}`); await d.progress.save(F.position(value)); own = name; }
      else if (action < 5) { const note = `nota ${++count}`, id = 'h' + n(3); const exists = (await entry(d, 'highlight:' + id))?.shadow?.deleted_at; if (!exists) { log.push(`${name} writes ${id}: ${note}`); await replaced(d, id); await d.highlights.save(F.highlight(id, note)); alive.add(note); } }
      else if (action === 5) { const id = 'h' + n(3); log.push(`${name} removes ${id}`); if (!(await entry(d, 'highlight:' + id))?.shadow?.deleted_at) { await replaced(d, id); await d.highlights.remove(id); } }
      else if (action === 6) { item[2] = !item[2]; r.offline(name, item[2]); log.push(`${name} offline=${item[2]}`); }
      else { log.push(`${name} syncs`); await d.synchronize().catch(error => { if (!/offline/.test(error.message)) throw error; }); }
      for (const other of ['a', 'b']) if (other !== own) { const now = await at(other === 'a' ? a : b); assert.ok(before[other] === null || !P.positionRetreats('progress', F.position(before[other]), F.position(now)), `seed: ${other} went from ${before[other]} to ${now} by itself\n${log.slice(-12).join('\n')}`); }
      const found = await everywhere(); for (const note of alive) assert.ok(found.has(note), `${note} was lost\n${log.slice(-14).join('\n')}`);
    }
    assert.ok(count > 5 && alive.size, 'the random run wrote notes');
    for (const [name] of D) r.offline(name, false); await both();
    // Answer everything, alternating the side; both devices must end up equal, with nothing pending.
    for (let round = 0; round < 40; round++) {
      let asked = false;
      for (const [, d] of D) for (const key of Object.keys((await d.persistence.read(OWNER)).entries)) if ((await entry(d, key))?.conflict) { asked = true; await d.sync.resolveConflict(key, n(2) ? 'local' : 'remote'); break; }
      await both(); if (!asked) break; assert.ok(round < 39, 'answers must end\n' + log.slice(-12).join('\n'));
    }
    const content = async d => (await d.highlights.listByBookId(B)).map(h => [h.id, F.noteOf(h)]).sort();
    assert.deepEqual(await content(a), await content(b), log.slice(-12).join('\n')); for (const [, d] of D) { assert.equal(d.sync.status.pending, 0); assert.equal(d.sync.status.conflicts, 0); }
    if (!(await choice(a)) && !(await choice(b)) && (await at(a)) !== null) assert.ok(Math.abs((await at(a)) - (await at(b))) < 0.06, `positions ${await at(a)} / ${await at(b)}`);
  } finally { await r.close(); }
}

module.exports = { OWNER };
if (require.main === module) (async () => {
  await ownersScript(); await positions(); await annotations(); await failures();
  for (const seed of [11, 202, 3003, 40004]) await random(seed);
  console.log('PASS two devices on real migrations (local Postgres): owner script (progress, highlights, notes, bookmarks, deletion, offline and back); furthest position never goes back by itself (offline, rereading, open book, refused while editing, PDF modes, restart) and both answers; edited/deleted asks both ways, restores once under a new identity, keeps every version; lost response, other account, paused account; 360 random steps with no note lost and no position going back by itself.');
})().catch(error => { console.error(error); process.exitCode = 1; });
