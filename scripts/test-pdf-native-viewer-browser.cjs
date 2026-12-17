// Visualizador e processador de PDF do Android (componentes e HTML reais) no Chromium, com a WebView trocada por um iframe e a ponte
// (injectJavaScript/postMessage) controlada aqui. O pdf.js é o mesmo 3.11.174 que vai no APK, e a
// página não tem internet: qualquer pedido para fora reprova. Não é prova de aparelho.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
const CHUNK = 3 * 256 * 1024;

async function makePdf() {
  const { PDFDocument, StandardFonts } = require('pdf-lib'), pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.TimesRoman);
  for (let n = 1; n <= 4; n++) {
    const page = pdf.addPage([500, 750]);
    page.drawText(`Pagina sintetica ${n}`, { x: 40, y: 680, size: 24, font });
    for (let line = 0; line < 22; line++) page.drawText(`Linha ${line + 1} da pagina ${n}, com palavras comuns para a extracao do texto.`, { x: 40, y: 640 - line * 24, size: 12, font });
  }
  // Anexo de bytes variados: o arquivo passa de dois pedaços.
  const noise = require('node:crypto').createCipheriv('aes-128-ctr', Buffer.alloc(16, 7), Buffer.alloc(16)).update(Buffer.alloc(CHUNK * 2 + 12345));
  await pdf.attach(noise, 'anexo.bin', { mimeType: 'application/octet-stream' });
  return Buffer.from(await pdf.save());
}

/** Negrito, itálico, letra inclinada e uma foto, para a extração do Android. */
async function styledPdf() {
  const { PDFDocument, StandardFonts, degrees } = require('pdf-lib'), pdf = await PDFDocument.create(), page = pdf.addPage([500, 750]);
  const [plain, bold, italic] = await Promise.all([StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic].map(font => pdf.embedFont(font)));
  for (let line = 0; line < 12; line++) page.drawText(`Linha ${line + 1} com palavras comuns para a extracao do texto do livro.`, { x: 40, y: 640 - line * 16, size: 12, font: plain });
  page.drawText('Trecho em negrito.', { x: 40, y: 400, size: 12, font: bold }); page.drawText('Trecho em italico.', { x: 40, y: 360, size: 12, font: italic }); page.drawText('Trecho inclinado.', { x: 40, y: 320, size: 12, font: plain, ySkew: degrees(15) });
  const red = await pdf.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='); page.drawImage(red, { x: 60, y: 120, width: 200, height: 120 });
  return Buffer.from(await pdf.save());
}

