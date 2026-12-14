// "Exportar grifos e notas" in Chromium (30/11/2026): the real window from the real "Marcações" panel, the book's menu and "Todas as
// anotações", with a real download and copy, at 320, 390 and 1280 px, a low screen and text 130%. Fictitious books; the account, the
// library data and the Android share and save screens are simulated.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'highlight-export-web'), downloads = path.join(out, 'downloads');
  fs.rmSync(downloads, { recursive: true, force: true }); fs.mkdirSync(downloads, { recursive: true });
  const entry = `
    import React from 'react'; import { createRoot } from 'react-dom/client'; import { View } from 'react-native';
    import { StudyBookmarksPanel } from './src/presentation/components/StudyBookmarksPanel'; import { AllAnnotationsScreen } from './src/presentation/screens/AllAnnotationsScreen';
    import { BookCloudControls } from './src/presentation/components/LibrarySyncControls';
    import { data } from 'data'; import { libraryAccountScope } from './src/data/library/LibraryAccountScope';
    libraryAccountScope.set('A'); window.data = data; window.account = id => libraryAccountScope.set(id);
    const page = new URLSearchParams(location.search).get('page'), book = data.books.find(item => item.id === (new URLSearchParams(location.search).get('book') ?? 'casmurro'));
    function Panel() { return <StudyBookmarksPanel book={book} capture={null} chapterTitle="Capítulo I" loading={false} feedback={null} onCapture={() => {}} onNavigate={() => {}} onClose={() => {}}
      {...(page === 'pdf' ? {} : { highlights: data.highlights.filter(item => item.bookId === book.id), onHighlightsSaved: async () => {}, onSelectText: () => {} })} />; }
    createRoot(document.getElementById('root')).render(<View style={{ flex: 1 }}>{page === 'all' ? <AllAnnotationsScreen /> : page === 'menu' ? <BookCloudControls book={book} onOpen={() => {}} onOrganize={() => {}} /> : <Panel />}</View>);`;
  const modules = {
    data: `const at=Date.UTC(2026,10,30,15,0,0);
      const h=(id,bookId,text,note,color,start)=>({id,bookId,chapterId:'x.opf:0',highlightedText:text,colorLabel:color,createdAt:at,startCfi:JSON.stringify({format:'kindle-study-highlight',version:1,note,chapterTitle:'Capítulo I',anchor:{version:1,kind:'epub-text',chapterId:'x.opf:0',start,end:start+text.length,quote:text,prefix:'SEGREDO',suffix:'SEGREDO',path:[0]}}),endCfi:''});
      const b=(id,title,extra={})=>({id,title,author:'Machado de Assis',fileName:id+'.epub',filePath:'file:///x',mimeType:'application/epub+zip',fileSize:1000,isDeleted:false,progress:0,addedDate:at,...extra});
      export const data={books:[b('casmurro','Dom Casmurro'),b('marcador','Só marcadores'),b('vazio','Livro vazio'),b('record-1','Livro físico',{kind:'record',recordFormat:'physical',mimeType:'application/x.aldus-record'}),b('longo','Título muito comprido de um livro que precisa de mais de uma linha para caber')],
        highlights:[h('2','casmurro','Olhos de ressaca? "Vá", de ressaca.\\nÉ o que me dá ideia.','Reler — ação & coração','green',90),h('1','casmurro','Uma noite destas','','yellow',5),h('3','longo','a'.repeat(9000),'','pink',1)],
        bookmarks:[{id:'m',bookId:'marcador',chapterId:'c',textPreview:'SEGREDO DA PÁGINA',note:'Nota do marcador',createdAt:at,cfiPosition:null}],calls:[],fail:false};`,
    deps: `import{data}from'data';const list=key=>async id=>{if(data.fail)throw Error('Falha simulada ao ler.');return data[key].filter(item=>item.bookId===id)};
      export const appDependencies={bookRepository:{listActive:async()=>data.books},highlightRepository:{listByBookId:list('highlights')},bookmarkRepository:{listByBookId:list('bookmarks')},librarySync:{subscribe:()=>()=>{},status:{},engine:{status:{}},availability:()=>'AVAILABLE_LOCAL'}};
      export const libraryOrganization={list:async()=>({})};`,
    display: `export const readableBookTitle=b=>b.title;export const organizedBookTitle=b=>b.title;export const catalogBookFor=()=>undefined;`,
    auth: `export const useAuth=()=>({user:null,canUse:()=>false});`,
    cards: `export const createFlashcardDeckId=()=>'';export const createFlashcardId=()=>'';export const flashcardsForUser=()=>{throw Error('no plan')};`,
    store: `export const useLibraryStore={getState:()=>({refresh:async()=>{}})};`,
    router: `import React from "react";export const useFocusEffect=f=>React.useEffect(f,[f]);export const useNavigation=()=>({addListener:()=>()=>{},setOptions(){}});export const router={back(){},canGoBack:()=>true,replace(){},push(){}};`,
    theme: `import{appThemeTokens}from'@/src/theme/tokens';export const useAppTheme=()=>({palette:appThemeTokens[location.search.includes('dark')?'dark':'light'],resolvedTheme:'light'});`,
    icons: `import React from'react';import{Text}from'react-native-web';const glyphs={'radio-button-on':'◉','radio-button-off':'○'};export const Ionicons=({name,size,color})=>React.createElement(Text,{'aria-hidden':true,style:{fontSize:size,width:size,lineHeight:size+2,color}},glyphs[name]??'•');export default Ionicons;`,
    insets: `export const useSafeAreaInsets=()=>({top:0,bottom:0,left:0,right:0});`,
    android: `import{data}from'data';const fail=()=>{if(data.fail)throw Error('Não foi possível salvar nesse lugar. Escolha outro ou use Compartilhar.')};export const canShareFile=true;
      export const saveTextFile=async(name,mime,text)=>{fail();data.calls.push(['save',name,mime,text.length]);return data.cancel?'cancelled':'saved'};export const shareTextFile=async(name,mime,text)=>{fail();data.calls.push(['share',name,mime,text.length])};export const copyText=async text=>{data.calls.push(['copy',text.length])};
      export const saveBinaryFile=async(name,mime,b64)=>{fail();data.calls.push(['save',name,mime,b64.length]);return data.cancel?'cancelled':'saved'};export const shareBinaryFile=async(name,mime,b64)=>{fail();data.calls.push(['share',name,mime,b64.length])};
      export const savePdfFile=async(name,html)=>{fail();data.calls.push(['save',name,'pdf',html.length]);return data.cancel?'cancelled':'saved'};export const sharePdfFile=async(name,html)=>{fail();data.calls.push(['share',name,'pdf',html.length])};`,
    storage: 'export default { getItem: async () => null, setItem: async () => undefined };',
  };
  const build = async (file, android) => {
    const stub = { name: 'stubs', setup(b) {
      for (const [filter, name] of [[/^data$/, 'data'], [/services\/dependencies$/, 'deps'], [/\/bookDisplay$/, 'display'], [/AuthContext$/, 'auth'], [/FlashcardRepository$/, 'cards'], [/stores\/libraryStore$/, 'store'], [/^expo-router$/, 'router'], [/AppThemeContext$/, 'theme'],
        [/^@expo\/vector-icons/, 'icons'], [/^react-native-safe-area-context$/, 'insets'], [/async-storage$/, 'storage'], ...(android ? [[/services\/exportFile$/, 'android']] : [])]) b.onResolve({ filter }, () => ({ path: name, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: name }) => ({ contents: modules[name], resolveDir: root }));
    } };
    await require('../.expo/reader-matrix-tools/node_modules/esbuild').build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, outfile: path.join(out, file), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic',
      alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, loader: { '.js': 'jsx' }, plugins: [stub] });
  };
  await build('web.js', false); await build('android.js', true);
  const server = http.createServer((req, res) => {
    const script = /^\/(web|android)\.js$/.exec(req.url);
    if (script) { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, script[0].slice(1))).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script src="/${req.url.includes('android') ? 'android' : 'web'}.js"></script></html>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-highlight-export-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 120 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* starting */ } await wait(150); }
    assert(port); const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let id = 0; const pending = new Map(), errors = [];
    ws.onmessage = event => { const m = JSON.parse(event.data); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); ws.send(JSON.stringify({ id: key, method, params })); });
    const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const has = text => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`);
    const until = async text => { for (let i = 0; i < 80; i++) { if (await has(text)) return; await wait(50); } throw Error('Missing text: ' + text + '\n' + await evaluate('document.body.innerText')); };
    const find = label => `[...document.querySelectorAll('[role="button"],[role="radio"],[role="tab"]')].filter(e => (e.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(label)}) || e.textContent.replace(/^[•◉○]/, '') === ${JSON.stringify(label)}).at(-1)`;
    const click = async label => { await evaluate(`(() => { const e = ${find(label)}; if (!e) throw Error('Missing ' + ${JSON.stringify(label)}); if (e.getAttribute('aria-disabled') === 'true') throw Error('Disabled ' + ${JSON.stringify(label)}); e.scrollIntoView({ block: 'nearest' }); e.click(); })()`); await wait(150); };
    const there = label => evaluate(`Boolean(${find(label)})`), disabled = label => evaluate(`${find(label)}.getAttribute('aria-disabled') === 'true'`);
    const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const size = async (width, height = 844) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await wait(250); };
    const open = async (query, mode = 'web') => { await send('Page.navigate', { url: `${origin}/${mode}?${query}` }); for (let i = 0; i < 80 && !await evaluate('Boolean(window.data)').catch(() => false); i++) await wait(50); await wait(350); };
    const fits = async (name, height, labels) => {
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, name);
      for (const label of labels) {
        const box = await evaluate(`(() => { const r = ${find(label)}.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, width: innerWidth }; })()`);
        assert.ok(box.left >= 0 && box.right <= box.width && box.top >= 0 && box.bottom <= height && box.height >= 44, `${name} ${label} ${JSON.stringify(box)}`);
      }
      await shot(name);
    };
    const file = async pattern => { for (let i = 0; i < 100; i++) { const name = fs.readdirSync(downloads).find(item => pattern.test(item)); if (name) { await wait(100); return { name, text: fs.readFileSync(path.join(downloads, name), 'utf8') }; } await wait(100); } throw Error('No download ' + pattern + ' in ' + fs.readdirSync(downloads)); };
    await send('Runtime.enable'); await send('Page.enable'); await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); await send('Page.bringToFront'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await size(390);

    // "Marcações" of a book: a real download of each format, and a real copy.
    await open('page=panel'); await until('Seus grifos · 2'); await click('Exportar grifos e notas'); await until('Dom Casmurro · 2 grifos · 1 com nota');
    assert.deepEqual([await there('Baixar arquivo'), await there('Compartilhar'), await there('Copiar texto')], [true, false, true]); assert.equal(await evaluate(`${find('Markdown')}.getAttribute('aria-checked')`), 'true');
    for (const width of [320, 390, 1280]) { await size(width); await fits('window-' + width, 844, ['Baixar arquivo', 'Copiar texto', 'Fechar']); }
    await size(640, 360); await fits('window-low', 360, ['Baixar arquivo', 'Copiar texto', 'Fechar']); await size(390);
    await click('Baixar arquivo'); await until('Download iniciado.'); const md = await file(/\.md$/);
    assert.match(md.name, /^aldus-grifos-dom-casmurro-\d{4}-\d\d-\d\d\.md$/); assert.ok(md.text.startsWith('# Dom Casmurro\n\nAutor: Machado de Assis\n\n## Capítulo I\n\n> Uma noite destas\n')); assert.ok(md.text.includes('> Olhos de ressaca? "Vá", de ressaca.  \n> É o que me dá ideia.\n\n**Nota:** Reler — ação & coração'));
    await click('CSV para o Readwise'); assert.equal(await has('Download iniciado.'), false, 'the old message goes away'); assert.equal(await there('Copiar texto'), false); await click('Baixar arquivo'); const csv = await file(/\.csv$/);
    assert.ok(csv.text.startsWith('Highlight,Title,Author,Note,Location,Date\r\n"Uma noite destas","Dom Casmurro","Machado de Assis","","","2026-11-30 15:00:00"\r\n"Olhos de ressaca? ""Vá"", de ressaca.\nÉ'));
    await click('Texto simples'); await click('Copiar texto'); await until('Texto copiado.'); const copied = (await evaluate('navigator.clipboard.readText()')).replace(/\r\n/g, '\n');
    await click('Baixar arquivo'); const txt = await file(/\.txt$/); assert.equal(copied, txt.text, 'what is copied is what is saved'); assert.ok(copied.includes('Nota: Reler — ação & coração\nCor: verde'));
    for (const text of [md.text, csv.text, txt.text]) assert.ok(!text.includes('SEGREDO'));
    // Word (03/12/2026): download real de um .docx que abre de volta com a nota; PDF pede "Salvar como PDF" e não tem "Copiar texto".
    await click('Word'); assert.equal(await evaluate(`[...document.querySelectorAll('[role="button"]')].some(e => e.textContent === 'Copiar texto')`), false);
    await click('Baixar arquivo'); await file(/\.docx$/);
    { const name = fs.readdirSync(downloads).find(item => item.endsWith('.docx')); const docx = await require('jszip').loadAsync(fs.readFileSync(path.join(downloads, name)));
      const xml = await docx.file('word/document.xml').async('string'); assert.ok(xml.includes('Reler — ação &amp; coração')); assert.ok(!xml.includes('SEGREDO')); }
    await click('PDF'); await until('Salvar como PDF'); await click('Texto simples');
    await evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw Error('denied'); } } })`); await click('Copiar texto'); await until('O navegador não permitiu copiar. Baixe o arquivo.');
    // The account changes with the window open: the notes of the first account do not leave.
    const before = fs.readdirSync(downloads).length; await evaluate(`account('B')`); await click('Baixar arquivo'); await until('A conta mudou'); await wait(500); assert.equal(fs.readdirSync(downloads).length, before);
    await click('Fechar'); assert.equal(await has('Baixar arquivo'), false); assert.ok(await has('Marcações'), 'back to the panel');

    // PDF Original has only the markers tab; only marker notes; nothing; a very long text; a reading failure.
    await open('page=pdf&book=marcador'); await until('Seus marcadores'); await click('Exportar grifos e notas'); await until('Só marcadores · 0 grifos · 1 nota de marcador');
    await click('CSV para o Readwise'); await until('O Readwise precisa de um trecho grifado'); assert.equal(await disabled('Baixar arquivo'), true); await shot('only-markers'); await click('Texto simples'); assert.equal(await disabled('Baixar arquivo'), false);
    await open('page=panel&book=vazio'); await until('Seus trechos e notas aparecerão aqui'); await click('Exportar grifos e notas'); await until('Este livro ainda não tem grifos nem notas.'); assert.equal(await there('Baixar arquivo'), false); await shot('empty');
    await open('page=panel&book=longo'); await click('Exportar grifos e notas'); await until('1 grifo · '.slice(0, 7)); await click('CSV para o Readwise'); await until('com mais de 8.191 letras. O Aldus não corta nada'); await size(320);
    await evaluate(`document.querySelectorAll('[dir="auto"]').forEach(e => { e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * 1.3 + 'px'; e.style.lineHeight = 'normal'; })`); await fits('long-320-large', 844, ['Baixar arquivo', 'Fechar']); await size(390);
    await open('page=panel'); await until('Seus grifos · 2'); await evaluate('data.fail = true; void 0'); await click('Exportar grifos e notas'); await until('Falha simulada ao ler.'); assert.equal(await there('Baixar arquivo'), false);

    // The book's own menu, also for a book whose file is only in the cloud; not for a book without a file.
    await open('page=menu'); await click('Ações de Dom Casmurro'); await until('Exportar grifos e notas'); await shot('menu'); await click('Exportar grifos e notas'); await until('Dom Casmurro · 2 grifos'); assert.equal(await has('Remover deste dispositivo'), false, 'the menu closes first');
    await open('page=menu&book=record-1'); await click('Ações de Livro físico'); await until('Remover da minha biblioteca'); assert.equal(await there('Exportar grifos e notas'), false);

    // All the books.
    await open('page=all&dark'); await until('Todas as anotações'); await shot('all-screen'); await click('Exportar grifos e notas de todos os livros'); await until('3 livros · 3 grifos · 1 com nota · 1 nota de marcador'); await shot('all-dark');
    await click('Baixar arquivo'); const all = await file(/todos-os-livros.*\.md$/); assert.ok(all.text.startsWith('# Grifos e notas\n\n## Dom Casmurro\n')); assert.ok(all.text.includes('\n### Notas dos marcadores\n\nNota do marcador\n') && !all.text.includes('SEGREDO') && !all.text.includes('Livro vazio'));

    // Android: share and save, with a cancel and a failure (simulated screens).
    await open('page=panel', 'android'); await until('Seus grifos · 2'); await click('Exportar grifos e notas'); await until('Dom Casmurro · 2 grifos'); await size(320); await fits('android-320', 844, ['Compartilhar', 'Salvar em arquivo', 'Copiar texto', 'Fechar']); await size(390);
    await click('Compartilhar'); await click('CSV para o Readwise'); await click('Salvar em arquivo'); await until('Arquivo salvo.');
    assert.deepEqual((await evaluate('data.calls')).map(call => [call[0], call[1].replace(/\d{4}-\d\d-\d\d/, 'D'), call[2]]), [['share', 'aldus-grifos-dom-casmurro-D.md', 'text/markdown'], ['save', 'aldus-grifos-dom-casmurro-D.csv', 'text/csv']]);
    await evaluate('data.cancel = true; void 0'); await click('Salvar em arquivo'); assert.equal(await has('Arquivo salvo.'), false, 'closing the screen is not a success');
    await evaluate('data.fail = true; void 0'); await click('Salvar em arquivo'); await until('Escolha outro ou use Compartilhar.');
    assert.deepEqual(errors, []);
    console.log('PASS highlight export (Chromium): real downloads (.md, .csv, .txt) and copy; markings, markers of a PDF, book menu and all books; empty, only markers, long text, failures and account change; 320/390/1280 px, 640×360 and text 130%. Android screens simulated.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
