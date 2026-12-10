// "Abrir com Aldus" (onda C3; outros formatos em 30/11/2026). Regras do endereço e do nome, o serviço com o CONVERSOR de verdade e livros
// criados aqui, a limpeza das cópias em todos os fins, a conta, e o contrato do manifesto e das rotas. O Android (endereços, nomes,
// tipos e cópia) e a gravação do livro são simulados: não prova a entrega por outros apps num celular.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { createCanvas } = require('@napi-rs/canvas');
const F = require('./book-format-fixtures.cjs');
const load = require('./community-test-loader.cjs')({ 'react-native': { Platform: { OS: 'android' } }, 'expo-file-system/legacy': {}, 'expo-file-system': {}, '@/src/data/imports/LocalBookImportService': {} });
const f = load('src/domain/library/incomingFile.ts');
const B = load('src/domain/import/bookFormats.ts');
const { friendlyImportError } = load('src/domain/import/importErrors.ts');
const { BookConversionService } = load('src/data/formats/BookConversionService.ts');
const { IncomingFileService } = load('src/data/imports/IncomingFileService.ts');
const { LibraryAccountScope } = load('src/data/library/LibraryAccountScope.ts');

// --- Endereço, nome e rota ---
const pdf = 'content://com.android.providers.downloads.documents/document/raw%3A%2Fstorage%2Femulated%2F0%2FDownload%2FSobre%20a%20Ira.pdf';
assert.equal(f.incomingFileUri(pdf), pdf);
for (const bad of ['https://example.com/a.pdf', 'file:///sdcard/a.pdf', 'javascript:alert(1)', 'aldus://library', 'content://', 'content://x y', null, undefined, 'content://' + 'a'.repeat(5000)]) assert.equal(f.incomingFileUri(bad), null, `rejects ${String(bad).slice(0, 30)}`);
assert.equal(f.incomingFileName(pdf), 'Sobre a Ira.pdf', 'decoded file name');
assert.equal(f.incomingFileName('content://com.whatsapp.provider.media/item/123456'), 'Livro recebido', 'numeric ids get a neutral label');
assert.equal(f.incomingFileName('content://x/document/primary%3ADownload%2FLivro%3Cscript%3E.epub'), 'Livroscript.epub', 'unsafe characters stripped');
assert.equal(f.routeForSystemPath(pdf), '/open-file?uri=' + encodeURIComponent(pdf)); assert.equal(f.routeForSystemPath('aldus://library'), 'aldus://library', 'other links unchanged');
const named = value => f.cleanIncomingName(value);
assert.deepEqual([named('Memórias.fb2'), named(' 1984 '), named('../../data/x.txt'), named('C:\\pasta\\y.mobi'), named('a<b>:"|?*.txt')], ['Memórias.fb2', '1984', 'x.txt', 'y.mobi', 'ab.txt']);
assert.equal(named('livro' + String.fromCharCode(0x202e) + 'txt.exe' + String.fromCharCode(0, 10)), 'livrotxt.exe', 'no hidden or direction characters');
for (const nothing of [null, undefined, 7, '', '   ', '..', '/', 'pasta/']) assert.equal(named(nothing), null, String(nothing));
for (const end of ['.fb2.zip', '.azw3', '.txt']) { const long = named('n'.repeat(400) + end); assert.ok(long.length <= 160 && long.endsWith(end), 'a long name keeps ' + end); }

