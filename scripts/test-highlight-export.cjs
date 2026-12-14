// Export highlights and notes (30/11/2026, task 5 of 8): the three formats, the loading of the account's data and the file on each
// platform. Real rules; storage, share sheet and the Android "save as" screen are simulated. No real Readwise, Notion or Obsidian.
process.env.TZ = 'America/Sao_Paulo';
const assert = require('node:assert/strict'), fs = require('node:fs');
const { loader } = require('./library-test-utils.cjs');

const AT = Date.UTC(2026, 10, 30, 2, 5, 9); // 29/11/2026 23:05:09 in São Paulo: another day in UTC.
const highlight = (id, text, extra = {}) => {
  const { note = '', chapterTitle = 'Capítulo I', chapter = 0, start = 0, raw, ...rest } = extra;
  return { id, bookId: 'b', chapterId: `OEBPS/content.opf:${chapter}`, highlightedText: text, colorLabel: 'yellow', createdAt: AT,
    startCfi: raw ?? JSON.stringify({ format: 'kindle-study-highlight', version: 1, note, chapterTitle, anchor: { version: 1, kind: 'epub-text', chapterId: `OEBPS/content.opf:${chapter}`, start, end: start + text.length, quote: text, prefix: 'PREFIXO SECRETO', suffix: 'SUFIXO SECRETO', path: [0] } }), endCfi: '', ...rest };
};
const bookmark = (id, note, extra = {}) => {
  const { name = 'Meu marcador', chapterTitle = 'Capítulo II', page, ...rest } = extra;
  const anchor = page ? { version: 1, kind: 'pdf-page', sourcePage: page } : { version: 1, kind: 'epub-text', chapterId: 'c', start: 0, end: 5, quote: 'PRÉVIA', prefix: '', suffix: '', path: [0] };
  return { id, bookId: 'b', chapterId: 'c', textPreview: 'PRÉVIA DA PÁGINA', note, createdAt: AT, cfiPosition: JSON.stringify({ format: 'kindle-study-bookmark', version: 1, name, chapterTitle, anchor }), ...rest };
};
const BOOK = { id: 'b', title: 'Dom Casmurro', author: 'Machado de Assis' };

