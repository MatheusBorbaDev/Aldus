// Collections and grouping (30/11/2026, task 4 of 8). Real rules, stores and account repositories; the last part uses the real sync engine
// on two simulated devices with the repository's migrations on a local Postgres: collections need no new migration.
const assert = require('node:assert/strict');
const { loader } = require('./library-test-utils.cjs');

function setup(ids = ['a', 'b', 'c']) {
  const kv = new Map(), storage = { getItem: async k => kv.get(k) ?? null, setItem: async (k, v) => { if (storage.fail?.(k)) throw Error('disk full'); kv.set(k, v); } };
  const load = loader({ '@react-native-async-storage/async-storage': storage });
  const scope = new (load('src/data/library/LibraryAccountScope.ts').LibraryAccountScope)(); scope.set('A');
  const owned = { A: ids, B: ['z'] };
  const repository = new (load('src/data/library/AccountOrganizationRepository.ts').AccountOrganizationRepository)(
    new (load('src/data/local/LibraryOrganizationStore.ts').LibraryOrganizationStore)(storage),
    { scope, listActive: async () => (owned[scope.userId] ?? []).map(id => ({ id })), findById: async id => owned[scope.userId]?.includes(id) ? { id } : null });
  const empty = new (load('src/data/local/EmptyCollectionsStore.ts').EmptyCollectionsStore)(storage, scope);
  const use = load('src/domain/usecases/EditCollection.ts'), rules = load('src/domain/library/collections.ts'), bulk = load('src/domain/usecases/OrganizeLibrarySelection.ts');
  const of = async id => (await repository.list())[id]?.collections ?? [];
  const check = scope.capture().check;
  return {
    kv, storage, scope, repository, empty, rules, of, load, bulk,
    edit: (name, change = {}, at = check) => use.editCollection(repository, empty, { name, create: false, add: [], remove: [], ...change }, at),
    create: (name, add = [], at = check) => use.editCollection(repository, empty, { name, create: true, add, remove: [] }, at),
    rename: (from, to) => use.renameCollection(repository, empty, from, to, check),
    remove: name => use.deleteCollection(repository, empty, name, check), use,
  };
}

