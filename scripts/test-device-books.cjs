// Books on the phone (30/11/2026, task 4 of 8): folders, rescans and bulk import. Real service, rules and duplicate check; the Android
// folders, the files, the conversion and the book storage are simulated. No phone, no real account.
const assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs');
const { loader } = require('./library-test-utils.cjs');

const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const TREE = 'content://com.android.externalstorage.documents/tree/';
const at = (tree, path) => `${TREE}${encodeURIComponent(tree)}/document/${encodeURIComponent(path)}`;

function phone() {
  const disk = new Map(), cache = new Map(), kv = new Map(), books = new Map();
  const log = { hashed: [], copied: [], released: [], cancelled: [], imported: [] };
  const storage = { getItem: async k => kv.get(k) ?? null, setItem: async (k, v) => { if (storage.full) throw Error('disk full'); kv.set(k, v); }, getAllKeys: async () => [...kv.keys()] };
  const load = loader({ '@react-native-async-storage/async-storage': storage, 'expo-file-system/legacy': {}, 'react-native': { Platform: { OS: 'android' } }, 'expo-crypto': { randomUUID: crypto.randomUUID } });
  const { libraryAccountScope: scope } = load('src/data/library/LibraryAccountScope.ts'); scope.set('A');
  const docOf = uri => decodeURIComponent(uri.split('/document/')[1]);
  const read = uri => uri.startsWith('file:') ? cache.get(uri) : disk.get(docOf(uri))?.data;
  const repository = {
    findById: async id => { const book = books.get(id); return book && book.owner === scope.userId ? book : null; },
    listActive: async () => [...books.values()].filter(book => book.owner === scope.userId && !book.isDeleted),
  };
  const { ImportDuplicateService } = load('src/data/imports/ImportDuplicateService.ts');
  const duplicates = new ImportDuplicateService(repository, storage, {}, 'android', {
    sha256File: async uri => { const data = read(uri); if (data === undefined) throw Error('missing'); if (!uri.startsWith('file:')) log.hashed.push(docOf(uri)); return { hash: sha(data), size: data.length }; },
    cancelOperation: async () => undefined,
  });
  const access = new Set(); let nextFolder = null;
  const folders = {
    cacheDirectory: 'file:///cache/device-import/',
    pickFolder: async () => { if (nextFolder) access.add(nextFolder.uri); return nextFolder; },
    scanFolder: async (uri, suffixes, id) => {
      if (folders.wait) { await folders.wait; if (log.cancelled.includes(id)) throw Error('cancelled'); }
      if (!access.has(uri)) throw Object.assign(Error('lost'), { code: 'ERR_FOLDER_ACCESS' });
      const tree = decodeURIComponent(uri.slice(TREE.length));
      return {
        files: [...disk].filter(([path]) => path.startsWith(tree + '/') && suffixes.some(end => path.toLowerCase().endsWith(end)))
          .map(([path, file]) => ({ uri: at(tree, path), name: path.split('/').pop(), path: path.slice(tree.length + 1).split('/').slice(0, -1).join('/'), size: file.unknown ? 0 : file.data.length, modified: file.modified })),
        truncated: !!folders.truncated, unreadable: folders.unreadable ?? 0,
      };
    },
    copyFile: async (uri, to) => {
      log.copied.push(docOf(uri)); assert.ok(to.startsWith(folders.cacheDirectory));
      const data = read(uri); if (data === undefined) throw Object.assign(Error('lost'), { code: 'ERR_FOLDER_ACCESS' });
      cache.set(to, data); await folders.onCopy?.();
      return { hash: sha(data), size: data.length };
    },
    releaseFolder: async uri => { log.released.push(uri); access.delete(uri); },
    cancelOperation: async id => { log.cancelled.push(id); },
    remove: async uri => { for (const key of [...cache.keys()]) if (key.startsWith(uri)) cache.delete(key); },
  };
  // TXT becomes another file, like the real converter: its content, not the original, is what the Library keeps.
  const converter = { prepare: async file => {
    if (!/\.txt$/i.test(file.name)) return { file, converted: false, dispose: async () => undefined };
    const uri = file.uri + '.epub', data = 'EPUB de ' + cache.get(file.uri) + (converter.unstable ? ` ${++converter.unstable}` : ''); cache.set(uri, data);
    return { file: { uri, name: file.name.replace(/txt$/i, 'epub'), size: data.length }, converted: true, dispose: async () => { cache.delete(uri); } };
  } };
  let nextBook = 0;
  const addBook = (data, extra = {}) => { const id = `book-${++nextBook}`; books.set(id, { id, title: id, owner: scope.userId, isDeleted: false, fileSize: data.length, fileHash: null, ...extra }); return id; };
  const importer = { import: async (file, options) => {
    const data = cache.get(file.uri); await importer.before?.(file, options);
    if (options.signal.aborted) throw Object.assign(Error('aborted'), { name: 'AbortError' });
    if (data.includes('QUEBRADO')) throw Error('Este EPUB não é válido.');
    const id = addBook(data); log.imported.push(file.name); return books.get(id);
  } };
  const legacy = { target: null, find: async hash => legacy.target?.hash === hash ? legacy.target.book : null, reattach: async book => { legacy.target = null; return book; } };
  const { DeviceBooksService } = load('src/data/imports/DeviceBooksService.ts');
  const create = (native = folders) => new DeviceBooksService(native, repository, converter, duplicates, legacy, importer, storage, scope);
  return {
    disk, cache, kv, books, log, storage, scope, folders, access, duplicates, importer, converter, legacy, addBook, load, create, service: create(),
    put: (path, data, modified = 1000) => disk.set(path, { data, modified }),
    choose: tree => { nextFolder = tree ? { uri: TREE + encodeURIComponent(tree), name: tree.split(/[/:]/).pop() } : null; },
  };
}
const signal = () => new AbortController().signal;
const names = files => files.map(file => file.name).sort();
const byStatus = (scan, status) => names(scan.files.filter(file => file.status === status));
const outcomes = results => results.map(result => `${result.file.name}:${result.outcome}`);