(async () => {
  const load = loader();
  const x = load('src/domain/study/highlightExport.ts'), { parseCsv } = load('src/domain/library/goodreadsImport.ts');
  const one = (highlights, bookmarks = [], book = BOOK) => x.exportedBook(book, highlights, bookmarks);
  const build = (books, format) => x.buildHighlightExport([].concat(books), format);

  // --- What goes in, and in which order ---
  const ordered = one([
    highlight('late', 'terceiro', { chapter: 10, start: 5 }), highlight('b2', 'segundo', { chapter: 2, start: 900 }), highlight('b1', 'primeiro', { chapter: 2, start: 100 }),
    highlight('old', 'antigo', { raw: 'epubcfi(/6/4)', chapterId: 'sem-numero', createdAt: 1, colorLabel: 'unknown' }), highlight('other', 'de outro livro', { bookId: 'z' }), highlight('blank', ' \n '),
    highlight('future', 'modo novo', { chapter: 11, raw: JSON.stringify({ format: 'kindle-study-highlight', version: 2, mode: 'audio', note: 'nota de uma versão mais nova', chapterTitle: 'Faixa 3' }) }),
  ]);
  assert.deepEqual(ordered.highlights.map(item => item.text), ['primeiro', 'segundo', 'terceiro', 'modo novo', 'antigo'], 'reading order (10 after 2), then what has no position');
  assert.equal(ordered.highlights[3].note, 'nota de uma versão mais nova', 'a note this version cannot place is never lost');
  assert.deepEqual(ordered.highlights[4], { text: 'antigo', note: '', chapter: '', color: '', createdAt: null }, 'nothing is made up');
  assert.deepEqual(one([], [bookmark('1', '  '), bookmark('2', null), bookmark('3', 'nota', { bookId: 'z' })]).bookmarkNotes, [], 'only notes the person wrote');
  assert.deepEqual(x.exportCounts([ordered, one([highlight('n', 'a', { note: 'b' })], [bookmark('1', 'c')])]), { books: 2, highlights: 6, notes: 2, bookmarkNotes: 1, sentences: 0 });

  // --- The chapter in one sentence (14/12/2026): comes from the notebook, in the order given, right after the author ---
  const phrases = [{ chapter: 'I. *Do título*', text: 'O narrador explica\n o apelido.' }, { chapter: '', text: '# Sem título' }, { chapter: 'III', text: '  ' }];
  const withPhrases = x.exportedBook(BOOK, [highlight('1', 'Trecho')], [], phrases);
  assert.deepEqual(withPhrases.sentences, [{ chapter: 'I. *Do título*', text: 'O narrador explica o apelido.' }, { chapter: '', text: '# Sem título' }]); assert.equal(x.exportCounts([withPhrases]).sentences, 2);
  assert.ok(build(withPhrases, 'markdown').startsWith('# Dom Casmurro\n\nAutor: Machado de Assis\n\n## Capítulos em uma frase\n\n**I. \\*Do título\\*:** O narrador explica o apelido.\n\n**Sem capítulo registrado:** \\# Sem título\n\n## Capítulo I\n'));
  assert.ok(build(withPhrases, 'text').startsWith('Dom Casmurro\nMachado de Assis\n\nCapítulos em uma frase\nI. *Do título*: O narrador explica o apelido.\nSem capítulo registrado: # Sem título\n\nCapítulo I\nTrecho\n'));
  assert.doesNotMatch(build(withPhrases, 'readwise'), /apelido/, 'a sentence is not a highlight'); assert.ok(!('sentences' in one([highlight('1', 'a')])), 'nothing changes without sentences');

  // --- Markdown ---
  const rich = one([
    highlight('1', 'Não é coração,\r\né “ação” — disse:\n"olá"', { note: 'Primeira linha\n- item\n# não é título', colorLabel: 'green' }),
    highlight('2', 'Outro', { start: 50, colorLabel: 'pink' }), highlight('3', 'Sem capítulo', { chapter: 3, chapterTitle: '' }),
  ], [bookmark('m', 'Voltar aqui', { page: 12 }), bookmark('m2', 'Outra', { name: 'Capítulo II', createdAt: 5 })]);
  assert.equal(build(rich, 'markdown'), [
    '# Dom Casmurro', 'Autor: Machado de Assis', '## Capítulo I',
    '> Não é coração,  \n> é “ação” — disse:  \n> "olá"', '**Nota:** Primeira linha  \n\\- item  \n\\# não é título', 'Cor: verde · 29/11/2026 23:05', '---',
    '> Outro', 'Cor: rosa · 29/11/2026 23:05', '---',
    '## Sem capítulo registrado', '> Sem capítulo', 'Cor: amarelo · 29/11/2026 23:05', '---',
    '## Notas dos marcadores', '**Capítulo II**', 'Outra', '---', '**Meu marcador · Página 12 do PDF**', 'Voltar aqui', '29/11/2026 23:05', '---',
  ].join('\n\n') + '\n');
  const escapes = { '# a': '\\# a', '- a': '\\- a', '+ a': '\\+ a', '---': '\\---', '1. a': '1\\. a', '12) a': '12\\) a', '1.5': '1.5', '2026.': '2026\\.', '> a': '\\> a', '    código': 'código', '[[nota]]': '\\[\\[nota\\]\\]', '==x==': '\\=\\=x\\=\\=', '=': '\\=', '%%x%%': '\\%\\%x\\%\\%', '100%': '100%', 'a = b': 'a = b',
    '$x$': '\\$x\\$', '*a* _b_ `c` ~~d~~ | <b>': '\\*a\\* \\_b\\_ \\`c\\` \\~\\~d\\~\\~ \\| \\<b\\>', '&copy; e &': '\\&copy; e &', 'fim ^abc': 'fim \\^abc', 'c:\\x': 'c:\\\\x', '— Olá, coração! “ação”': '— Olá, coração! “ação”', '![x](http://y)': '!\\[x\\](http://y)', '😀 e\u0301': '😀 e\u0301' };
  for (const [from, to] of Object.entries(escapes)) assert.equal(x.escapeMarkdown(from), to, from);
  assert.ok(build(one([highlight('1', 'verso um\n\nverso dois')]), 'markdown').includes('> verso um\n>\n> verso dois\n'), 'a blank line stays inside the quote');
  const many = build([rich, one([highlight('9', 'z')], [], { id: 'b', title: '# [Livro] *dois*', author: '' })], 'markdown');
  assert.ok(many.startsWith('# Grifos e notas\n\n## Dom Casmurro\n') && many.includes('\n### Capítulo I\n') && many.includes('\n## \\# \\[Livro\\] \\*dois\\*\n\n### Capítulo I\n'));

  // --- Plain text: the words exactly as they are ---
  assert.equal(build(one([highlight('1', '# "Olá",\n*coração*', { note: '=1+1' })], [bookmark('m', 'Voltar')]), 'text'),
    'Dom Casmurro\nMachado de Assis\n\nCapítulo I\n# "Olá",\n*coração*\nNota: =1+1\nCor: amarelo · 29/11/2026 23:05\n\nNotas dos marcadores\n\nMeu marcador · Capítulo II\nVoltar\n29/11/2026 23:05\n');

  // --- Readwise CSV ---
  const texts = ['Não é "coração", é ação', 'linha 1\nlinha 2\r\nlinha 3', '', 'a,b;c\td', '“aspas” — travessão 😀', "d'água"];
  const csv = build(one(texts.map((text, index) => highlight('h' + index, text, { start: index, note: index === 1 ? 'nota "com" aspas,\ne linha' : '' }))), 'readwise');
  const rows = parseCsv(csv);
  assert.ok(csv.startsWith('Highlight,Title,Author,Note,Location,Date\r\n"') && csv.endsWith('"\r\n') && !csv.includes('\ufeff'));
  assert.deepEqual(rows.slice(1).filter(row => row.length > 1).map(row => row[0]), texts.filter(Boolean).map(text => text.replace(/\r\n/g, '\n')), 'every text comes back exactly the same from a CSV reader');
  assert.deepEqual(rows[2], ['linha 1\nlinha 2\nlinha 3', 'Dom Casmurro', 'Machado de Assis', 'nota "com" aspas,\ne linha', '', '2026-11-30 02:05:09'], 'date in UTC, no made-up page');
  assert.equal(parseCsv(build(one([highlight('1', 'x', { createdAt: 0 })]), 'readwise'))[1][5], '', 'an unknown date stays empty');
  for (const note of ['.h1', '.favorito\ntexto', ' .c1', '... e depois?']) assert.ok(x.readwiseNote(note).startsWith('Nota: ') && x.readwiseNote(note).endsWith(note), note);
  assert.equal(x.readwiseNote('Fim. Começo'), 'Fim. Começo');
  // Nothing from a book runs as a formula in a spreadsheet; the words stay.
  for (const start of ['=HYPERLINK("http://x")', '+1', '-1+1', '@SUM(A1)', '- Olá, disse ele.']) {
    const back = parseCsv(`h\r\n${x.readwiseField(start)}\r\n`)[1][0];
    assert.doesNotMatch(back, /^[=+\-@\t\r]/, start); assert.equal(back.replace(/^\u2060/, '').replace(/^–/, '-'), start);
  }
  assert.equal(parseCsv(x.readwiseField('— Olá'))[0][0], '— Olá');
  const onlyMarkers = one([], [bookmark('m', 'nota')]); assert.equal(build(onlyMarkers, 'readwise'), 'Highlight,Title,Author,Note,Location,Date\r\n');
  const huge = one([highlight('1', 'a'.repeat(9000), { note: 'n'.repeat(20000) }), highlight('2', 'a'.repeat(8191), { start: 2 })]);
  assert.equal(x.longReadwiseTexts([huge]), 1); for (const format of ['markdown', 'readwise', 'text']) assert.ok(build(huge, format).includes('a'.repeat(9000)) && build(huge, format).includes('n'.repeat(20000)), 'nothing is cut: ' + format);

  // --- In every format: never the book, the text around the highlight, the bookmark preview or internal ids; no control characters ---
  for (const format of ['markdown', 'readwise', 'text']) {
    const out = build(one([highlight('segredo-id', 'ab\u0000\u0007c')], [bookmark('m', 'nota')]), format);
    assert.doesNotMatch(out, /SECRETO|PRÉVIA|segredo-id|content\.opf|epub-text|kindle-study|[\u0000-\u0008\u000e-\u001f]/, format); assert.ok(out.includes('abc'));
    assert.equal(build(rich, format), build(one([...[
      highlight('3', 'Sem capítulo', { chapter: 3, chapterTitle: '' }), highlight('2', 'Outro', { start: 50, colorLabel: 'pink' }),
      highlight('1', 'Não é coração,\r\né “ação” — disse:\n"olá"', { note: 'Primeira linha\n- item\n# não é título', colorLabel: 'green' })]],
    [bookmark('m', 'Voltar aqui', { page: 12 }), bookmark('m2', 'Outra', { name: 'Capítulo II', createdAt: 5 })]), format), 'the stored order does not matter: ' + format);
  }
  assert.equal(x.highlightExportName('Memórias Póstumas: “ação”/..\\x', 'markdown', AT), 'aldus-grifos-memorias-postumas-acao-x-2026-11-29.md');
  assert.deepEqual([x.highlightExportName(null, 'readwise', AT), x.highlightExportName('日本', 'text', AT)], ['aldus-grifos-todos-os-livros-2026-11-29.csv', 'aldus-grifos-livro-2026-11-29.txt']);
  assert.match(x.highlightExportName('a'.repeat(300), 'text', AT), /^aldus-grifos-a{60}-2026-11-29\.txt$/);

  // --- Account data: one book or all of them, with the titles of the Library ---
  {
    const marks = new Map(), seen = [], kv = new Map();
    const book = (id, extra = {}) => ({ id, title: id, author: 'Autor ' + id, fileName: id + '.epub', mimeType: 'application/epub+zip', isDeleted: false, ...extra });
    let books = [book('b-dois'), book('a'), book('vazio'), book('apagado', { isDeleted: true }), book('record-1', { kind: 'record' })], records = { a: { title: 'Título editado', author: 'Autor editado' } }, switchAt = null;
    const scoped = loader({
      '@/src/presentation/services/dependencies': { appDependencies: {
        bookRepository: { listActive: async () => books },
        highlightRepository: { listByBookId: async id => { seen.push(id); if (switchAt === id) account.set('B'); return id === 'vazio' ? [] : [highlight('h' + id, 'trecho ' + id, { bookId: id })]; } },
        bookmarkRepository: { listByBookId: async () => [] },
        get chapterRepository() { throw Error('the chapters of the book are never read'); },
      }, libraryOrganization: { list: async () => { if (!records) throw Error('broken'); return records; } } },
      '@/src/presentation/services/bookDisplay': { catalogBookFor: item => item.id === 'b-dois' ? { author: 'Autor do acervo' } : undefined, readableBookTitle: item => item.title.replace('-', ' ') },
      '@react-native-async-storage/async-storage': { getItem: async k => kv.get(k) ?? null, setItem: async () => undefined },
    });
    const { libraryAccountScope: account } = scoped('src/data/library/LibraryAccountScope.ts'); account.set('A');
    const { loadHighlightExport } = scoped('src/presentation/services/highlightExport.ts');
    const summary = list => list.map(item => [item.title, item.author, item.highlights[0].text]);
    assert.deepEqual(summary(await loadHighlightExport(null)), [['b dois', 'Autor do acervo', 'trecho b-dois'], ['Título editado', 'Autor editado', 'trecho a']]);
    assert.deepEqual(seen, ['b-dois', 'a', 'vazio'], 'removed books and books without a file are not read'); seen.length = 0;
    assert.deepEqual(summary(await loadHighlightExport('a')), [['Título editado', 'Autor editado', 'trecho a']]); assert.deepEqual(seen, ['a'], 'one book reads only that book');
    assert.deepEqual([await loadHighlightExport('vazio'), await loadHighlightExport('nao-existe')], [[], []]);
    const said = [{ chapter: 'I', text: 'Uma frase.' }];
    assert.deepEqual((await loadHighlightExport('a', undefined, said))[0].sentences, said); assert.equal((await loadHighlightExport('vazio', undefined, said))[0].highlights.length, 0, 'a book with only sentences can be exported');
    assert.ok((await loadHighlightExport(null, undefined, said)).every(item => !item.sentences), 'the sentences belong to one book'); assert.ok(!(await loadHighlightExport('a', new Set(['h:ha']), said))[0].sentences, 'a selection takes only what was chosen');
    records = null; assert.deepEqual(summary(await loadHighlightExport('a')), [['a', 'Autor a', 'trecho a']], 'a problem in the organization does not stop the notes from leaving'); records = {};
    switchAt = 'b-dois'; await assert.rejects(loadHighlightExport(null), /conta mudou/); account.set('A'); switchAt = null;
  }

  // --- Android: a real file, for sharing or saving where the person chooses ---
  {
    const files = new Map(), calls = []; let available = true, saved = true, fail = null;
    const native = { saveFile: async (source, name, mime) => { if (fail === 'save') throw Error('x'); calls.push(['save', name, mime, files.get(source)]); return saved; }, copyText: async (label, text) => { calls.push(['copy', label, text.length]); } };
    const make = module => loader({
      'react-native': { Share: { share: async () => ({ action: 'sharedAction' }), dismissedAction: 'dismissedAction' } },
      '@/modules/aldus-export/index': { __esModule: true, default: module },
      'expo-print': { printToFileAsync: async ({ html }) => { if (fail === 'print') throw Error('print'); files.set('file:///print/made.pdf', 'pdf:' + html.length); return { uri: 'file:///print/made.pdf' }; } },
      'expo-sharing': { isAvailableAsync: async () => available, shareAsync: async (uri, options) => { calls.push(['share', uri, options.mimeType, files.get(uri)]); } },
      'expo-file-system/legacy': { cacheDirectory: 'file:///cache/', makeDirectoryAsync: async () => undefined,
        writeAsStringAsync: async (uri, text, options) => { if (fail === 'write') throw Error('full'); assert.ok(['utf8', 'base64'].includes(options.encoding)); files.set(uri, options.encoding === 'base64' ? 'b64:' + text : text); },
        moveAsync: async ({ from, to }) => { files.set(to, files.get(from)); files.delete(from); },
        deleteAsync: async uri => { for (const key of [...files.keys()]) if (key.startsWith(uri)) files.delete(key); } },
    })('src/presentation/services/exportFile.native.ts');
    const android = make(native), long = 'ação '.repeat(100000);
    await android.shareTextFile('a.md', 'text/markdown', 'primeiro'); await android.shareTextFile('b.csv', 'text/csv', long);
    assert.deepEqual(calls.pop(), ['share', 'file:///cache/aldus-export/b.csv', 'text/csv', long], 'a long text goes as a file, whole'); assert.deepEqual([...files.keys()], ['file:///cache/aldus-export/b.csv'], 'the previous export is removed');
    assert.equal(await android.saveTextFile('c.txt', 'text/plain', 'coração'), 'saved'); assert.deepEqual(calls.pop(), ['save', 'c.txt', 'text/plain', 'coração']); assert.equal(files.size, 0);
    saved = false; assert.equal(await android.saveTextFile('c.txt', 'text/plain', 'x'), 'cancelled');
    fail = 'save'; await assert.rejects(android.saveTextFile('c.txt', 'text/plain', 'x'), /Escolha outro/); assert.equal(files.size, 0);
    fail = 'write'; await assert.rejects(android.shareTextFile('c.txt', 'text/plain', 'x'), /espaço livre/); fail = null;
    available = false; await assert.rejects(android.shareTextFile('c.txt', 'text/plain', 'x'), /Salvar em arquivo/);
    await android.copyText('abc'); assert.deepEqual(calls.pop(), ['copy', 'Grifos e notas', 3]); await assert.rejects(android.copyText('a'.repeat(200001)), /longo demais/);
    const old = make(null); await assert.rejects(old.saveTextFile('c', 'text/plain', 'x'), /Use Compartilhar/); await assert.rejects(old.copyText('x'), /Use Compartilhar/);
  }

  // Invisible characters in the source are written as codes: they are easy to lose and depend on how the file is read.
  for (const file of ['src/domain/study/highlightExport.ts', 'scripts/test-highlight-export.cjs']) assert.deepEqual([...fs.readFileSync(file, 'utf8')].map(c => c.codePointAt(0)).filter(n => n === 0x2060 || n === 0x200b || n === 0xfeff || (n >= 0x300 && n <= 0x36f)), [], file);

  // --- The Android module writes one document chosen by the person; free for every plan ---
  const kotlin = fs.readFileSync('modules/aldus-export/android/src/main/java/expo/modules/aldusexport/AldusExportModule.kt', 'utf8');
  assert.match(kotlin, /ACTION_CREATE_DOCUMENT/); assert.match(kotlin, /cacheDir\.canonicalPath/); assert.doesNotMatch(kotlin, /takePersistable|OPEN_DOCUMENT_TREE|\bLog\.|java\.net/);
  assert.doesNotMatch(fs.readFileSync('modules/aldus-export/android/src/main/AndroidManifest.xml', 'utf8'), /uses-permission/);
  for (const file of ['src/domain/study/highlightExport.ts', 'src/presentation/services/highlightExport.ts', 'src/presentation/components/HighlightExportModal.tsx']) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /canUse\(|useAuth|fetch\(|https?:\/\//, 'free, and nothing is sent: ' + file);
  console.log('PASS highlight export: Markdown, Readwise CSV (read back exactly) and text with accents, quotes and line breaks; reading order, old and newer highlights, marker notes; nothing made up, cut, run as a formula or taken from the book; one or all books of the account; Android file, save, copy and failures (simulated).');
})().catch(error => { console.error(error); process.exitCode = 1; });
