// New book formats (30/11/2026): TXT, FB2, DOCX, MOBI/AZW3 become a real EPUB and CBZ a real PDF before the import. Real converters and
// the app's own EPUB parser on generated books (book-format-fixtures.cjs); controlled files and image decoder. Refusals (DRM, CBR,
// DJVU, old Word), damaged files, cancellation, duplicates, Drive listing and downloads. Opening and saved position in the real reader
// are in test:formats:web. Not the Android file system, decoder or memory.
const assert = require('node:assert/strict');
const { PDFDocument, PDFName } = require('pdf-lib');
const { loadImage, createCanvas } = require('@napi-rs/canvas');
const JSZip = require('jszip');
const F = require('./book-format-fixtures.cjs');
const load = require('./community-test-loader.cjs')({ 'react-native': { Platform: { OS: 'web' } }, 'expo-file-system/legacy': {}, 'expo-file-system': {},
  '@/src/data/imports/LocalBookImportService': {}, 'expo-network': {}, '@/src/data/downloads/StorageValidator': { assertStorageAvailable: async () => {} } });
const B = load('src/domain/import/bookFormats.ts');
const { BookConversionService } = load('src/data/formats/BookConversionService.ts');
const { EpubParserService } = load('src/data/epub/EpubParserService.ts');
const { decodeText } = load('src/data/formats/bytes.ts');
const { comicPages, readPlainPng } = load('src/data/formats/comicPdf.ts');
const bytes = data => Uint8Array.from(data);
const plain = html => html.replace(/<(style|title)[\s\S]*?<\/\1>/g, '').replace(/<br\/>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ');

function service(extra = {}) {
  const log = { stored: [], removed: [], read: 0, heads: 0 };
  const toJpeg = async image => { const picture = await loadImage(Buffer.from(image)); const canvas = createCanvas(picture.width, picture.height); canvas.getContext('2d').drawImage(picture, 0, 0); return bytes(canvas.toBuffer('image/jpeg')); };
  const files = { maxBytes: 50e6, size: async f => f.data.length, head: async f => { log.heads++; return f.data.subarray(0, B.SIGNATURE_BYTES); }, bytes: async f => { log.read++; return f.data; },
    store: async (data, name, mimeType, directory) => { const file = { uri: 'converted:' + name, name, mimeType, size: data.length, data, directory }; log.stored.push(file); return file; }, remove: async f => { log.removed.push(f.name); }, toJpeg, ...extra };
  return { converter: new BookConversionService(files), log };
}
const run = (name, data, options = {}) => { const s = service(options.files); return s.converter.prepare({ uri: 'x', name, mimeType: options.mime ?? null, data: bytes(data) }, options.signal ?? new AbortController().signal, options.directory).then(result => ({ ...result, log: s.log })); };
const open = async (name, data, options) => { const result = await run(name, data, options); assert.equal(result.file.mimeType, 'application/epub+zip', name); return { ...await new EpubParserService().parse(result.file.data), file: result.file }; };
const refused = (name, data, message, options) => assert.rejects(run(name, data, options), error => error.name === 'BookFormatError' && message.test(error.message), `${name}: ${message}`);
const body = book => book.chapters.map(c => plain(c.html)).join('\n');

async function wellFormed(epub, label) {
  const zip = await JSZip.loadAsync(epub);
  assert.equal(Buffer.from(epub.subarray(30, 38)).toString(), 'mimetype', label + ': mimetype comes first');
  assert.equal(Buffer.from(epub.subarray(38, 58)).toString(), 'application/epub+zip', label + ': and is not compressed');
  for (const file of Object.values(zip.files).filter(f => /\.(xhtml|opf|xml)$/.test(f.name))) {
    const text = await file.async('string'), stack = [];
    for (const [, close, tag, self] of text.replace(/<\?[\s\S]*?\?>|<![^>]*>/g, '').matchAll(/<(\/?)([\w:-]+)(?:\s[^<>]*?)?(\/?)>/g)) { if (self) continue; if (close) assert.equal(stack.pop(), tag, `${label} ${file.name}`); else stack.push(tag); }
    assert.deepEqual(stack, [], `${label} ${file.name}`);
    assert.doesNotMatch(text, /<script|\son\w+=|&nbsp;/i);
    for (const [, src] of text.matchAll(/<img src="\.\.\/([^"]+)"/g)) assert.ok(zip.file('OEBPS/' + src), `${label}: image ${src} exists`);
  }
}

async function names() {
  const { convertibleFromName: of } = B;
  assert.deepEqual(['a.TXT', 'a.cbz', 'a.mobi', 'a.azw', 'a.azw3', 'a.prc', 'a.fb2', 'a.fb2.zip', 'a.docx', 'a.epub', 'a.pdf', 'a.zip', 'a.cbr', 'a.djvu', 'txt'].map(of),
    ['txt', 'cbz', 'mobi', 'mobi', 'mobi', 'mobi', 'fb2', 'fb2', 'docx', null, null, null, null, null, null]);
  assert.equal(B.storedFormat('cbz'), 'pdf'); assert.equal(B.storedFormat('mobi'), 'epub');
  assert.deepEqual(['Livro.azw3', 'Livro.fb2.zip', 'Livro.epub ', 'Dr. Jekyll'].map(B.stripBookExtension), ['Livro', 'Livro', 'Livro', 'Dr. Jekyll']);
  assert.equal(B.originalFormatLabel('x.fb2.zip'), 'FB2'); assert.equal(B.originalFormatLabel('x.azw3'), 'AZW3'); assert.equal(B.originalFormatLabel('x.epub'), null);
  for (const type of ['application/epub+zip', 'application/pdf', 'text/plain', 'application/x-mobipocket-ebook', 'application/octet-stream']) assert.ok(B.PICKER_MIME_TYPES.includes(type), type);
  for (const ext of ['.epub', '.pdf', '.txt', '.cbz', '.mobi', '.azw3', '.fb2', '.docx']) assert.ok(B.PICKER_EXTENSIONS.includes(ext), ext);
}

async function unchanged() {
  // EPUB and PDF never reach the converter: not even their first bytes are read.
  for (const [name, mime] of [['a.epub', null], ['a.PDF', null], ['x', 'application/pdf'], ['x', 'application/epub+zip']]) { const r = await run(name, Buffer.from('anything'), { mime }); assert.equal(r.converted, false); assert.equal(r.log.heads + r.log.read, 0, name); }
  assert.equal((await run('sem-nome', Buffer.from('%PDF-1.4 x'))).converted, false); assert.equal((await run('foto.jpg', F.image(5, 5, '#000'))).converted, false);
  assert.equal((await run('Livro recebido', Buffer.from('x'), { files: { head: async () => null } })).converted, false, '"Open with" keeps the existing path');
  const epub = (await run('a.txt', Buffer.from(F.txt()))).file.data, again = await run('sem-extensao', epub);
  assert.equal(again.converted, false, 'an EPUB without extension is recognised by its content');
}

async function txt() {
  const book = await open('Memórias_Póstumas.txt', Buffer.from(F.txt()));
  assert.equal(book.title, 'Memórias Póstumas'); assert.deepEqual(book.chapters.map(c => c.title), ['Memórias Póstumas', 'CAPÍTULO 1 - Óbito do autor', 'CAPÍTULO 2 - O emplasto', 'CAPÍTULO 3 - Genealogia']);
  assert.equal((body(book).match(/Parágrafo/g) ?? []).length, 72); await wellFormed(book.file.data, 'txt');
  const old = await open('antigo.txt', F.wrappedTxt()), text = body(old);
  assert.deepEqual(old.chapters.map(c => c.title), ['antigo', 'Capítulo I', 'Epílogo']);
  assert.match(text, /— “travessão”, aspas… e €\./, 'Windows-1252'); assert.ok(text.includes(F.CHAPTERS[0].paragraphs[0]), 'wrapped lines are joined'); assert.match(text, /Verso curto um\nVerso curto dois/, 'verses keep their lines');
  assert.equal((await open('x.txt', Buffer.from('Só um parágrafo, sem capítulo.'))).chapters.length, 1);
  const mixed = await open('x.txt', Buffer.from('Linha curta.\nOutra linha bem mais comprida, que passa com folga dos sessenta caracteres do limite.\nFim.'));
  assert.equal((mixed.chapters[0].html.match(/<p>/g) ?? []).length, 3, 'one paragraph per line is not merged');
  assert.equal((await open('x.txt', Buffer.from('a < b & c\u0007 <script>alert(1)</script>'))).chapters[0].html.includes('<script'), false);
  for (const [label, data] of [['utf-8 BOM', Buffer.from('﻿ação')], ['utf-16le BOM', Buffer.from('﻿ação', 'utf16le')], ['utf-16le', Buffer.from('uma ação', 'utf16le')], ['utf-16be', Buffer.from('uma ação', 'utf16le').swap16()], ['latin1', Buffer.from('ação', 'latin1')]]) assert.match(decodeText(bytes(data)), /ação$/, label);
  for (const label of ['windows-1251', 'windows-1252']) { const all = Uint8Array.from({ length: 256 }, (_, i) => i); assert.equal(decodeText(all, label), new TextDecoder(label).decode(all), label + ' table'); }
  await refused('vazio.txt', Buffer.from(''), /vazio/); await refused('x.txt', Buffer.from(' \n\n '), /Não há texto/);
  assert.equal((await run('notas', Buffer.from('Texto'), { mime: 'text/plain' })).converted, true, 'plain text by type');
}

async function fb2() {
  for (const [name, data] of [['livro.fb2', F.fb2()], ['livro.fb2.zip', await F.fb2Zip()], ['livro.zip', await F.fb2Zip()], ['sem-nome', F.fb2()]]) {
    const book = await open(name, data), text = body(book);
    assert.equal(book.title, F.TITLE, name); assert.equal(book.author, F.AUTHOR); assert.ok(book.coverImagePath?.startsWith('data:image/png'), 'cover');
    assert.deepEqual(book.chapters.map(c => c.title), ['Parte única', 'Capítulo 1Óbito do autor', 'Capítulo 2O emplasto', 'Capítulo 3Genealogia', 'Notas', '1']);
    assert.match(text, /Brás & Cubas/); assert.match(text, /Primeiro verso\nSegundo verso/); assert.match(text, /Texto da nota/); assert.equal((text.match(/Parágrafo/g) ?? []).length, 72);
    assert.match(book.chapters[1].html, /<em>ênfase<\/em>.*<strong>negrito<\/strong>/); assert.match(book.chapters[1].html, /src="data:image\/png/); assert.match(book.chapters[1].html, /href="#epub-chapter-3"/, 'link to another chapter'); assert.match(book.chapters[1].html, /href="#epub-chapter-5"><sup>1/, 'note link');
    await wellFormed(book.file.data, name);
  }
  const russian = await open('книга.fb2', F.fb2({ encoding: 'windows-1251' })); assert.equal(russian.title, 'Книга'); assert.match(body(russian), /Мороз и солнце; день чудесный! Ёлка №1\./);
  await refused('x.fb2', Buffer.from('nada aqui'), /não é um FB2/);
}

async function docx() {
  const book = await open('livro.docx', await F.docx()), html = book.chapters.map(c => c.html).join(''), text = body(book);
  assert.equal(book.title, F.TITLE); assert.equal(book.author, F.AUTHOR);
  assert.deepEqual(book.chapters.map(c => c.title), [F.TITLE, 'Capítulo 1: Óbito do autor', 'Capítulo 2: O emplasto', 'Capítulo 3: Genealogia', 'Notas']);
  assert.match(html, /<h2>Seção<\/h2>/, 'style based on heading 2'); assert.match(html, /<strong>negrito<\/strong> e <em>itálico<\/em> sem<sup><a/);
  assert.match(html, /<ol start="1"><li>Primeiro<\/li>\s*<li>Segundo<\/li>\s*<\/ol><ul><li>Marcador<\/li>\s*<\/ul><table>/); assert.match(html, /<td colspan="2"><p>Célula larga<\/p><\/td>/);
  assert.match(html, /<a href="https:\/\/example.org\/">site<\/a> inserido/); assert.doesNotMatch(text, /apagado|oculto|duplicado|separador/); assert.match(html, /<img src="data:image\/png/);
  assert.match(text, /1\. Texto da nota de rodapé\./); assert.equal((text.match(/Parágrafo/g) ?? []).length, 72); await wellFormed(book.file.data, 'docx');
  assert.equal((await run('sem-extensao', await F.docx())).converted, true);
  await refused('x.docx', Buffer.from('d0cf11e0a1b11ae1'.padEnd(200, '0'), 'hex'), /\.doc antigo/); await refused('x.docx', Buffer.from('texto'), /não é um DOCX/);
}

async function mobi() {
  const variants = { palmdoc: {}, none: { compression: 1 }, huff: { compression: 17480 }, trailing: { flags: 3 }, cp1252: { encoding: 1252 }, 'cp1252 trailing plain': { encoding: 1252, compression: 1, flags: 3 } };
  for (const [label, options] of Object.entries(variants)) {
    const book = await open('livro.mobi', F.mobi(options)), text = body(book), html = book.chapters.map(c => c.html).join('');
    assert.equal(book.title, F.TITLE, label); assert.equal(book.author, F.AUTHOR); assert.ok(book.coverImagePath?.startsWith('data:image/jpeg'), label + ': cover');
    assert.deepEqual(book.chapters.map(c => c.title), ['Capítulo 1', 'Capítulo 1: Óbito do autor', 'Capítulo 2: O emplasto', 'Capítulo 3: Genealogia'], label);
    for (const c of F.CHAPTERS) for (const p of c.paragraphs) assert.ok(text.includes(p), `${label}: ${p.slice(0, 20)}`);
    assert.match(html, /href="#epub-chapter-3"/, label + ': filepos link reaches its chapter'); assert.match(html, /<img src="data:image\/png/); assert.doesNotMatch(html, /alert\(1\)|�/);
    await wellFormed(book.file.data, label);
  }
  for (const [label, data] of [['azw3', F.azw3()], ['combined', F.combined()]]) {
    const book = await open(`livro.${label === 'azw3' ? 'azw3' : 'mobi'}`, data), text = body(book), html = book.chapters.map(c => c.html).join('');
    assert.equal(book.title, label === 'azw3' ? 'Memórias Póstumas &amp; Cia'.replace('&amp;', '&') : 'Memórias Póstumas & Cia'); assert.deepEqual(book.chapters.map(c => c.title), F.CHAPTERS.map((c, i) => `Capítulo ${i + 1}: ${c.title}`), label);
    const order = [...text.matchAll(/Parágrafo (\d+\.\d+)/g)].map(m => m[1]); assert.deepEqual(order, F.CHAPTERS.flatMap((c, i) => c.paragraphs.map((_, n) => `${i + 1}.${n + 1}`)), label + ': fragments in place and in order');
    assert.match(html, /href="#epub-chapter-2"/, 'position link'); assert.match(html, /<img src="data:image\/png[^>]*alt="Retrato"/, label + ': image'); assert.match(html, /text-indent:1em/); assert.doesNotMatch(html, /kindle:|font-face|versão antiga/i);
    assert.ok(book.coverImagePath, label + ': cover'); await wellFormed(book.file.data, label);
  }
  assert.match(body(await open('x.mobi', F.combined({ breakNew: true }))), /Texto da versão antiga/, 'a damaged KF8 part falls back to the old one');
  const oldest = body(await open('x.prc', F.oldestMobi())); assert.ok(oldest.includes(F.OPENING)); assert.doesNotMatch(oldest, /Escondido|<h1/);
  assert.ok(body(await open('x.prc', F.oldestMobi({ html: false }))).includes('Segundo parágrafo'));
}

async function comic() {
  assert.deepEqual(comicPages(['b/10.jpg', 'b/9.jpg', 'a/2.PNG', 'a/10.png', 'a/1b.webp', 'a/1.gif', '__MACOSX/a/1.jpg', 'a/._1.jpg', 'x.txt']), ['a/1.gif', 'a/1b.webp', 'a/2.PNG', 'a/10.png', 'b/9.jpg', 'b/10.jpg']);
  const result = await run('HQ 01.cbz', await F.cbz());
  assert.equal(result.file.mimeType, 'application/pdf'); assert.equal(result.file.name, 'HQ 01.pdf');
  const pdf = await PDFDocument.load(result.file.data, { updateMetadata: false }); assert.equal(pdf.getPageCount(), 4); assert.equal(pdf.getTitle(), 'HQ 01');
  assert.deepEqual(pdf.getPages().map(p => { const { width, height } = p.getSize(); return [Math.round(width), Math.round(height)]; }), [[667, 1000], [1000, 667], [667, 1000], [667, 1000]], 'natural order and proportions');
  const filters = pdf.getPages().map(p => { const objects = p.node.Resources().lookup(PDFName.of('XObject')); return String(objects.lookup(objects.keys()[0]).dict.get(PDFName.of('Filter'))); });
  assert.deepEqual(filters.map((f, i) => i === 0 || i === 2 ? f : '-'), ['/DCTDecode', '-', '/DCTDecode', '-'], 'JPEG kept as it is; WebP becomes JPEG');
  assert.equal((await run('x', await F.cbz({ webp: false }))).file.mimeType, 'application/pdf', 'a ZIP with pictures only is a comic (covers a CBR that is really a ZIP)');
  await refused('x.cbz', await F.cbz(), /página 2 .*pagina2\.jpg/, { files: { toJpeg: async () => null } });
  const empty = new JSZip(); empty.file('leia.txt', 'x'); await refused('x.cbz', await empty.generateAsync({ type: 'nodebuffer' }), /não tem imagens/);
  const bad = new JSZip(); bad.file('1.jpg', 'not an image'); await refused('x.cbz', await bad.generateAsync({ type: 'nodebuffer' }), /página 1 /);
  assert.equal(readPlainPng(bytes(F.image(4, 4, '#123456'))), null, 'canvas PNGs have alpha: they use the platform decoder');
  // A damaged PNG made pdf-lib's decoder loop forever (found by the damaged-file run below): it must never be used.
  assert.doesNotMatch(require('node:fs').readFileSync('src/data/formats/comicPdf.ts', 'utf8'), /embedPng/);
  for (const [color, bits, palette] of [[2, 8], [0, 8], [0, 1], [3, 8, true], [3, 4, true]]) {
    const png = F.plainPng(6, 4, color, bits), read = readPlainPng(bytes(png));
    assert.ok(read, `plain PNG ${color}/${bits}`); assert.deepEqual([read.width, read.height, read.color, read.bits, read.palette.length > 0], [6, 4, color, bits, !!palette]);
    const zip = new JSZip(); zip.file('1.png', png);
    const page = await PDFDocument.load((await run('x.cbz', await zip.generateAsync({ type: 'nodebuffer' }), { files: { toJpeg: () => { throw Error('not needed'); } } })).file.data);
    assert.equal(page.getPageCount(), 1, 'a plain PNG goes in without being decoded');
  }
}

async function refusals() {
  await refused('x.mobi', F.mobi({ drm: 2 }), /DRM/); await refused('x.azw', F.mobi({ drm: 1 }), /DRM/); await refused('x.prc', F.oldestMobi({ drm: 1 }), /DRM/);
  for (const head of ['TPZ0xxxx', 'êDRMION', 'CONT\u0002\u0000']) await refused('x.azw', Buffer.from(head.padEnd(90, '.'), 'latin1'), /DRM/);
  await refused('x.cbr', Buffer.from('Rar!\u001a\u0007\u0000'.padEnd(90), 'latin1'), /CBR/); await refused('x.cbz', Buffer.from('Rar!\u001a\u0007\u0000'.padEnd(90), 'latin1'), /CBR/); await refused('x.djvu', Buffer.from('AT&TFORM'.padEnd(90)), /DJVU/);
  await refused('x.mobi', Buffer.from('não sou um mobi'.repeat(9)), /não é um MOBI ou AZW3/);
  await refused('x.txt', Buffer.alloc(60), /limite de 0 MB/, { files: { maxBytes: 10 } });
  // Damaged files: a clear message or a readable book, never a technical error or an endless loop.
  const samples = { 'a.mobi': F.mobi(), 'b.mobi': F.mobi({ compression: 17480 }), 'a.azw3': F.azw3(), 'c.mobi': F.combined(), 'a.fb2': F.fb2(), 'a.docx': await F.docx(), 'a.cbz': await F.cbz() };
  let seed = 7, readable = 0, refusedCount = 0; const random = n => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % n;
  for (const [name, data] of Object.entries(samples)) for (let i = 0; i < 24; i++) {
    let damaged = Buffer.from(data);
    if (i % 2) damaged = damaged.subarray(0, 100 + random(damaged.length - 100)); else for (let k = 0; k < 12; k++) damaged[70 + random(Math.min(damaged.length, 9000) - 70)] = random(256);
    const started = Date.now();
    try { await run(name, damaged); readable++; } catch (error) { assert.equal(error.name, 'BookFormatError', `${name} #${i}: ${error.stack}`); refusedCount++; }
    assert.ok(Date.now() - started < 8000, `${name} #${i} took too long`);
  }
  assert.ok(readable > 10 && refusedCount > 10, `both outcomes exercised: ${readable}/${refusedCount}`);
}

async function lifecycle() {
  for (const [name, data] of [['a.txt', Buffer.from(F.txt())], ['a.fb2', F.fb2()], ['a.docx', await F.docx()], ['a.mobi', F.mobi()], ['a.azw3', F.azw3()], ['a.cbz', await F.cbz()]]) {
    const first = await run(name, data); await new Promise(r => setTimeout(r, 5)); const second = await run(name, data);
    assert.ok(Buffer.from(first.file.data).equals(Buffer.from(second.file.data)), name + ': always the same result, so duplicates are still found');
    await first.dispose(); assert.deepEqual(first.log.removed, [first.file.name], name + ': temporary copy removed');
    const stop = new AbortController(); stop.abort(); await assert.rejects(run(name, data, { signal: stop.signal }), { name: 'AbortError' });
  }
  const stop = new AbortController(), s = service({ bytes: async f => { stop.abort(); return f.data; } });
  await assert.rejects(s.converter.prepare({ uri: 'x', name: 'a.mobi', data: bytes(F.mobi()) }, stop.signal), { name: 'AbortError' }); assert.equal(s.log.stored.length, 0, 'cancelling leaves nothing behind');
  const late = new AbortController(), t = service(), store = t.converter.files.store; t.converter.files.store = async (...args) => { const file = await store(...args); late.abort(); return file; };
  await assert.rejects(t.converter.prepare({ uri: 'x', name: 'a.txt', data: bytes(Buffer.from('Oi')) }, late.signal), { name: 'AbortError' }); assert.deepEqual(t.log.removed, ['a.epub'], 'cancelled while saving: the copy is removed');
  assert.equal((await run('Livro.fb2.zip', await F.fb2Zip(), { directory: 'books/' })).file.directory, 'books/'); assert.equal((await run('Livro.fb2.zip', await F.fb2Zip())).file.name, 'Livro.epub');
}

async function downloads() {
  const { DownloadManager } = load('src/data/downloads/DownloadManager.ts');
  const imports = [], importer = kind => ({ importFromUri: async (uri, name, a, b) => { const blob = kind === 'epub' ? a : b; imports.push([kind, name, blob?.type]); return { id: kind, filePath: uri }; } });
  const disposed = []; let calls = 0, fail = null;
  const converter = { prepare: async file => { calls++; if (fail) throw fail; const comic = /cbz$/.test(file.name); return { converted: true, dispose: async () => disposed.push(file.name), file: { uri: 'blob:c', name: comic ? 'a.pdf' : 'a.epub', mimeType: comic ? 'application/pdf' : 'application/epub+zip', file: new Blob(['x'], { type: comic ? 'application/pdf' : 'application/epub+zip' }) } }; } };
  const manager = new DownloadManager(importer('epub'), {}, importer('pdf'), undefined, converter), realFetch = global.fetch;
  global.fetch = async () => new Response('content');
  const job = (fileName, format) => ({ id: fileName, url: 'https://example.org/f', fileName, format, status: 'queued', progress: 0, localUri: null, error: null, attempts: 0 });
  try {
    for (const [name, format] of [['a.epub', 'epub'], ['a.pdf', 'pdf'], ['a.mobi', 'epub'], ['a.cbz', 'pdf']]) await manager.download(job(name, format), () => {});
    assert.deepEqual(imports, [['epub', 'a.epub', 'application/epub+zip'], ['pdf', 'a.pdf', 'application/pdf'], ['epub', 'a.epub', 'application/epub+zip'], ['pdf', 'a.pdf', 'application/pdf']]);
    assert.equal(calls, 2, 'EPUB and PDF downloads skip the converter'); assert.deepEqual(disposed, ['a.mobi', 'a.cbz']);
    fail = new B.BookFormatError(B.DRM_MESSAGE); let last; await assert.rejects(manager.download(job('b.azw3', 'epub'), update => { last = update; })); assert.equal(last.status, 'failed'); assert.equal(last.error, B.DRM_MESSAGE, 'the DRM notice reaches the person');
  } finally { global.fetch = realFetch; }
}

// Revisão de 02/12/2026 (pedido do dono: todos os formatos importam certo, leitura fácil, espaços e símbolos corretos).
// A mesma frase difícil passa por cada formato e codificação; o texto que sai tem de ser igual ao que entrou.
const SYMBOLS = 'Ação, coração, pão, avô, à, ü, Ç — “aspas” ‘simples’ «latinas» – meio… 1º 2ª 30°C § 5 © ® ™ € £ ½ ± × ÷ ≤ ≥ ≠ ∞ √ π α β γ x² H₂O → • Ñ ß Œ ø 📚 é & <tag> 100%';
const LATIN = 'Ação, coração, pão, avô, à, ü, Ç — “aspas” ‘simples’ «latinas» – meio… 1º 2ª 30°C § 5 © ® ™ € £ ½ ± × ÷ Ñ ß Œ ø é & 100%';
const NBSP = 'Sr. Silva e 10 km';
const CP1252 = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, '™': 0x99, 'Œ': 0x8c };
const to1252 = s => Buffer.from([...s].map(c => CP1252[c] ?? c.charCodeAt(0)));
const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Texto como a pessoa lê: entidades resolvidas, espaços em sequência viram um (o espaço fixo continua fixo).
const reading = html => html.replace(/<(style|title)[\s\S]*?<\/\1>/g, '').replace(/<br\s*\/?>|<\/(?:p|h\d|li|div)>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/[ \t\r\n]+/g, ' ');
const readAll = book => book.chapters.map(c => reading(c.html)).join(' ');
const has = (text, wanted, label) => assert.ok(text.includes(wanted), `${label}: falta ${JSON.stringify(wanted)}\n${text.slice(0, 400)}`);

async function typography() {
  // TXT em todas as codificações comuns, inclusive UTF-16 sem marca.
  const story = ['Capítulo 1', '', SYMBOLS, '', NBSP, '', '* * *', '', 'Depois da quebra de cena.'].join('\n');
  for (const [how, data] of [['utf8', Buffer.from(story)], ['bom', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(story)])], ['utf16', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(story, 'utf16le')])], ['utf16 sem marca', Buffer.from(story, 'utf16le')]]) {
    const text = readAll(await open('a.txt', data)); for (const wanted of [SYMBOLS, NBSP, '* * *']) has(text, wanted, 'TXT ' + how);
  }
  has(readAll(await open('a.txt', to1252(`Capítulo 1\n\n${LATIN}`))), LATIN, 'TXT Windows-1252');
  // Um byte solto num UTF-8 não estraga os acentos do livro inteiro; ele mesmo é lido como Windows-1252.
  const good = Buffer.from(`Capítulo 1\n\nCaf`), rest = Buffer.from(` solto.\n\n${SYMBOLS}\n\nSegundo parágrafo com ação.`);
  const broken = readAll(await open('a.txt', Buffer.concat([good, Buffer.from([0xe9]), rest])));
  for (const wanted of ['Café solto.', 'Segundo parágrafo com ação.', '“aspas”', '📚']) has(broken, wanted, 'TXT com byte solto');
  assert.ok(!/Ã|â€|�/.test(broken), broken.slice(0, 120));
  // Windows-1252 de verdade continua Windows-1252, mesmo com um par de letras que por acaso forma UTF-8 ("Ã©" são os bytes de "é").
  const old = 'Coração — “ok”… Ã© ' + 'çãõ'.repeat(10);
  assert.equal(decodeText(Uint8Array.from(to1252(old))), old, 'Windows-1252 de verdade continua Windows-1252');
  // Largura fixa: palavra partida no fim da linha volta inteira; composta mantém o hífen; "--" vira travessão; _itálico_.
  const lines = ['Capítulo 1', '', 'Era uma vez um homem que vivia numa casa muito antiga, cheia de corre-', 'dores escuros e de janelas que davam para um quintal sem fim -- e ali', 'ele esperava, com paciência, a chegada da primavera e das ando-', 'rinhas que voltavam todos os anos para o _mesmo_ beiral da casa velha.', '',
    'Terceiro parágrafo que também ocupa duas linhas inteiras de texto bem', 'comprido e termina com uma palavra composta: guarda-', 'chuva, bem-te-vi e disse-', 'lhe que o traço ---- e o x--y ficavam como estavam ali no texto antigo.'];
  const plainWrapped = readAll(await open('a.txt', Buffer.from(lines.join('\r\n'))));
  for (const wanted of ['corre-dores escuros', 'sem fim — e ali', 'guarda-chuva, bem-te-vi e disse-lhe', 'traço ---- e o x—y']) has(plainWrapped, wanted, 'TXT largura fixa');
  const proved = await open('a.txt', Buffer.from([...lines, '', 'Os corredores eram longos e frios, e as andorinhas voltavam sempre na mesma', 'época do ano para o beiral; a autoestima dele, ou a auto-estima, como diziam, a', 'mesma de sempre, e a sua auto-', 'estima crescia a cada primavera que passava naquela casa velha de tanto tempo.'].join('\r\n')));
  // Escrita das duas formas no livro: o hífen fica, porque não dá para saber que ele era só da quebra.
  for (const wanted of ['cheia de corredores escuros', 'das andorinhas que', 'guarda-chuva', 'a sua auto-estima crescia']) has(readAll(proved), wanted, 'TXT com a palavra inteira no livro');
  assert.match(proved.chapters.map(c => c.html).join(''), /para o <em>mesmo<\/em> beiral/);
  const italic = (await open('a.txt', Buffer.from('Capítulo 1\n\nEle leu _Dom Casmurro_, e a variável nome_do_arquivo_ e o _ solto ficaram.'))).chapters.map(c => c.html).join('');
  assert.match(italic, /leu <em>Dom Casmurro<\/em>, e a variável nome_do_arquivo_ e o _ solto/);
  has(readAll(await open('a.txt', Buffer.from('Capítulo 1\r\rLinha um\tcom tab.\r\rLinha dois.'))), 'Linha um com tab. Linha dois.', 'TXT do Mac antigo');

  // FB2 em UTF-8 e Windows-1252, com entidades, linha vazia e subtítulo de cena.
  const fb2 = (para, encoding = 'utf-8') => `<?xml version="1.0" encoding="${encoding}"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><description><title-info><book-title>T</book-title><lang>pt</lang></title-info></description><body><section><title><p>Capítulo 1</p></title>${para}<empty-line/><p>Depois.</p><subtitle>* * *</subtitle><p>Fim.</p></section></body></FictionBook>`;
  const fb2Text = readAll(await open('a.fb2', Buffer.from(fb2(`<p>${xml(SYMBOLS)}</p><p>${NBSP}</p><p>Entidade&#160;fixa e travessão&#8212;numérico.</p>`))));
  for (const wanted of [SYMBOLS, NBSP, 'Entidade fixa e travessão—numérico.', '* * *']) has(fb2Text, wanted, 'FB2');
  has(readAll(await open('a.fb2', to1252(fb2(`<p>${xml(LATIN)}</p>`, 'windows-1252')))), LATIN, 'FB2 Windows-1252');

  // DOCX: símbolos de fonte, tabulação, hífen opcional, maiúsculas do Word, quebra de cena e listas com letras.
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const word = async (paras, numbering = '') => { const zip = new JSZip(); zip.file('[Content_Types].xml', '<Types/>'); zip.file('word/document.xml', `<w:document ${ns}><w:body>${paras}</w:body></w:document>`);
    zip.file('word/styles.xml', `<w:styles ${ns}><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>`); if (numbering) zip.file('word/numbering.xml', `<w:numbering ${ns}>${numbering}</w:numbering>`); return zip.generateAsync({ type: 'nodebuffer' }); };
  const r = (t, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`, sym = (font, char) => `<w:r><w:sym w:font="${font}" w:char="${char}"/></w:r>`;
  const p = (inner, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`, heading = p(r('Capítulo 1'), '<w:pStyle w:val="H1"/>');
  const item = text => p(r(text), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
  const docxBook = await open('a.docx', await word(heading + p(r(SYMBOLS)) + p(r(NBSP)) + p(r('Nome:') + '<w:r><w:tab/></w:r>' + r('valor')) + p(r('ante') + '<w:r><w:softHyphen/></w:r>' + r('ontem') + r(' e bem') + '<w:r><w:noBreakHyphen/></w:r>' + r('vindo')) +
    p(r('Gregos ') + sym('Symbol', 'F061') + sym('Symbol', 'F057') + sym('Symbol', 'F0B3') + sym('Symbol', 'F0D6') + r(', marcas ') + sym('Wingdings', 'F0FC') + sym('Wingdings', 'F0E0') + r(' e ') + sym('Times New Roman', '00A7') + r(' fim')) +
    p(r('Antes da cena.')) + p('') + p('') + p(r('Depois da cena.')) + p(r('título em caixa alta', '<w:caps/>')) + item('Item a') + item('Item b') + p(r('Um.')) + p(r('Dois.')) + p(r('Três.')),
    '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'));
  const docxText = readAll(docxBook), docxHtml = docxBook.chapters.map(c => c.html).join('').replace(/[ \t\r\n]+/g, '');
  for (const wanted of [SYMBOLS, NBSP, 'Nome: valor', 'anteontem e bem-vindo', 'Gregos αΩ≥√, marcas ✓ e § fim', 'TÍTULO EM CAIXA ALTA']) has(docxText, wanted, 'DOCX');
  assert.match(docxHtml, /Antesdacena\.<\/p><p>(?:&#160;| )<\/p><p>Depois/, 'duas linhas vazias viram uma quebra de cena'); assert.match(docxHtml, /<olstart="1"type="a">/);
  // Linha vazia depois de cada parágrafo é só o jeito de espaçar: nenhuma vira quebra.
  const spaced = (await open('b.docx', await word(heading + ['Um.', 'Dois.', 'Três.', 'Quatro.'].map(x => p(r(x)) + p('')).join('')))).chapters.map(c => c.html).join('');
  assert.doesNotMatch(spaced, /&#160;| /);

  // MOBI antigo em UTF-8 e Windows-1252: entidades, espaço fixo, parágrafo sem fechar e quebra de linha.
  const mobiPage = text => `<html><body><h2>Capítulo 1</h2><p>${text}</p><p>Sr.&nbsp;Silva e 10&#160;km</p><p>Entidades: &mdash; &ldquo;x&rdquo; &hellip; &eacute; &#8364; &#x2122;</p><p>Sem fechar<p>Outro parágrafo<br>com quebra</p></body></html>`;
  for (const [encoding, text] of [[65001, SYMBOLS], [1252, LATIN]]) {
    const read = readAll(await open('a.mobi', F.mobiHtml(mobiPage(xml(text)), { encoding })));
    for (const wanted of [text, NBSP, 'Entidades: — “x” … é € ™', 'Sem fechar Outro parágrafo com quebra']) has(read, wanted, 'MOBI ' + encoding);
  }
}

(async () => {
  await names(); await unchanged(); await txt(); await fb2(); await docx(); await mobi(); await comic(); await refusals(); await lifecycle(); await downloads(); await typography();
  console.log('PASS book formats: same text in and out for every format and encoding (accents, quotes, dashes, symbols, fixed spaces, stray bytes, line-end hyphens, Word symbols, caps, scene breaks, lettered lists); TXT (encodings, wrapped lines, verses), FB2 (zip, Windows-1251, notes, links, images), DOCX (styles, lists, tables, notes, images), MOBI (three compressions, trailing data, links, images, cover), AZW3 and combined files, CBZ to PDF (order, WebP); well-formed deterministic EPUB; DRM/CBR/DJVU/.doc refusals; 168 damaged files; cancellation and cleanup; EPUB/PDF untouched; downloads.');
})().catch(error => { console.error(error); process.exitCode = 1; });