(async () => {
  // --- Rules ---
  const { load: rules } = phone();
  const domain = rules('src/domain/import/deviceBooks.ts');
  for (const bad of [null, '', '{broken', '[]', '{"version":2}', '{"version":1,"folders":7,"seen":[]}']) assert.deepEqual({ ...domain.parseDeviceBooks(bad), seen: {} }, { folders: [], seen: {} }, String(bad));
  const cleaned = domain.parseDeviceBooks(JSON.stringify({ version: 1, folders: [{ uri: 'u', name: 'n' }, { uri: 'u', name: 'again' }, { name: 'x' }], seen: { a: { size: 1, modified: 1, hash: 'short', bookId: 'b' }, b: { size: -1, modified: 1, bookId: 'b' }, c: { size: 1, modified: 1, bookId: null }, d: { size: 1, modified: 1, bookId: null, ignored: true } } }));
  assert.deepEqual([cleaned.folders, Object.keys(cleaned.seen), cleaned.seen.a.hash], [[{ uri: 'u', name: 'n' }], ['a', 'd'], null]);
  assert.equal(domain.documentKey(at('primary:Livros', 'primary:Livros/A/x.epub')), domain.documentKey(at('primary:Livros/A', 'primary:Livros/A/x.epub')), 'the same document through two folders');
  assert.equal(domain.documentKey('content://downloads/document/5'), 'downloads/5'); assert.equal(domain.documentKey('file:///x'), 'file:///x');
  const entry = { size: 5, modified: 9, hash: null, bookId: 'b' };
  assert.equal(domain.seenUnchanged({ size: 5, modified: 9 }, entry), true);
  for (const other of [{ size: 6, modified: 9 }, { size: 5, modified: 10 }]) assert.equal(domain.seenUnchanged(other, entry), false);
  assert.equal(domain.seenUnchanged({ size: 5, modified: 0 }, { ...entry, modified: 0 }), false, 'without a date the content has to be compared');
  const { BOOK_FILE_SUFFIXES, isBookFileName } = rules('src/domain/import/bookFormats.ts');
  assert.ok(BOOK_FILE_SUFFIXES.every(end => isBookFileName('x' + end)) && !BOOK_FILE_SUFFIXES.includes('.zip'));
  assert.equal(phone().create(null).available, false, 'web and older apps: not available');

  // --- Choosing a folder, finding, importing and looking again ---
  {
    const p = phone();
    p.put('primary:Livros/a.epub', 'conteudo a', 3000); p.put('primary:Livros/Sub/b.PDF', 'conteudo do livro b', 2000); p.put('primary:Livros/c.txt', 'texto c', 1000);
    p.put('primary:Livros/foto.jpg', 'foto'); p.put('primary:Outra/z.epub', 'fora');
    p.choose(null); assert.equal(await p.service.addFolder(), null, 'closing the picker changes nothing'); assert.deepEqual(await p.service.listFolders(), []);
    p.choose('primary:Livros'); await p.service.addFolder(); await p.service.addFolder();
    assert.deepEqual((await p.service.listFolders()).map(folder => folder.name), ['Livros'], 'choosing it again does not repeat it');
    let scan = await p.service.scan(signal());
    assert.deepEqual(scan.files.map(file => [file.name, file.status, file.path]), [['a.epub', 'new', 'Livros'], ['b.PDF', 'new', 'Livros/Sub'], ['c.txt', 'new', 'Livros']], 'only books, newest first, only in the chosen folder');
    assert.deepEqual([p.log.hashed, p.log.copied, p.log.imported], [[], [], []], 'finding reads no content and imports nothing');

    const steps = [];
    const results = await p.service.import(scan.files, { signal: signal(), onStart: (index, file) => steps.push(`${index}:${file.name}`), onResult: result => steps.push(result.outcome) });
    assert.deepEqual(outcomes(results), ['a.epub:imported', 'b.PDF:imported', 'c.txt:imported']);
    assert.deepEqual(steps, ['0:a.epub', 'imported', '1:b.PDF', 'imported', '2:c.txt', 'imported']);
    assert.equal(p.cache.size, 0, 'temporary copies are removed'); assert.equal(p.disk.size, 5, 'the originals stay'); assert.equal(p.books.size, 3);

    // Looking again after restarting the app: known files are not even read.
    p.log.hashed.length = 0;
    scan = await p.create().scan(signal());
    assert.deepEqual([byStatus(scan, 'new'), byStatus(scan, 'library')], [[], ['a.epub', 'b.PDF', 'c.txt']]); assert.deepEqual(p.log.hashed, []);
    p.put('primary:Livros/d.epub', 'novo d!!!!!!!!!!!!!!!!!!!', 4000);
    scan = await p.service.scan(signal()); assert.deepEqual(byStatus(scan, 'new'), ['d.epub'], 'only the new one');

    // Renamed, moved or copied: recognised by the content, converted formats included.
    p.disk.delete('primary:Livros/a.epub'); p.put('primary:Livros/Lidos/renomeado.epub', 'conteudo a', 9000);
    p.put('primary:Livros/copia de c.txt', 'texto c', 9001);
    scan = await p.service.scan(signal());
    assert.deepEqual(byStatus(scan, 'new'), ['d.epub']); assert.ok(byStatus(scan, 'library').includes('renomeado.epub') && byStatus(scan, 'library').includes('copia de c.txt'));
    // Same name and place, other content of the same size: it is another file.
    p.put('primary:Livros/Sub/b.PDF', 'CONTEUDO DO LIVRO B', 9500);
    assert.deepEqual(byStatus(await p.service.scan(signal()), 'new'), ['b.PDF', 'd.epub']);
    // Same size and date, or no size at all, from the system: never taken as known without reading.
    p.disk.get('primary:Livros/d.epub').unknown = true; p.disk.get('primary:Livros/d.epub').modified = 0;
    const [unknown] = (await p.service.scan(signal())).files.filter(file => file.name === 'd.epub');
    assert.deepEqual(outcomes(await p.service.import([unknown], { signal: signal() })), ['d.epub:imported']);
    const again = (await p.service.scan(signal())).files.find(file => file.name === 'd.epub');
    assert.deepEqual(outcomes(await p.service.import([again], { signal: signal() })), ['d.epub:duplicate'], 'and importing it again never repeats the book');
    assert.equal(p.books.size, 4);

    // Removed from the Library: it does not come back as new, but can be chosen.
    const c = [...p.books.values()].find(book => book.fileSize === 'EPUB de texto c'.length); c.isDeleted = true;
    scan = await p.service.scan(signal()); assert.ok(byStatus(scan, 'removed').includes('c.txt') && !byStatus(scan, 'new').includes('c.txt'));
    assert.deepEqual(outcomes(await p.service.import(scan.files.filter(file => file.name === 'c.txt'), { signal: signal() })), ['c.txt:imported']);
    assert.ok(byStatus(await p.service.scan(signal()), 'library').includes('copia de c.txt'), 'another copy of it follows the book that is in the Library');

    // "Não mostrar mais" survives; a changed file is shown again; it can still be imported.
    p.put('primary:Livros/conta.pdf', 'conta de luz', 100);
    await p.service.ignore((await p.service.scan(signal())).files.filter(file => file.name === 'conta.pdf'));
    scan = await p.create().scan(signal()); assert.deepEqual(byStatus(scan, 'ignored'), ['conta.pdf']);
    assert.deepEqual(outcomes(await p.service.import(scan.files.filter(file => file.name === 'conta.pdf'), { signal: signal() })), ['conta.pdf:imported']);
    assert.ok(byStatus(await p.service.scan(signal()), 'library').includes('conta.pdf'));
    await p.service.ignore([{ uri: at('primary:Livros', 'primary:Livros/n.epub'), name: 'n.epub', path: '', size: 3, modified: 5 }]); p.put('primary:Livros/n.epub', 'outro conteudo', 6);
    assert.ok(byStatus(await p.service.scan(signal()), 'new').includes('n.epub'));

    // A folder inside another: each file once.
    p.choose('primary:Livros/Sub'); await p.service.addFolder();
    assert.equal((await p.service.scan(signal())).files.filter(file => file.name === 'b.PDF').length, 1);
  }

  // --- Duplicates that came another way ---
  {
    const p = phone(); p.choose('primary:L'); await p.service.addFolder();
    // Imported with the normal button on this phone.
    const manual = p.addBook('manual'); await p.duplicates.remember({ hash: sha('manual'), existing: null, userId: 'A' }, manual);
    p.put('primary:L/manual.epub', 'manual');
    // Came from another device: only the signature saved by the sync is known.
    p.addBook('da nuvem', { fileHash: sha('da nuvem') }); p.put('primary:L/nuvem.epub', 'da nuvem');
    // Same size, other content.
    p.put('primary:L/outro.epub', 'MANUAL');
    const scan = await p.service.scan(signal());
    assert.deepEqual([byStatus(scan, 'library'), byStatus(scan, 'new')], [['manual.epub', 'nuvem.epub'], ['outro.epub']]);
    assert.equal((await p.duplicates.find(sha('da nuvem')))?.fileHash, sha('da nuvem'), 'the normal import warns about it too');
    // A book without a file never counts.
    p.addBook('x', { kind: 'record', fileHash: sha('registro') }); [...p.books.values()].at(-1).id = 'record-1'; assert.equal(await p.duplicates.find(sha('registro')), null);
    // A TXT converted on another device is only recognised after the conversion, and is not repeated.
    p.addBook('EPUB de conto', { fileHash: sha('EPUB de conto') }); p.put('primary:L/conto.txt', 'conto');
    const conto = (await p.service.scan(signal())).files.find(file => file.name === 'conto.txt'); assert.equal(conto.status, 'new');
    assert.deepEqual(outcomes(await p.service.import([conto], { signal: signal() })), ['conto.txt:duplicate']);
    assert.ok(byStatus(await p.service.scan(signal()), 'library').includes('conto.txt'));
    // Two equal new files in the same selection: one book.
    const before = p.books.size; p.put('primary:L/i1.epub', 'igual'); p.put('primary:L/i2.epub', 'igual');
    const equal = (await p.service.scan(signal())).files.filter(file => /^i\d/.test(file.name));
    assert.deepEqual(outcomes(await p.service.import(equal, { signal: signal() })).map(item => item.split(':')[1]), ['imported', 'duplicate']); assert.equal(p.books.size, before + 1);
    // A conversion that changes a little every time (a comic page decoded by another Android): the original still tells.
    p.converter.unstable = 1; p.put('primary:L/hq1.txt', 'hq'); const [hq] = (await p.service.scan(signal())).files.filter(file => file.name === 'hq1.txt');
    assert.deepEqual(outcomes(await p.service.import([hq, { ...hq, uri: hq.uri }], { signal: signal() })).map(item => item.split(':')[1]), ['imported', 'duplicate']); p.converter.unstable = 0;
    // A protected title of the old collection goes back to its own book.
    p.put('primary:L/acervo.epub', 'acervo'); p.legacy.target = { hash: sha('acervo'), book: p.books.get(manual) };
    const old = (await p.service.scan(signal())).files.find(file => file.name === 'acervo.epub');
    assert.deepEqual(outcomes(await p.service.import([old], { signal: signal() })), ['acervo.epub:restored']);
    // Losing the local record only costs a comparison: still nothing is repeated.
    for (const key of [...p.kv.keys()]) if (key.startsWith('@aldus/device-books')) p.kv.set(key, '{broken');
    await p.service.addFolder(); const total = p.books.size; p.disk.delete('primary:L/hq1.txt');
    const rebuilt = await p.service.scan(signal());
    assert.ok(outcomes(await p.service.import(rebuilt.files.filter(file => /^(i\d|conto|manual|nuvem)/.test(file.name)), { signal: signal() })).every(item => item.endsWith(':duplicate'))); assert.equal(p.books.size, total);
  }

  // --- Failures, stopping and account change ---
  {
    const p = phone(); p.choose('primary:L'); await p.service.addFolder();
    p.put('primary:L/1.epub', 'QUEBRADO', 3); p.put('primary:L/2.epub', 'bom', 2); p.put('primary:L/3.epub', 'sumiu', 1);
    const scan = await p.service.scan(signal()); p.disk.delete('primary:L/3.epub');
    p.cache.set('file:///cache/device-import/sobra', 'de um fechamento');
    const results = await p.service.import(scan.files, { signal: signal() });
    assert.deepEqual(outcomes(results), ['1.epub:error', '2.epub:imported', '3.epub:error'], 'one failure does not stop the others');
    assert.match(results[0].message, /Arquivo inválido/); assert.match(results[2].message, /não tem mais acesso/); assert.equal(p.cache.size, 0, 'including leftovers of an interrupted import');
    assert.deepEqual(byStatus(await p.service.scan(signal()), 'new'), ['1.epub'], 'what failed is still new');
    // The record of known files cannot be saved: the book is in the Library, so this is not a failure.
    p.put('primary:L/4.epub', 'quatro'); const [four] = (await p.service.scan(signal())).files.filter(file => file.name === '4.epub');
    p.storage.full = true; assert.deepEqual(outcomes(await p.service.import([four], { signal: signal() })), ['4.epub:imported']); p.storage.full = false;

    // Stop in the middle: what is in stays, nothing else goes in, and the copy is removed.
    p.put('primary:L/5.epub', 'cinco', 50); p.put('primary:L/6.epub', 'seis!', 40); p.put('primary:L/7.epub', 'sete!!', 30);
    const three = (await p.service.scan(signal())).files.filter(file => /^[567]/.test(file.name)), stop = new AbortController(), done = [];
    p.importer.before = async file => { if (file.name === '6.epub') stop.abort(); };
    await assert.rejects(p.service.import(three, { signal: stop.signal, onResult: result => done.push(result) }), { name: 'AbortError' }); p.importer.before = null;
    assert.deepEqual(outcomes(done), ['5.epub:imported']); assert.equal(p.cache.size, 0);
    assert.deepEqual(byStatus(await p.service.scan(signal()), 'new').filter(name => /^[567]/.test(name)), ['6.epub', '7.epub']);
    // A search can be cancelled too, and the phone is told.
    const cancel = new AbortController(); let release; p.folders.wait = new Promise(resolve => { release = resolve; });
    const searching = p.service.scan(cancel.signal); setTimeout(() => cancel.abort(), 5); await assert.rejects(searching, { name: 'AbortError' }); release(); p.folders.wait = null;
    assert.ok(p.log.cancelled.length >= 1);

    // A folder without access does not stop the others, and nothing is forgotten.
    p.choose('primary:M'); await p.service.addFolder(); p.put('primary:M/m.epub', 'livro m'); p.access.delete(TREE + encodeURIComponent('primary:L'));
    p.folders.truncated = true; p.folders.unreadable = 2;
    let partial = await p.service.scan(signal()); assert.deepEqual([partial.unavailable, names(partial.files), partial.truncated, partial.unreadable], [[TREE + encodeURIComponent('primary:L')], ['m.epub'], true, 2]);
    p.choose('primary:L'); await p.service.addFolder(); partial = await p.service.scan(signal());
    assert.equal(partial.unavailable.length, 0); assert.ok(byStatus(partial, 'library').includes('2.epub'), 'choosing it again restores everything');

    // Accounts: B sees no folder, file or book of A; the access is only given back when no account uses the folder.
    const [m] = partial.files.filter(file => file.name === 'm.epub'); await p.service.import([m], { signal: signal() });
    p.scope.set('B'); assert.deepEqual(await p.service.listFolders(), []); p.choose('primary:M'); await p.service.addFolder();
    assert.deepEqual((await p.service.scan(signal())).files.map(file => [file.name, file.status]), [['m.epub', 'new']]);
    const tree = TREE + encodeURIComponent('primary:M');
    await p.service.removeFolder(tree); assert.deepEqual(p.log.released, [], 'account A still uses it');
    p.scope.set('A'); assert.equal((await p.service.listFolders()).length, 2); await p.service.removeFolder(tree); assert.deepEqual(p.log.released, [tree]);
    assert.ok([...p.books.values()].some(book => book.fileSize === 'livro m'.length && !book.isDeleted), 'removing the folder keeps the book');
    // The account changes while a file is copied: nothing goes in, for either account.
    p.put('primary:L/9.epub', 'nove nove'); const [nine] = (await p.service.scan(signal())).files.filter(file => file.name === '9.epub'), count = p.books.size;
    p.folders.onCopy = async () => { p.scope.set('B'); p.scope.set('A'); };
    await assert.rejects(p.service.import([nine], { signal: signal() }), /conta mudou/); p.folders.onCopy = null;
    assert.equal(p.books.size, count); assert.equal(p.cache.size, 0);
    p.scope.set(null); await assert.rejects(p.service.listFolders(), /Entre na sua conta/);
    p.scope.set('A'); for (let i = 0; i < domain.MAX_DEVICE_FOLDERS; i++) { p.choose('primary:P' + i); await p.service.addFolder().catch(() => undefined); }
    assert.equal((await p.service.listFolders()).length, domain.MAX_DEVICE_FOLDERS); p.choose('primary:Extra'); await assert.rejects(p.service.addFolder(), /limite/); assert.ok(!p.access.has(TREE + encodeURIComponent('primary:Extra')), 'access that is not used is given back');
  }

  // --- The Android side asks for read access only, and the app has no broad storage permission ---
  const kotlin = fs.readFileSync('modules/aldus-folders/android/src/main/java/expo/modules/aldusfolders/AldusFoldersModule.kt', 'utf8');
  assert.doesNotMatch(kotlin, /WRITE_URI_PERMISSION|openOutputStream|deleteDocument|renameDocument|createDocument|\bLog\./);
  assert.doesNotMatch(fs.readFileSync('modules/aldus-folders/android/src/main/AndroidManifest.xml', 'utf8'), /uses-permission/);
  for (const manifest of ['app.json', 'app.config.js', 'app.config.ts'].filter(file => fs.existsSync(file))) assert.doesNotMatch(fs.readFileSync(manifest, 'utf8'), /MANAGE_EXTERNAL_STORAGE|READ_MEDIA_/);
  console.log('PASS books on the phone: folders, only the new ones on a rescan, renamed/moved/copied/converted files, other devices, equal files, removed and hidden, failures, stop, cancel, lost access, accounts and read-only access. Android, files and storage simulated.');
})().catch(error => { console.error(error); process.exitCode = 1; });