const URI = 'content://app.de.origem/documento/77';
function phone({ data = Buffer.from(''), name = null, type = null, describe, copyFails = null, importFails = null, store = null } = {}) {
  const disk = new Map(), log = { imported: [], read: [], shown: [], phases: [] }, scope = new LibraryAccountScope(), hooks = {};
  scope.set('A');
  const files = {
    cacheDirectory: 'file:///cache/',
    describe: describe ?? (async () => { await hooks.describe?.(); return { name, type }; }),
    copy: async (from, to) => { assert.equal(from, URI); assert.match(to, /^file:\/\/\/cache\/incoming-[\w-]+$/, 'only a generated name reaches the disk'); await hooks.copy?.(); if (copyFails) { disk.set(to, Buffer.from('metade')); throw Error(copyFails); } disk.set(to, data); },
    remove: async uri => { assert.notEqual(uri, URI, 'the original is never touched'); disk.delete(uri); },
  };
  const converter = new BookConversionService({
    maxBytes: 5e6, size: async file => disk.get(file.uri).length,
    head: async file => { assert.ok(!/^content:/.test(file.uri), 'never converts from the address received'); return Uint8Array.from(disk.get(file.uri)).subarray(0, B.SIGNATURE_BYTES); },
    bytes: async file => { log.read.push(file.uri); await hooks.read?.(); return Uint8Array.from(disk.get(file.uri)); },
    store: store ?? (async (bytes, stored, mimeType) => { const uri = 'file:///cache/converted-1'; disk.set(uri, Buffer.from(bytes)); return { uri, name: stored, mimeType, size: bytes.length }; }),
    remove: async file => { disk.delete(file.uri); },
    toJpeg: async () => { const canvas = createCanvas(20, 30); canvas.getContext('2d').fillRect(0, 0, 20, 30); return Uint8Array.from(canvas.toBuffer('image/jpeg')); },
  });
  const importer = { import: async (file, options) => {
    // Como o importador de verdade: um arquivo do app precisa existir na hora da importação.
    log.imported.push({ ...file, bytes: file.uri === URI ? null : disk.get(file.uri), id: options.operationId }); if (file.uri !== URI) assert.ok(disk.has(file.uri), 'the file is still there');
    await hooks.import?.(); if (importFails) throw Error(importFails); return { id: 'livro-1' };
  } };
  const service = new IncomingFileService(files, converter, importer, scope), controller = new AbortController();
  return { disk, log, scope, hooks, controller, files, converter, importer, run: (uri = URI) => service.import(uri, { signal: controller.signal, onName: value => log.shown.push(value) }) };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
const kind = bytes => bytes.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : bytes.subarray(38, 58).toString('latin1') === 'application/epub+zip' ? 'epub' : 'outro';

(async () => {
  // --- EPUB e PDF seguem direto, sem cópia extra nem conversão, com o nome verdadeiro ---
  for (const options of [{ name: 'Livro.epub' }, { name: 'Livro.pdf', type: 'application/octet-stream' }, { type: 'application/pdf' }, { type: 'application/epub+zip; charset=binary' }, { type: 'APPLICATION/PDF', name: 'sem extensão' }]) {
    const p = phone(options); assert.deepEqual(await p.run(), { id: 'livro-1' });
    assert.deepEqual([p.log.imported[0].uri, p.log.imported[0].mimeType, p.log.read.length, p.disk.size], [URI, null, 0, 0], JSON.stringify(options) + ': the importer checks the bytes');
    assert.equal(p.log.imported[0].name, options.name ?? 'Livro recebido'); assert.deepEqual(p.log.shown, [options.name ?? 'Livro recebido']);
  }

  // --- Cada formato novo, com nome e sem nome nem tipo, vira o livro certo, e nada sobra no cache ---
  const cbz = await F.cbz?.() ?? await (async () => { const JSZip = require('jszip'), zip = new JSZip(), canvas = createCanvas(20, 30); zip.file('1.png', canvas.toBuffer('image/png')); zip.file('2.png', canvas.toBuffer('image/png')); return zip.generateAsync({ type: 'nodebuffer' }); })();
  const books = [['livro.fb2', Buffer.from(F.fb2()), 'epub'], ['livro.docx', await F.docx(), 'epub'], ['livro.mobi', F.mobi(), 'epub'], ['livro.azw3', F.azw3(), 'epub'], ['livro.cbz', cbz, 'pdf']];
  for (const [name, data, expected] of books) for (const known of [true, false]) {
    const p = phone({ data, ...(known ? { name } : {}) }); await p.run(); const [got] = p.log.imported;
    assert.deepEqual([got.uri, kind(got.bytes), got.name], ['file:///cache/converted-1', expected, `${known ? 'livro' : 'Livro recebido'}.${expected}`], name + known);
    assert.match(got.id, /^open-with-[\w-]+$/); assert.equal(p.disk.size, 0, name + ': no copies left');
  }
  // TXT: pela extensão ou pelo tipo informado. Sem nenhum dos dois não há como saber, e o importador recusa pelo conteúdo.
  const txt = Buffer.from(F.txt());
  for (const options of [{ name: 'conto.txt' }, { type: 'text/plain' }, { type: 'text/plain; charset=utf-8', name: 'conto' }]) { const p = phone({ data: txt, ...options }); await p.run(); assert.equal(kind(p.log.imported[0].bytes), 'epub', JSON.stringify(options)); assert.equal(p.disk.size, 0); }
  { const p = phone({ data: txt }); await p.run(); assert.match(p.log.imported[0].uri, /incoming-/); assert.equal(p.log.imported[0].mimeType, null, 'never claimed to be a book'); assert.equal(p.disk.size, 0); }
  // Um PDF ou EPUB sem nome nem tipo é reconhecido pelo conteúdo e segue sem conversão.
  { const p = phone({ data: Buffer.from('%PDF-1.7 ...') }); await p.run(); assert.equal(kind(p.log.imported[0].bytes), 'pdf'); assert.equal(p.disk.size, 0); }
  // Dois arquivos ao mesmo tempo nunca dividem a mesma cópia.
  { const seen = new Set(); for (let i = 0; i < 5; i++) { const p = phone({ data: txt }); await p.run(); seen.add(p.log.imported[0].uri); seen.add(p.log.imported[0].id); } assert.equal(seen.size, 10); }
  // O app de origem não informa o nome, ou falha ao informar: a importação continua.
  for (const describe of [async () => null, async () => { throw Error('sem acesso'); }, async () => ({ name: null, type: null }), async () => ({ name: '..', type: '' })]) { const p = phone({ data: Buffer.from(F.fb2()), describe }); await p.run(); assert.equal(p.log.imported[0].name, 'Livro recebido.epub'); assert.equal(p.disk.size, 0); }

  // --- Recusas e falhas: aviso claro e nenhuma cópia esquecida ---
  const fails = async (options, pattern) => { const p = phone(options); const error = await p.run().then(() => assert.fail('should fail'), e => e); await settle(); assert.match(friendlyImportError(error), pattern); assert.equal(p.disk.size, 0, String(pattern)); return p; };
  const drm = Buffer.alloc(200); drm.write('TPZ0'); await fails({ data: drm, name: 'loja.azw' }, /DRM/);
  await fails({ data: Buffer.from('Rar!\x1a\x07\x00resto', 'latin1'), name: 'gibi.cbr' }, /CBR/); await fails({ data: Buffer.from('AT&TFORM....DJVU'), name: 'x.djvu' }, /DJVU/);
  await fails({ data: Buffer.from('texto comum'), name: 'falso.mobi' }, /não é um MOBI/); await fails({ data: Buffer.alloc(0), name: 'vazio.txt' }, /vazio/);
  await fails({ data: Buffer.alloc(5e6 + 1, 'a'), name: 'enorme.txt' }, /grande demais/);
  await fails({ data: txt, name: 'a.txt', copyFails: 'não foi possível ler' }, /inacessível/);
  await fails({ data: txt, name: 'a.txt', importFails: 'SQLite cheio' }, /armazenamento/);
  await fails({ data: txt, name: 'a.txt', store: async () => { throw Error('Não há espaço no armazenamento para converter este arquivo.'); } }, /armazenamento/);
  for (const uri of ['file:///sdcard/a.txt', 'https://exemplo.invalid/a.txt', '']) { const p = phone({ data: txt, name: 'a.txt' }); await assert.rejects(p.run(uri), /não pode ser aberto/); assert.equal(p.log.imported.length, 0); }
  { const p = phone({ data: txt }); await assert.rejects(new IncomingFileService(null, p.converter, p.importer, p.scope).import(URI, { signal: p.controller.signal }), /não pode ser aberto/, 'the site has no such feature'); }

  // --- Cancelar em cada etapa, inclusive com a cópia ainda em andamento ---
  for (const step of ['describe', 'copy', 'read']) {
    const p = phone({ data: txt, name: 'a.txt' }); p.hooks[step] = async () => { p.controller.abort(); await settle(); };
    await assert.rejects(p.run(), error => error.name === 'AbortError', step); await settle(); await settle();
    assert.deepEqual([p.disk.size, p.log.imported.length], [0, 0], 'cancelled at ' + step);
  }
  { const p = phone({ data: txt, name: 'a.txt' }); p.controller.abort(); await assert.rejects(p.run(), error => error.name === 'AbortError'); assert.equal(p.disk.size, 0); }

  // --- Trocar de conta em cada etapa: o livro de uma conta nunca entra na outra, nem indo e voltando (A → B → A) ---
  for (const step of ['describe', 'copy', 'read']) for (const path of [['B'], ['B', 'A'], [null]]) {
    const p = phone({ data: txt, name: 'a.txt' }); p.hooks[step] = async () => path.forEach(user => p.scope.set(user));
    await assert.rejects(p.run(), /A conta mudou/, step + path); await settle(); assert.deepEqual([p.disk.size, p.log.imported.length], [0, 0], step + path);
    if (step !== 'read') assert.equal(p.log.read.length, 0, 'the file of the previous account is not even read');
  }
  { const p = phone({ name: 'a.epub' }); p.hooks.describe = async () => p.scope.set('B'); await assert.rejects(p.run(), /A conta mudou/); assert.equal(p.log.imported.length, 0, 'EPUB and PDF too'); }

  // --- Manifesto, app.json e telas ---
  const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  const filter = manifest.match(/<intent-filter>\s*<action android:name="android\.intent\.action\.VIEW"\/>\s*<category android:name="android\.intent\.category\.DEFAULT"\/>\s*<data android:scheme="content"\/>[\s\S]*?<\/intent-filter>/);
  assert.ok(filter, 'VIEW content:// filter in the manifest');
  assert.deepEqual([...filter[0].matchAll(/android:mimeType="([^"]+)"/g)].map(m => m[1]), [...B.OPEN_WITH_MIME_TYPES], 'one list: bookFormats.ts');
  assert.doesNotMatch(filter[0], /octet-stream|\*|BROWSABLE|"(?:application|text)\/(?:zip|x-zip-compressed|xml)"|android:scheme="(?!content")/, 'only books and documents, not a catch-all and not from the browser');
  assert.equal(new Set(B.OPEN_WITH_MIME_TYPES).size, B.OPEN_WITH_MIME_TYPES.length);
  const app = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo.android.intentFilters;
  assert.equal(app.length, 1); assert.deepEqual(app[0].category, ['DEFAULT']); assert.deepEqual(app[0].data, B.OPEN_WITH_MIME_TYPES.map(mimeType => ({ scheme: 'content', mimeType })), 'app.json mirrors the manifest');
  assert.match(fs.readFileSync('app/+native-intent.tsx', 'utf8'), /export function redirectSystemPath/);
  const screen = fs.readFileSync('app/open-file.tsx', 'utf8');
  assert.match(screen, /<AuthGuard returnTo=\{returnTo\}>/, 'imports only inside the signed-in account'); assert.match(screen, /incomingFileUri\(/, 'validates the parameter again on the route');
  assert.match(screen, /incomingBooks\.import\(/); assert.match(screen, /friendlyImportError\(/); assert.doesNotMatch(screen, /localBookImporter/, 'never skips the conversion');
  // O lado nativo só informa nome e tipo, só de content://, e não lê nem grava nada.
  const kotlin = fs.readFileSync('modules/aldus-folders/android/src/main/java/expo/modules/aldusfolders/AldusFoldersModule.kt', 'utf8').replace(/\r\n/g, '\n'), describe = kotlin.match(/private fun describe\([\s\S]*?\n {2}}\n/)[0];
  assert.match(describe, /if \(file\.scheme != ContentResolver\.SCHEME_CONTENT\) throw/); assert.doesNotMatch(describe, /open(?:Input|Output)|delete|insert|update\(/);
  assert.match(kotlin, /AsyncFunction\("describeFile"\)/); assert.match(fs.readFileSync('src/data/imports/incomingFiles.native.ts', 'utf8'), /AldusFolders\?\.describeFile === "function"/, 'an older install keeps working');

  // Outro "Abrir com" durante a importação (auditoria 08/12/2026, M25): a tela real cancela a anterior e importa o novo arquivo.
  {
    const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const h = React.createElement, started = [], routes = [];
    const after = require('./community-test-loader.cjs')({})('src/presentation/services/afterLogin.ts');
    // B31 (auditoria 08/12/2026): "Abrir com Aldus" sem sessão. O guarda real manda ao login e guarda o arquivo; a entrada real da
    // conta, já com sessão, volta a ele em vez de ir à Biblioteca. Com conta bloqueada, nada é guardado.
    {
      let auth = { loading: false, session: null, profile: null };
      const guard = require('./community-test-loader.cjs')({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
        'expo-router': { Redirect: props => h('Redirect', props) }, 'react-native': { ActivityIndicator: 'Spinner', Platform: { OS: 'android' }, View: 'View', Pressable: 'Pressable', Text: 'Text' },
        '@/src/presentation/contexts/AuthContext': { useAuth: () => auth }, '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { background: '#111', accent: '#e59a76', text: '#fff' } }) },
        '@/src/utils/authDiagnostics': { authDiagnostic: () => undefined, correlatedAuthDiagnostic: () => 'op' }, '@/src/presentation/services/afterLogin': after,
        '@/src/presentation/components/BlockedAccount': { BlockedAccount: () => h('Blocked') } });
      const { AuthGuard } = guard('src/presentation/components/AuthGuard.tsx'), { AccountEntry } = guard('src/presentation/components/AccountEntry.tsx');
      const route = '/open-file?uri=content%3A%2F%2Fdocs%2Fprimeiro.epub', redirect = element => { let t; act(() => { t = create(element); }); const r = t.root.findByType('Redirect').props.href; act(() => t.unmount()); return r; };
      assert.equal(redirect(h(AuthGuard, { returnTo: route }, h('Child'))), '/'); assert.equal(after.afterLoginRoute(), route, 'sem sessão, guarda o arquivo');
      auth = { loading: false, session: { user: { id: 'u' } }, profile: { id: 'u', username: 'ana', account_status: 'active' }, error: null };
      assert.equal(redirect(h(AccountEntry)), route, 'depois do login, volta ao arquivo');
      after.clearAfterLogin(); assert.equal(redirect(h(AccountEntry)), '/library', 'sem pedido, a Biblioteca');
      auth = { loading: false, session: { user: { id: 'u' } }, profile: { id: 'u', username: 'ana', account_status: 'disabled' } };
      redirect(h(AuthGuard, { returnTo: route }, h('Child'))); assert.equal(after.afterLoginRoute(), null, 'conta bloqueada: nada guardado');
    }
    let params = { uri: 'content://docs/primeiro.epub' };
    const screen = require('./community-test-loader.cjs')({
      react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
      'react-native': { View: 'View', ActivityIndicator: 'Spinner', StyleSheet: { create: x => x } },
      'expo-router': { router: { replace: to => routes.push(to) }, useLocalSearchParams: () => params },
      '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children }, '@/src/presentation/services/afterLogin': after,
      '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { background: '#111', accent: '#e59a76' } }) },
      '@/src/presentation/stores/libraryStore': { useLibraryStore: { getState: () => ({ refresh: async () => undefined }) } },
      '@/src/presentation/services/dependencies': { appDependencies: { incomingBooks: { import: (uri, options) => new Promise((resolve, reject) => {
        started.push({ uri, signal: options.signal, resolve });
        options.signal.addEventListener('abort', () => reject(Object.assign(Error('cancelado'), { name: 'AbortError' })));
      }) } } },
      '@/src/ui': { AppText: ({ children }) => h('Text', null, children), Button: props => h('Pressable', props, props.label),
        EmptyState: ({ title, description, children }) => h('Empty', null, title, ' ', description, children), space: { sm: 8, xxl: 32 } },
    });
    after.rememberAfterLogin('/open-file?uri=content%3A%2F%2Fdocs%2Fprimeiro.epub');
    const OpenFile = screen('app/open-file.tsx').default, text = node => typeof node === 'string' ? node : (node.children ?? []).map(text).join('');
    const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0)); });
    let tree; await act(async () => { tree = create(h(OpenFile)); });
    assert.deepEqual(started.map(item => item.uri), ['content://docs/primeiro.epub']); assert.match(text(tree.root), /Importando.*primeiro\.epub/);
    assert.equal(after.afterLoginRoute(), null, 'B31: chegando à tela, o pedido de volta é consumido');
    params = { uri: 'content://docs/segundo.pdf' }; await act(async () => tree.update(h(OpenFile))); await settle();
    assert.deepEqual(started.map(item => item.uri), ['content://docs/primeiro.epub', 'content://docs/segundo.pdf'], 'o segundo arquivo começa');
    assert.equal(started[0].signal.aborted, true, 'o primeiro é cancelado'); assert.match(text(tree.root), /Importando.*segundo\.pdf/); assert.doesNotMatch(text(tree.root), /Não foi possível/);
    await act(async () => started[1].resolve({ id: 'livro-2' })); await settle();
    assert.deepEqual(routes, [{ pathname: '/reader/[bookId]', params: { bookId: 'livro-2' } }], 'abre o segundo livro');
    params = { uri: 'https://exemplo.invalid/livro.epub' }; await act(async () => tree.update(h(OpenFile)));
    assert.match(text(tree.root), /não pode ser aberto pelo Aldus/, 'endereço recusado: aviso, não "Importando…" para sempre'); assert.equal(started.length, 2);
    await act(async () => tree.unmount());
  }

  console.log('PASS open with Aldus: content:// only, clean names, EPUB/PDF unchanged, FB2/DOCX/MOBI/AZW3/CBZ with or without a name and TXT by extension or type (real converter), refusals, copies removed on success, failure, cancel and account change (A→B→A), one MIME list for the manifest and app.json without catch-alls. Android delivery NOT TESTED.');
})().catch(error => { console.error(error); process.exitCode = 1; });