(async () => {
  const out = path.resolve('.expo/no-device-pdf-native'); fs.mkdirSync(out, { recursive: true });
  const esbuild = require('../.expo/reader-matrix-tools/node_modules/esbuild');
  const stubs = {
    'react-native-webview': `import React from'react';export const WebView=React.forwardRef(function WebView({source,onLoadEnd,onMessage,onRenderProcessGone},ref){
      const frame=React.useRef(null),message=React.useRef(onMessage),load=React.useRef(onLoadEnd);message.current=onMessage;load.current=onLoadEnd;window.fixture.gone=onRenderProcessGone;
      React.useImperativeHandle(ref,()=>({injectJavaScript:code=>{window.fixture.injected.push(code.length);try{frame.current?.contentWindow?.eval(code)}catch(e){window.fixture.errors.push(String(e))}}}),[]);
      const html=React.useMemo(()=>(window.fixture.broken==='script'?source.html.replace(/<script>[^]*?<\\/script>/,''):window.fixture.broken==='worker'?source.html.replace(/(id="pdfjs-worker">)[^]*?(<\\/script>)/,'$1throw Error("quebrado de proposito")$2'):source.html).replace('<head>','<head><script>window.ReactNativeWebView={postMessage:t=>parent.postMessage({bridge:t},"*")}<\\/script>'),[source]);
      React.useEffect(()=>{const on=e=>{if(e.source===frame.current?.contentWindow&&e.data?.bridge){const m=JSON.parse(e.data.bridge);if(m.type==='rendered')window.fixture.rendered.push(m.pageNumber);message.current({nativeEvent:{data:e.data.bridge}})}};addEventListener('message',on);return()=>removeEventListener('message',on)},[]);
      return <iframe ref={frame} srcDoc={html} onLoad={()=>load.current?.()} style={{border:0,width:'100%',height:'100%'}}/>})`,
    'expo-file-system/legacy': `const bytes=async uri=>new Uint8Array(await(await fetch('/file/'+uri.split('/').pop())).arrayBuffer());
      const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
      export const cacheDirectory='file:///cache/';export const deleteAsync=async()=>{};export const writeAsStringAsync=async()=>{};
      export const getInfoAsync=async uri=>{const r=await fetch('/file/'+uri.split('/').pop());return r.ok?{exists:true,size:(await r.arrayBuffer()).byteLength}:{exists:false}};
      export const readAsStringAsync=async(uri,o)=>{window.fixture.reads.push([o.position??null,o.length??null]);const a=await bytes(uri);return b64(o.length?a.subarray(o.position,o.position+o.length):a)};`,
    'ocr': `export const beginPdfOcr=async()=>{},cancelPdfOcr=async()=>{},recognizePdfPage=async()=>[];`,
  };
  const plugin = { name: 'android', setup(build) {
    build.onResolve({ filter: /^(react-native-webview|expo-file-system\/legacy)$/ }, a => ({ path: a.path, namespace: 'stub' }));
    build.onResolve({ filter: /pdfOcr\.native$/ }, () => ({ path: 'ocr', namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: stubs[a.path], loader: 'jsx', resolveDir: process.cwd() }));
  } };
  const entry = `import React from'react';import{createRoot}from'react-dom/client';
    window.fixture={totals:[],rendered:[],prompts:[],taps:0,scrolls:[],errors:[],injected:[],reads:[],done:null,failed:null,progress:[],figures:[]};
    import{PdfPageViewer}from'./src/presentation/components/PdfPageViewer.native';import{PdfReflowProcessor}from'./src/presentation/components/PdfReflowProcessor.native';
    function App(){const[s,set]=React.useState({uri:'file:///books/a.pdf',pageNumber:1,pageMode:'single',fitMode:'page',zoom:1,rotation:0,flow:'paged',reflow:false,generation:0});window.fixture.state=s;window.fixture.configure=p=>set(v=>({...v,...p}));
      return <div style={{display:'flex',height:'100%',width:'100%',position:'relative'}}>{s.reflow?<PdfReflowProcessor key={s.generation} uri={s.uri} onProgress={p=>window.fixture.progress.push(p.stage)} onCancel={()=>{}} onError={m=>{window.fixture.failed=m}} onComplete={async d=>{window.fixture.done={pages:d.pageCount,characters:d.characterCount,blocks:d.chapters.flatMap(c=>c.blocks)}}}/>
        :<PdfPageViewer key={s.generation} {...s} onTotalPages={n=>{window.fixture.totals.push(n);if(window.fixture.restore){const p=window.fixture.restore;window.fixture.restore=0;set(v=>({...v,pageNumber:p}))}}} onScrollPage={p=>window.fixture.scrolls.push(p)} onFigure={(id,image)=>window.fixture.figures.push({id,image})} onTap={()=>window.fixture.taps++} onReloadPrompt={v=>window.fixture.prompts.push(v)}/>}</div>}
    window.fixture.restore=3;createRoot(document.getElementById('root')).render(<App/>);`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: process.cwd(), sourcefile: 'pdf-native-fixture.jsx', loader: 'jsx' }, outfile: path.join(out, 'fixture.js'), bundle: true, platform: 'browser', format: 'esm', jsx: 'automatic', plugins: [plugin], alias: { 'react-native': 'react-native-web', '@': process.cwd() }, define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' }, banner: { js: 'var process={env:{NODE_ENV:"production"}};' } });
  const { encryptedPdf } = require('./pdf-encrypted-fixture.cjs');
  const files = { 'senha.pdf': encryptedPdf('segredo "1"', { pages: 3, lines: 20 }), 'a.pdf': await makePdf(), 'estilos.pdf': await styledPdf(), 'ruim.pdf': Buffer.from('%PDF-1.4\nisto nao e um pdf\n%%EOF') };
  const errors = [], outside = [];
  const server = http.createServer((req, res) => {
    if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); fs.createReadStream(path.join(out, 'fixture.js')).pipe(res); return; }
    if (req.url.startsWith('/file/')) { const body = files[req.url.slice(6)]; if (!body) { res.writeHead(404); res.end(); } else res.end(body); return; }
    res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%}*{box-sizing:border-box}</style><div id="root"></div><script type="module" src="/fixture.js"></script></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-pdf-native-')), chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let n = 0; n < 150 && !port; n++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { } await wait(100); } assert(port);
    const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const jobs = new Map();
    const command = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id, timer = setTimeout(() => { jobs.delete(key); reject(Error('CDP timeout ' + method)); }, 30000); jobs.set(key, { resolve, reject, timer }); ws.send(JSON.stringify({ id: key, method, params })); });
    ws.onmessage = async ({ data }) => {
      const m = JSON.parse(data), j = jobs.get(m.id);
      if (j) { clearTimeout(j.timer); jobs.delete(m.id); m.error ? j.reject(Error(m.error.message)) : j.resolve(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = m.params, url = new URL(request.url), file = url.pathname.split('/').pop();
      if (url.hostname === '127.0.0.1' || url.protocol === 'blob:' || url.protocol === 'data:') return void command('Fetch.continueRequest', { requestId }).catch(() => { });
      outside.push(url.href);
      command('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }).catch(() => { });
    };
    const evaluate = async expression => { const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    const until = async (expression, label) => { for (let n = 0; n < 200; n++) { if (await evaluate(expression)) return; await wait(100); } throw Error(label + ' | ' + errors.join("\n").slice(0, 800) + await evaluate("JSON.stringify({text:document.body.innerText,...window.fixture})")); };
    const configure = props => evaluate('window.fixture.configure(' + JSON.stringify(props) + ')');
    await command('Runtime.enable'); await command('Page.enable'); await command('Network.enable'); await command('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await command('Network.setCacheDisabled', { cacheDisabled: true });
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await command('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port });
    const frame = "document.querySelector('iframe')?.contentWindow", canvas = frame + "?.document.getElementById('pdf-canvas')";
    const drawn = "!document.body.innerText.includes('Carregando PDF') && Boolean(" + canvas + ')', picture = () => evaluate(canvas + '.toDataURL()'), size = () => evaluate(`[${canvas}.width,${canvas}.height]`);
    const changed = async (props, before, label) => { await configure(props); await until(`${canvas}.toDataURL()!==${JSON.stringify(before)}`, label); await wait(200); return picture(); };

    // M13: três pedaços em ordem, um de cada vez; nenhum pedido de leitura do arquivo inteiro.
    await until('Boolean(window.fixture?.state) && ' + drawn, 'PDF aberto em pedaços'); await wait(300);
    assert.deepEqual(await evaluate('window.fixture.reads'), [[0, CHUNK], [CHUNK, CHUNK], [2 * CHUNK, CHUNK]]);
    assert.ok(await evaluate('Math.max(...window.fixture.injected)') < CHUNK * 1.4, 'nenhuma mensagem leva o arquivo inteiro');
    assert.deepEqual(await evaluate('window.fixture.totals'), [4], 'a contagem vem do pdf.js, uma vez');
    assert.equal(await evaluate('window.fixture.state.pageNumber'), 3); assert.deepEqual(await evaluate('window.fixture.rendered'), [3], 'só a página salva é desenhada ao abrir');
    const third = await picture(), [portraitWidth, portraitHeight] = await size(); assert.ok(portraitHeight > portraitWidth);
    const reads = () => evaluate('window.fixture.reads.length');
    const fourth = await changed({ pageNumber: 4 }, third, 'muda de página'); assert.equal(await changed({ pageNumber: 3 }, fourth, 'volta'), third, 'a posição salva (3) foi a primeira página mostrada');
    // Girar e voltar a 0: antes o 0 era ignorado e a página ficava deitada.
    const turned = await changed({ rotation: 90 }, third, 'gira'); const [landscapeWidth, landscapeHeight] = await size(); assert.ok(landscapeWidth > landscapeHeight);
    assert.equal(await changed({ rotation: 0 }, turned, 'desgira'), third);
    // Uma página ↔ duas metades: outra contagem, sem ler o arquivo de novo.
    const before = await reads(); const half = await changed({ pageMode: 'double', pageNumber: 5 }, third, 'metades'); assert.equal(await evaluate('window.fixture.totals.at(-1)'), 8);
    assert.equal(await changed({ pageMode: 'single', pageNumber: 3 }, half, 'uma página'), third); assert.equal(await evaluate('window.fixture.totals.at(-1)'), 4); assert.equal(await reads(), before, 'sem recarregar o PDF');
    // Figura para o cartão (15/12/2026): a WebView desenha num canvas à parte e devolve o JPEG pela ponte. O recorte e as metades batem,
    // pixel a pixel, com a página inteira na mesma escala; a página na tela e o arquivo não são lidos de novo.
    {
      let figureId = 0; const drawsBefore = await evaluate('window.fixture.rendered.length'), readsBefore = await reads();
      const figure = async (page, region, maxSide, maxChars = 3000000) => { const key = ++figureId; await configure({ figureRequest: { id: key, page, region, maxSide, maxChars } }); await until(`window.fixture.figures.some(f=>f.id===${key})`, 'figura ' + key); return evaluate(`window.fixture.figures.find(f=>f.id===${key}).image`); };
      const gray = image => evaluate('(async()=>{const i=new Image();i.src=' + JSON.stringify(image.dataUrl) + ';await i.decode();const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const x=c.getContext("2d");x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data,g=[];for(let n=0;n<d.length;n+=4)g.push(Math.round((d[n]+d[n+1]+d[n+2])/3));return {width:c.width,height:c.height,g}})()');
      const ink = (p, x0, x1, y0, y1) => { let dark = 0, all = 0; for (let y = Math.floor(y0 * p.height); y < Math.floor(y1 * p.height); y++) for (let x = Math.floor(x0 * p.width); x < Math.floor(x1 * p.width); x++) { all++; if (p.g[y * p.width + x] < 128) dark++; } return dark / all; };
      const compare = (whole, part, left, top) => { let sum = 0, strong = 0; for (let y = 0; y < part.height; y++) for (let x = 0; x < part.width; x++) { const d = Math.abs(part.g[y * part.width + x] - whole.g[(y + top) * whole.width + x + left]); sum += d; if (d > 100) strong++; } return { mean: sum / (part.width * part.height), strong }; };
      const page3 = await figure(3, null, 1400); assert.ok(page3?.dataUrl.startsWith('data:image/jpeg;base64,')); assert.deepEqual([page3.width, page3.height], [933, 1400], 'página inteira no tamanho pedido');
      const whole = await gray(await figure(3, null, 1500)); assert.deepEqual([whole.width, whole.height], [1000, 1500]);
      assert.ok(ink(whole, .08, .46, .07, .1) > .02, 'título'); assert.equal(ink(whole, 0, 1, .9, 1), 0, 'pé da página em branco');
      const crop = await figure(3, { x: .08, y: .06, width: .4, height: .08 }, 400); assert.deepEqual([crop.width, crop.height], [400, 120]); const cropped = await gray(crop);
      assert.ok(ink(cropped, 0, 1, 0, 1) > .02); assert.ok(compare(whole, cropped, 80, 90).mean < 6, 'recorte = parte da página ' + JSON.stringify(compare(whole, cropped, 80, 90))); assert.ok(compare(whole, cropped, 80, 150).mean > 20, 'e não outra parte');
      assert.ok(compare(whole, await gray(await figure(1, null, 1500)), 0, 0).strong > 200, 'outra página, com o seu próprio número');
      for (const page of [0, 9]) assert.equal(await figure(page, null, 1400), null, 'sem figura da página ' + page);
      // Resposta atrasada de um pedido antigo não vale, mesmo com imagem (o pedido atual aceita até 3 milhões de caracteres).
      await evaluate(`${frame}.ReactNativeWebView.postMessage(JSON.stringify({type:'figure',id:1,image:${JSON.stringify(page3)}}))`); await until('window.fixture.figures.at(-1).id===1', 'resposta atrasada');
      assert.equal(await evaluate('window.fixture.figures.at(-1).image'), null);
      assert.equal(await figure(3, null, 1400, 5000), null, 'acima do limite: nada');
      assert.equal(await evaluate('window.fixture.rendered.length'), drawsBefore, 'a página na tela não foi redesenhada'); assert.equal(await picture(), third);
      const turned = await changed({ rotation: 90 }, third, 'gira para a figura'); const sideways = await gray(await figure(3, null, 1400)); assert.deepEqual([sideways.width, sideways.height], [1400, 933]);
      assert.ok(ink(sideways, .88, .95, .05, .5) > .01, 'título à direita'); assert.equal(ink(sideways, 0, .15, 0, 1), 0); assert.equal(await changed({ rotation: 0 }, turned, 'desgira'), third);
      const halves = await changed({ pageMode: 'double', pageNumber: 5 }, third, 'metades para a figura'); const left = await gray(await figure(5, null, 1500)), right = await gray(await figure(6, null, 1500));
      assert.deepEqual([left.width, left.height, right.width, right.height], [500, 1500, 500, 1500]); assert.ok(compare(whole, left, 0, 0).mean < 6, 'metade esquerda'); assert.ok(compare(whole, right, 500, 0).mean < 6, 'metade direita');
      assert.equal(await changed({ pageMode: 'single', pageNumber: 3 }, halves, 'volta'), third); await configure({ figureRequest: null }); assert.equal(await reads(), readsBefore, 'o arquivo não foi lido de novo');
    }
    // Rolagem: páginas empilhadas na posição atual; o zoom refaz as páginas.
    await configure({ flow: 'scroll' }); await until(frame + ".document.querySelectorAll('[data-pdf-page]').length===4", 'rolagem'); await wait(600);
    const slot = () => evaluate(`(()=>{const d=${frame}.document,s=d.querySelector('[data-pdf-page="3"]'),c=d.getElementById('container');return{width:s.offsetWidth,top:Math.abs(s.offsetTop-12-c.scrollTop)}})()`);
    const narrow = await slot(); assert.ok(narrow.top < 4, JSON.stringify(narrow));
    await configure({ zoom: 1.5 }); await wait(800); const wide = await slot(); assert.ok(wide.width > narrow.width * 1.4 && wide.top < 4, JSON.stringify(wide));
    // Aberto já na rolagem: não desenha antes uma página solta.
    await evaluate('window.fixture.rendered.length=0'); await configure({ zoom: 1, generation: await evaluate('window.fixture.state.generation') + 1 }); await until('window.fixture.rendered.length>0', 'abre na rolagem'); await wait(600);
    assert.deepEqual(await evaluate('window.fixture.rendered'), [3]); assert.ok((await slot()).top < 4); const reopened = await reads(); assert.equal(reopened, before + 3);
    await configure({ flow: 'paged', zoom: 1 }); await until(`${canvas}.style.display==='block' && ${canvas}.toDataURL()===${JSON.stringify(third)}`, 'volta às páginas'); assert.equal(await reads(), reopened);

    // M36: até aqui nada veio da internet. Se o pdf.js não roda, o aviso fala do WebView, não do PDF; "Tentar de novo" abre na página em que a pessoa estava.
    const offline = "document.body.innerText.includes('atualize o Android System WebView')", retry = "[...document.querySelectorAll('[role=button]')].find(b=>b.innerText.trim()==='Tentar de novo')";
    for (const broken of ['script', 'worker']) {
      await evaluate(`window.fixture.broken='${broken}'`); const totals = await evaluate('window.fixture.totals.length');
      await configure({ generation: await evaluate('window.fixture.state.generation') + 1 }); await until(offline, 'aviso do leitor: ' + broken);
      assert.equal(await evaluate("/dispositivo|danificado/.test(document.body.innerText)"), false);
      assert.equal(await evaluate('window.fixture.prompts.at(-1)'), true, 'as zonas de toque saem de cima do botão');
      if (broken === 'script') {
        await evaluate("document.querySelector('[role=alert]').firstElementChild.click()"); assert.equal(await evaluate('window.fixture.taps'), 1, 'tocar fora do botão mostra os controles');
        await command('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true }); await wait(150);
        const box = await evaluate(`(()=>{const r=${retry}.getBoundingClientRect();return{left:r.left,right:r.right,height:r.height,scroll:document.documentElement.scrollWidth}})()`);
        assert.ok(box.left >= 0 && box.right <= 320 && box.height >= 44 && box.scroll <= 320, JSON.stringify(box));
        fs.writeFileSync(path.join(out, 'leitor-320.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      }
      await evaluate('window.fixture.broken=null'); await evaluate(retry + '.click()'); await until(drawn, 'tentar de novo abre'); await wait(300); assert.equal(await picture(), third);
      assert.equal(await evaluate('window.fixture.totals.length'), totals + 1); assert.equal(await evaluate('window.fixture.prompts.at(-1)'), false);
    }
    // O Android encerra o processo da WebView: aviso com saída; reabrir não volta à página da abertura.
    const totals = await evaluate('window.fixture.totals.length');
    await configure({ pageNumber: 4 }); await until(`${canvas}.toDataURL()===${JSON.stringify(fourth)}`, 'página 4');
    await evaluate('window.fixture.gone()'); await until("document.body.innerText.includes('O Android interrompeu a leitura deste PDF. Tente de novo.')", 'processo encerrado');
    await evaluate(retry + '.click()'); await until(`${drawn} && ${canvas}.toDataURL()===${JSON.stringify(fourth)}`, 'reabre na página 4'); assert.equal(await evaluate('window.fixture.totals.length'), totals, 'a posição não é restaurada por cima da leitura');
    await configure({ uri: 'file:///books/ruim.pdf' }); await until("document.body.innerText.includes('Este PDF está danificado ou incompleto.')", 'danificado');
    await configure({ uri: 'file:///books/nada.pdf' }); await until("document.body.innerText.includes('O arquivo deste PDF não foi encontrado.')", 'arquivo ausente');

    // Leitura Livre: a mesma entrega em pedaços chega ao fim, e o leitor que não carrega é dito.
    await evaluate('window.fixture.reads.length=0'); await configure({ uri: 'file:///books/a.pdf', reflow: true });
    await until('window.fixture.done||window.fixture.failed!==null', 'Leitura Livre'); assert.equal(await evaluate('window.fixture.failed'), null);
    const done = await evaluate('window.fixture.done'); assert.ok(done.characters > 4000, JSON.stringify(done)); assert.equal(await evaluate('window.fixture.reads.length'), 3);
    // Negrito, itálico, letra inclinada e foto chegam ao livro pelo script da WebView (14/12/2026).
    await evaluate('window.fixture.done=null'); await configure({ uri: 'file:///books/estilos.pdf', generation: await evaluate('window.fixture.state.generation') + 1 }); await until('window.fixture.done||window.fixture.failed!==null', 'Leitura Livre com estilos'); assert.equal(await evaluate('window.fixture.failed'), null);
    const styled = (await evaluate('window.fixture.done')).blocks, look = text => { const block = styled.find(entry => entry.text?.includes(text)); assert.ok(block, text + ' ' + JSON.stringify(styled).slice(0, 900)); return (block.styles ?? []).map(({ start, end, ...style }) => [block.text.slice(start, end), Object.keys(style).join()]); };
    assert.deepEqual([look('Trecho em negrito.'), look('Trecho em italico.'), look('Trecho inclinado.'), look('Linha 2 ')], [[['Trecho em negrito.', 'bold']], [['Trecho em italico.', 'italic']], [['Trecho inclinado.', 'italic']], []]);
    const photo = styled.find(entry => entry.type === 'image'); assert.equal(photo?.width, 200);
    assert.deepEqual(await evaluate(`new Promise(done=>{const image=new Image();image.onload=()=>{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(image,0,0,1,1);done([...x.getImageData(0,0,1,1).data].map(v=>v>128))};image.src=${JSON.stringify(photo.src)}})`), [true, false, false, true], 'a foto tem a cor do PDF');
    // PDF protegido (14/12/2026): pergunta sem recarregar, recusa a errada, abre com a certa; a Leitura Livre não pergunta de novo.
    const form = "document.body.innerText.includes('Este PDF tem senha')", field = "document.querySelector('input')", button = name => `[...document.querySelectorAll('[role=button]')].find(b=>b.innerText.trim()==='${name}')`;
    const type = async text => { await evaluate(field + '.focus()'); await command('Input.insertText', { text }); await wait(50); };
    const enter = async () => { for (const kind of ['keyDown', 'keyUp']) await command('Input.dispatchKeyEvent', { type: kind, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: kind === 'keyDown' ? '\r' : undefined }); };
    await command('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await evaluate('window.fixture.reads.length=0'); await configure({ uri: 'file:///books/senha.pdf', reflow: false, pageNumber: 1 }); await until(form, 'pede a senha');
    assert.equal(await evaluate('window.fixture.prompts.at(-1)'), true, 'as zonas de toque saem de cima do campo'); assert.equal(await evaluate(field + '.type'), 'password');
    assert.equal(await evaluate("document.body.innerText.includes('Senha incorreta')"), false);
    await type('errada'); await enter(); await until("document.body.innerText.includes('Senha incorreta. Confira e tente de novo.')", 'recusa'); assert.equal(await evaluate(field + '.value'), '');
    const fit = await evaluate(`(()=>{const r=[...document.querySelectorAll('[role=button],input')].map(e=>e.getBoundingClientRect());return{left:Math.min(...r.map(b=>b.left)),right:Math.max(...r.map(b=>b.right)),height:Math.min(...r.map(b=>b.height)),scroll:document.documentElement.scrollWidth}})()`);
    assert.ok(fit.left >= 0 && fit.right <= 320 && fit.height >= 44 && fit.scroll <= 320, JSON.stringify(fit));
    fs.writeFileSync(path.join(out, 'senha-320.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await type('segredo "1"'); await evaluate(button('Abrir PDF') + '.click()'); await until(`!${form} && ` + drawn, 'abre com a senha'); assert.equal(await evaluate('window.fixture.totals.at(-1)'), 3);
    assert.equal(await evaluate('window.fixture.reads.length'), 1, 'o arquivo não é lido de novo a cada tentativa'); assert.equal(await evaluate('window.fixture.prompts.at(-1)'), false);
    await evaluate('window.fixture.done=null;window.fixture.failed=null'); await configure({ reflow: true }); await until('window.fixture.done||window.fixture.failed!==null||' + form, 'Leitura Livre do protegido');
    assert.equal(await evaluate('window.fixture.failed'), null); assert.ok((await evaluate('window.fixture.done')).characters > 2000);
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate("window.fixture.broken='script';window.fixture.done=null"); await configure({ generation: 99 }); await until('window.fixture.failed!==null', 'Leitura Livre sem o leitor');
    assert.match(await evaluate('window.fixture.failed'), /atualize o Android System WebView/);
    assert.deepEqual(outside, []); assert.deepEqual(await evaluate('window.fixture.errors'), []); assert.deepEqual(errors.filter(text => !text.includes('quebrado de proposito')), []);
    console.log('PASS Android PDF viewer in Chromium: figure for a card (whole page, crop and halves pixel-matched, rotation, invalid page, size limit, late answer refused, page on screen unchanged), file sent in 3 confirmed chunks, no whole-file read (M13), saved page shown first, rotation back to 0, halves and scroll zoom without reloading, no request to the internet at all and, when pdf.js does not run, a plain reason with retry at the same page (M36), killed WebView, damaged and missing file; Reflow through the same transfer; password-protected PDF asks, refuses and opens without a new read, and the Reflow does not ask again. pdf.js is the 3.11.174 of the APK; WebView/filesystem are stand-ins: no device proof.');
  } finally { ws?.close(); chrome.kill(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().catch(e => { console.error(e); process.exitCode = 1; });