(async () => {
  {
    const s = setup();
    // Created with no book, then filled, emptied and deleted.
    assert.equal(await s.create('  Para   as férias '), 'Para as férias'); assert.deepEqual([await s.empty.list(), await s.repository.list()], [['Para as férias'], {}]);
    for (const bad of ['', '   ', 'x'.repeat(121)]) await assert.rejects(s.create(bad), /entre 1 e 120/);
    for (const same of ['Para as férias', 'PARA AS FERIAS', ' para as  Férias']) await assert.rejects(s.create(same), /Já existe/);
    await s.edit('Para as férias', { add: ['a', 'b'] }); assert.deepEqual([await s.of('a'), await s.of('b'), await s.of('c'), await s.empty.list()], [['Para as férias'], ['Para as férias'], [], []]);
    // A book in several collections; the rest of its organization stays.
    const before = (await s.repository.list()).a; await s.repository.save({ ...before, favorite: true, tags: ['x'], rating: 5, revision: before.revision + 1 });
    await s.create('Clássicos', ['a', 'c']); assert.deepEqual(await s.of('a'), ['Para as férias', 'Clássicos']);
    await s.edit('Para as férias', { remove: ['a'] }); const record = (await s.repository.list()).a;
    assert.deepEqual([record.collections, record.favorite, record.tags, record.rating], [['Clássicos'], true, ['x'], 5]);
    // Nothing to change writes nothing.
    const revision = record.revision; await s.edit('Clássicos', { add: ['a'] }); await s.edit('Clássicos', { remove: ['b'] }); assert.equal((await s.repository.list()).a.revision, revision);
    // Taking out the last book keeps the collection, empty.
    await s.edit('Para as férias', { remove: ['b'] }); assert.deepEqual(await s.empty.list(), ['Para as férias']);
    await assert.rejects(s.create('Para as Férias'), /Já existe/);
    // Rename: empty, with books, and into one that already exists (the two become one).
    await s.rename('Para as férias', 'Verão'); assert.deepEqual(await s.empty.list(), ['Verão']);
    assert.equal(await s.rename('Clássicos', 'Romances'), 2); assert.deepEqual([await s.of('a'), await s.of('c'), await s.empty.list()], [['Romances'], ['Romances'], ['Verão']]);
    await s.edit('Verão', { add: ['b', 'c'] }); await s.rename('Romances', 'Verão'); assert.deepEqual([await s.of('a'), await s.of('b'), await s.of('c'), await s.empty.list()], [['Verão'], ['Verão'], ['Verão'], []]);
    await s.create('Vazia'); await s.rename('Vazia', 'Verão'); assert.deepEqual(await s.empty.list(), []);
    await s.create('Vazia'); await s.rename('Verão', 'Vazia'); assert.deepEqual([await s.of('a'), await s.empty.list()], [['Vazia'], []]);
    await s.rename('Vazia', 'VAZIA'); assert.deepEqual(await s.of('a'), ['VAZIA'], 'changing only the case is allowed');
    // Deleting a collection never deletes a book or the other collections.
    await s.create('Outra', ['a']); assert.equal(await s.remove('VAZIA'), 3);
    assert.deepEqual([await s.of('a'), await s.of('b'), Object.keys(await s.repository.list()).sort()], [['Outra'], [], ['a', 'b', 'c']]);
    // B24 (auditoria 08/12/2026): outro nome que só muda maiúsculas ou acento reúne na coleção que já existe, sem duplicata.
    await s.create('Poesia', ['b']); await s.rename('Outra', '  POÉSIA '); assert.deepEqual([await s.of('a'), await s.of('b')], [['Poesia'], ['Poesia']]);
    await s.rename('Poesia', 'poesia'); assert.deepEqual(await s.of('a'), ['poesia'], 'a própria coleção pode mudar só a caixa'); await s.remove('poesia'); await s.create('Outra', ['a']);
    await s.create('Só nome'); assert.equal(await s.remove('Só nome'), 0); assert.deepEqual(await s.empty.list(), []);
    // The existing bulk action and the editor agree on the same collection.
    await s.bulk.organizeLibrarySelection(s.repository, ['b'], { kind: 'add-collection', name: 'Outra' }); await s.edit('Outra', { remove: ['a'] }); assert.deepEqual(await s.of('b'), ['Outra']);
  }
  {
    // All or nothing, another window, a full disk and the account change.
    const s = setup(); await s.create('X', ['a']);
    s.storage.fail = k => k.includes('library-organization'); await assert.rejects(s.edit('X', { add: ['b', 'c'], remove: ['a'] }), /disk full/); s.storage.fail = null;
    assert.deepEqual([await s.of('a'), await s.of('b'), await s.of('c')], [['X'], [], []]);
    await assert.rejects(s.edit('X', { add: ['b', 'fora'] }), /fora desta conta/); assert.deepEqual(await s.of('b'), []);
    // A change elsewhere while the window was open: other books are untouched by what was not marked here.
    await s.edit('X', { add: ['c'] }); await s.edit('X', { add: ['b'] }); assert.deepEqual([await s.of('a'), await s.of('b'), await s.of('c')], [['X'], ['X'], ['X']]);
    const list = s.repository.list.bind(s.repository); let first = true;
    s.repository.list = async () => { const records = await list(); if (first) { first = false; const r = records.c; await s.repository.save({ ...r, collections: [], revision: r.revision + 1 }); } return records; };
    await assert.rejects(s.remove('X'), error => error.code === 'LOCAL_REVISION_CONFLICT'); s.repository.list = list; assert.deepEqual([await s.of('a'), await s.of('c')], [['X'], []]);
    // And a book that joins the collection at that moment is not left behind in silence.
    first = true; s.repository.list = async () => { const records = await list(); if (first) { first = false; const r = records.c; await s.repository.save({ ...r, collections: ['X'], revision: r.revision + 1 }); } return records; };
    await assert.rejects(s.remove('X'), /mudou enquanto era excluída/); s.repository.list = list; assert.deepEqual([await s.of('a'), await s.of('c')], [['X'], ['X']]);
    await s.create('De A');
    s.scope.set('B'); assert.deepEqual([await s.empty.list(), await s.repository.list()], [[], {}]); await assert.rejects(s.edit('X', { add: ['z'] }), /conta mudou/i);
    await s.use.editCollection(s.repository, s.empty, { name: 'De A', create: true, add: [], remove: [] }, s.scope.capture().check); assert.deepEqual(await s.empty.list(), ['De A'], 'the same name in another account is another collection');
    s.scope.set('A'); assert.deepEqual(await s.empty.list(), ['De A']);
    for (const key of s.kv.keys()) if (key.includes('empty-collections')) s.kv.set(key, '{broken'); assert.deepEqual(await s.empty.list(), []);
    s.scope.set(null); assert.deepEqual(await s.empty.list(), []);
  }
  {
    // 100 collections in one book is the limit the server accepts.
    const s = setup(); for (let i = 0; i < 100; i++) await s.create('C' + i, ['a']);
    await assert.rejects(s.create('C100', ['a']), /até 100/); assert.equal((await s.of('a')).length, 100);
  }
  {
    // Grouping keeps the chosen order inside each group and loses no book.
    const { rules } = setup();
    const b = (id, author, extra = {}) => ({ id, author, title: id, mimeType: 'application/epub+zip', ...extra });
    const books = [b('1', 'Machado de Assis'), b('2', ''), b('3', 'José  Saramago', { mimeType: 'application/pdf' }), b('4', 'machado de assis'), b('5', 'Jose Saramago'), b('6', 'Zélia'), b('record-7', 'Álvares', { kind: 'record', recordFormat: 'audiobook', mimeType: 'application/x.aldus-record' })];
    const shape = groups => groups.map(group => [group.title, group.books.map(book => book.id).join()]);
    assert.deepEqual(shape(rules.groupBooks(books, 'author')), [['Álvares', 'record-7'], ['José Saramago', '3,5'], ['Machado de Assis', '1,4'], ['Zélia', '6'], ['Autor desconhecido', '2']]);
    assert.deepEqual(rules.groupBooks([...books].reverse(), 'author').map(group => group.title), ['Álvares', 'José Saramago', 'Machado de Assis', 'Zélia', 'Autor desconhecido'], 'the name shown does not depend on the order');
    assert.deepEqual(shape(rules.groupBooks([b('1', 'JOSÉ'), b('2', 'José'), b('3', 'José')], 'author')), [['José', '1,2,3']]);
    assert.deepEqual(shape(rules.groupBooks([...books].reverse(), 'format')), [['Audiolivro', 'record-7'], ['EPUB', '6,5,4,2,1'], ['PDF', '3']]);
    assert.deepEqual(shape(rules.groupBooks(books.slice(0, 1), 'author', () => 'Autor editado')), [['Autor editado', '1']]); assert.deepEqual(rules.groupBooks([], 'author'), []);
    assert.deepEqual(rules.allCollections(['b', 'Á', 'a 10'], ['a 2', 'b']), ['Á', 'a 2', 'a 10', 'b']);
    assert.deepEqual(rules.usedCollections([{ id: '1' }, { id: '2' }], { 1: { collections: ['x', 'y'] }, 2: { collections: ['y'] }, 3: { collections: ['outra conta'] } }), ['x', 'y']);
  }
  {
    // Between devices, with the current server: create, fill, take out and delete.
    const { server, start, BOOK } = require('./sync-two-devices-fixture.cjs');
    const remote = await server();
    const { a, b, both } = await start(remote);
    const use = setup().use, kept = [], empty = { list: async () => [...kept], change: async change => { for (const name of change.remove ?? []) if (kept.includes(name)) kept.splice(kept.indexOf(name), 1); if (change.add) kept.push(change.add); } };
    const on = async device => (await device.org.list())[BOOK]?.collections ?? [], check = () => undefined;
    await use.editCollection(a.org, empty, { name: 'Vestibular', create: true, add: [BOOK], remove: [] }, check);
    await use.editCollection(a.org, empty, { name: 'Clássicos', create: true, add: [BOOK], remove: [] }, check);
    await both(); assert.deepEqual(await on(b), ['Vestibular', 'Clássicos'], 'both collections of the book arrive');
    await use.renameCollection(b.org, empty, 'Vestibular', 'UEL', check); await both(); assert.deepEqual(await on(a), ['UEL', 'Clássicos']);
    remote.offline('a', true); await use.deleteCollection(a.org, empty, 'UEL', check); await a.synchronize().catch(() => undefined); assert.deepEqual([await on(a), await on(b)], [['Clássicos'], ['UEL', 'Clássicos']]);
    remote.offline('a', false); await both(); assert.deepEqual([await on(a), await on(b)], [['Clássicos'], ['Clássicos']], 'a deletion made offline arrives later');
    assert.ok(await b.books.findById(BOOK), 'the book stays'); await remote.close();
  }
  console.log('PASS collections: create (also empty), several per book, add/remove, rename and join, delete without losing books, all or nothing, other window, accounts, limits; grouping by author and format; two simulated devices with the current migrations (none new).');
})().catch(error => { console.error(error); process.exitCode = 1; });
