// "Livros do aparelho" in Chromium (30/11/2026): the real screen over a simulated phone service, at 320, 390 and 1280 px and text 130%.
// Not Android, its folder picker, real files or a real account.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'device-books-web'); fs.mkdirSync(out, { recursive: true });
  const entry = `
    import React from 'react'; import { createRoot } from 'react-dom/client'; import { View } from 'react-native';
    import { DeviceBooksScreen } from './src/presentation/screens/DeviceBooksScreen'; import { phone } from 'phone'; import { libraryAccountScope } from './src/data/library/LibraryAccountScope';
    libraryAccountScope.set('A'); window.phone = phone; window.account = id => libraryAccountScope.set(id);
    phone.available = !location.search.includes('web');
    createRoot(document.getElementById('root')).render(<View style={{ flex: 1 }}><DeviceBooksScreen /></View>);`;
  const modules = {
    phone: `const file=(name,size,path,status='new')=>({uri:'content://'+name,name,size,modified:size,path,status,bookId:null});
      export const phone={available:true,folders:[],files:[],picked:[],calls:[],next:null,unavailable:[],refreshed:0,route:null,hold:null,release:null,file,
        listFolders:async()=>[...phone.folders],
        addFolder:async()=>{if(phone.next)phone.folders.push(phone.next);return phone.next},
        removeFolder:async uri=>{phone.calls.push('remove '+uri);phone.folders=phone.folders.filter(f=>f.uri!==uri)},
        scan:async signal=>{phone.calls.push('scan');await new Promise(r=>setTimeout(r,60));if(signal.aborted)throw Object.assign(Error('x'),{name:'AbortError'});if(phone.fail){phone.fail=false;throw Error('Falha simulada.')}return{files:phone.folders.length?[...phone.files]:[],unavailable:phone.unavailable,truncated:!!phone.truncated,unreadable:phone.truncated?2:0}},
        recognize:async files=>files.map(f=>({...f,bookId:null,status:phone.known?.[f.name]??'new'})),
        ignore:async files=>{phone.calls.push('ignore '+files.map(f=>f.name).join());const uris=new Set(files.map(f=>f.uri));phone.files=phone.files.map(f=>uris.has(f.uri)?{...f,status:'ignored'}:f)},
        import:async(files,{signal,onStart,onResult})=>{phone.calls.push('import '+files.map(f=>f.name).join());for(const[i,f]of files.entries()){if(signal.aborted)throw Object.assign(Error('x'),{name:'AbortError'});onStart(i,f);await new Promise(r=>{phone.release=r;if(!phone.hold)setTimeout(r,20)});if(signal.aborted)throw Object.assign(Error('x'),{name:'AbortError'});const outcome=phone.outcome?.[f.name]??'imported';onResult({file:f,outcome,bookId:'b',message:outcome==='error'?'Arquivo inválido: este EPUB não é válido.':undefined});if(outcome!=='error'){phone.files=phone.files.map(x=>x.uri===f.uri?{...x,status:'library'}:x);phone.known={...phone.known,[f.name]:'library'}}}return[]}};`,
    deps: `import{phone}from'phone';export const appDependencies={deviceBooks:phone};`,
    store: `import{phone}from'phone';export const useLibraryStore={getState:()=>({refresh:async()=>{phone.refreshed++}})};`,
    picker: `import{phone}from'phone';export const getDocumentAsync=async options=>{phone.options=options;return phone.picked.length?{canceled:false,assets:phone.picked}:{canceled:true}};`,
    router: `import{phone}from'phone';export const router={back(){phone.route='back'},canGoBack:()=>true,replace:r=>{phone.route=r},push:r=>{phone.route=r}};`,
    theme: `import{appThemeTokens}from'@/src/theme/tokens';export const useAppTheme=()=>({palette:appThemeTokens[location.search.includes('dark')?'dark':'light'],resolvedTheme:'light'});`,
    icons: `import React from'react';import{Text}from'react-native-web';const glyphs={checkbox:'☑','square-outline':'☐','checkmark-circle-outline':'✓'};export const Ionicons=({name,size,color})=>React.createElement(Text,{'aria-hidden':true,style:{fontSize:size,width:size,lineHeight:size+2,color}},glyphs[name]??'•');export default Ionicons;`,
    insets: `export const useSafeAreaInsets=()=>({top:0,bottom:0,left:0,right:0});`,
  };
  const stub = { name: 'stubs', setup(b) {
    for (const [filter, name] of [[/^phone$/, 'phone'], [/services\/dependencies$/, 'deps'], [/stores\/libraryStore$/, 'store'], [/^expo-document-picker$/, 'picker'], [/^expo-router$/, 'router'], [/AppThemeContext$/, 'theme'], [/^@expo\/vector-icons/, 'icons'], [/^react-native-safe-area-context$/, 'insets']]) b.onResolve({ filter }, () => ({ path: name, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: name }) => ({ contents: modules[name], resolveDir: root }));
  } };
  await require('../.expo/reader-matrix-tools/node_modules/esbuild').build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, outfile: path.join(out, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic',
    alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, loader: { '.js': 'jsx' }, plugins: [stub] });
  const server = http.createServer((req, res) => {
    if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, 'fixture.js')).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script src="/fixture.js"></script></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-device-books-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 120 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* starting */ } await wait(150); }
    assert(port); const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let id = 0; const pending = new Map(), errors = [];
    ws.onmessage = event => { const m = JSON.parse(event.data); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); ws.send(JSON.stringify({ id: key, method, params })); });
    const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const has = text => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`);
    const until = async text => { for (let i = 0; i < 80; i++) { if (await has(text)) return; await wait(50); } throw Error('Missing text: ' + text + '\n' + await evaluate('document.body.innerText')); };
    const find = label => `[...document.querySelectorAll('[role="button"],[role="checkbox"]')].find(e => (e.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(label)}) || e.textContent.replace(/^[•☑☐✓]/, '') === ${JSON.stringify(label)})`;
    const click = async label => { await evaluate(`(() => { const e = ${find(label)}; if (!e) throw Error('Missing ' + ${JSON.stringify(label)}); if (e.getAttribute('aria-disabled') === 'true') throw Error('Disabled ' + ${JSON.stringify(label)}); e.click(); })()`); await wait(120); };
    const checked = () => evaluate(`[...document.querySelectorAll('[role="checkbox"][aria-checked="true"]')].map(e => e.getAttribute('aria-label').split(',')[0])`);
    const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const size = async width => { await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false }); await wait(250); };
    const fits = async (name, labels) => {
      const boxes = await evaluate(`[${labels.map(find).join(',')}].map(e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom, height: r.height }; })`);
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, name);
      const width = await evaluate('innerWidth'); for (const box of boxes) assert.ok(box.left >= 0 && box.right <= width && box.bottom <= 844 && box.height >= 44, name + ' ' + JSON.stringify(box));
      await shot(name);
    };
    const open = async query => { await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?${query}` }); for (let i = 0; i < 80 && !await evaluate('Boolean(window.phone)').catch(() => false); i++) await wait(50); await wait(400); };
    await send('Runtime.enable'); await send('Page.enable'); await size(390);

    // Web: only the normal import.
    await open('web'); await until('Disponível no app para Android'); await shot('web'); await click('Ir para a Biblioteca'); assert.equal(await evaluate('phone.route'), '/library');
    assert.deepEqual(await evaluate('phone.calls'), []);

    await open('light'); await until('Escolha uma pasta ou os arquivos para começar.'); await until('não deixa escolher a pasta Download inteira'); await shot('start');
    await click('Escolher pasta'); assert.equal(await has('Suas pastas'), false, 'closing the picker changes nothing');
    await evaluate(`phone.next={uri:'tree1',name:'Livros'};phone.files=[phone.file('Dom Casmurro.epub',1234567,'Livros'),phone.file('Um título muito comprido que precisa de duas linhas para caber na tela do celular.azw3',222222,'Livros/Uma subpasta/Outra subpasta com nome comprido'),phone.file('Conta de luz.pdf',99000,'Livros'),phone.file('Conto.txt',900,'Livros'),phone.file('Antigo.epub',5000,'Livros','library'),phone.file('Removido.pdf',5000,'Livros','removed')];void 0`);
    await click('Escolher pasta'); await until('4 livros novos'); assert.deepEqual(await checked(), [], 'nothing from a folder starts selected');
    assert.equal(await has('Antigo'), false); await click('Mostrar também 2 já conhecidos'); await until('Já na Biblioteca'); await until('Removido da Biblioteca');
    assert.equal(await evaluate(`${find('Antigo')}.getAttribute('aria-disabled')`), 'true', 'a book in the Library cannot be imported again'); await shot('all'); await click('Mostrar só os novos');

    await click('Conta de luz'); assert.deepEqual(await checked(), ['Conta de luz']); await click('Não mostrar mais 1 arquivo marcado'); await until('3 livros novos');
    assert.ok((await evaluate('phone.calls')).includes('ignore Conta de luz.pdf')); assert.deepEqual(await checked(), []); assert.equal(await evaluate(`Boolean(${find('Importar')})`), false);
    await click('Marcar todos'); assert.equal((await checked()).length, 3);
    for (const width of [320, 390, 1280]) { await size(width); await fits('list-' + width, ['Importar 3 livros', 'Não mostrar mais']); }
    await size(320); await evaluate(`document.querySelectorAll('#root [dir="auto"]').forEach(e => { e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * 1.3 + 'px'; e.style.lineHeight = 'normal'; })`); await fits('list-320-large', ['Importar 3 livros', 'Não mostrar mais']);

    // Import: progress, everything else locked, and a clear result.
    await size(390); await evaluate(`phone.hold=true;phone.outcome={'Conto.txt':'error'};phone.calls.length=0;void 0`); await click('Importar 3 livros'); await until('Importando 1 de 3: Dom Casmurro.epub'); await fits('importing', ['Parar']);
    assert.equal(await evaluate(`Boolean(${find('Voltar')})`), false, 'no way back by accident'); assert.equal(await evaluate(`${find('Escolher pasta')}.getAttribute('aria-disabled')`), 'true');
    await evaluate('phone.hold=false;phone.release();void 0'); await until('Importação concluída'); await until('2 livros importados.'); await until('1 não entrou:'); await until('Conto.txt: Arquivo inválido'); await until('1 livro novo');
    assert.equal(await evaluate('phone.refreshed'), 1); assert.ok(await evaluate(`Boolean(${find('Voltar')})`)); await shot('done');

    // Stop: what is in stays and the result says so.
    await evaluate(`phone.files.push(phone.file('X1.epub',10,'Livros'),phone.file('X2.epub',9,'Livros'));phone.outcome={};void 0`); await click('Procurar livros novos'); await until('3 livros novos'); assert.equal(await has('Importação concluída'), false);
    await click('Marcar todos'); await evaluate('phone.hold=true;void 0'); await click('Importar 3 livros'); await until('Importando 1 de 3'); await evaluate('phone.release();void 0'); await until('Importando 2 de 3'); await click('Parar'); await evaluate('phone.release();phone.hold=false;void 0');
    await until('Importação interrompida'); await until('1 livro importado.'); await until('2 livros novos'); await shot('stopped');

    // Several files at once, for Download: these start selected; a repeated one does not.
    await evaluate(`phone.known={'Repetido.epub':'library'};phone.picked=[{uri:'content://p1',name:'Baixado.epub',size:10,lastModified:5},{uri:'content://p2',name:'Repetido.epub',size:10,lastModified:5},{uri:'content://p3',name:'foto.jpg',size:10,lastModified:5}];void 0`);
    await click('Escolher vários arquivos'); await until('1 arquivo não é de um formato aceito'); assert.deepEqual(await checked(), ['Baixado']);
    assert.deepEqual(await evaluate('({multiple:phone.options.multiple,copy:phone.options.copyToCacheDirectory})'), { multiple: true, copy: false }); await shot('picked');
    await evaluate('phone.outcome={"Baixado.epub":"duplicate"};void 0'); await click('Importar 1 livro'); await until('1 já estava na Biblioteca e não foi repetido.');

    // Lost access, limits, failure, removing a folder and account change.
    await evaluate(`phone.unavailable=['tree1'];phone.truncated=true;void 0`); await click('Procurar livros novos'); await until('Sem acesso. A pasta pode ter sido movida ou apagada.'); await until('a lista está incompleta'); await until('2 subpastas'); await shot('lost');
    await evaluate('phone.fail=true;void 0'); await click('Procurar livros novos'); await until('Falha simulada.');
    await click('Remover a pasta Livros'); await until('Os arquivos continuam no aparelho, e os livros importados, na Biblioteca.'); assert.equal((await evaluate('phone.calls')).some(call => call.startsWith('remove')), false); await shot('remove'); await click('Remover pasta'); await wait(300);
    assert.equal(await has('Suas pastas'), false); assert.ok((await evaluate('phone.calls')).includes('remove tree1'));
    await evaluate(`account('B')`); await wait(400); assert.equal(await has('Baixado'), false, 'the other account does not see the chosen files');
    await evaluate(`phone.folders=[{uri:'t',name:'Livros'}];void 0`); await open('dark'); await shot('dark');
    assert.deepEqual(errors, []);
    console.log('PASS books on the phone (Chromium): web notice, folders, nothing selected by itself, hide, import with progress, result, stop, several files, repeated, lost access, limits, failure, removal, account change; 320/390/1280 px and text 130%. Phone simulated.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
