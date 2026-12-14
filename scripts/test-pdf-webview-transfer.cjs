// M13 e M36 (auditoria 08/12/2026): o PDF vai do aparelho para a WebView em pedaços confirmados, e o pdf.js que não roda é dito
// como tal. Roda os dois lados reais: o envio (app) e a fonte literal da WebView, ligados por uma ponte controlada.
const assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs'), vm = require('node:vm');
// Uma espera que nunca acaba encerraria o Node com sucesso: só vale PASS quem chega ao fim.
process.exitCode = 1;
(async () => {
  let bytes = Buffer.alloc(0), exists = true; const reads = [];
  const files = {
    getInfoAsync: async () => exists ? { exists: true, size: bytes.length } : { exists: false },
    readAsStringAsync: async (uri, o) => { reads.push([o.position ?? null, o.length ?? null]); return (o.length ? bytes.subarray(o.position, o.position + o.length) : bytes).toString('base64'); },
  };
  const load = require('./community-test-loader.cjs')({ 'expo-file-system/legacy': files });
  const { createPdfTransfer, openPdfSource, PDF_CHUNK_BYTES, PDF_RECEIVER_SOURCE } = load('src/presentation/components/pdfWebViewTransfer.ts');
  const signal = new AbortController().signal, CHUNK = PDF_CHUNK_BYTES;
  assert.equal(CHUNK % 3, 0, 'cada pedaço é um base64 completo');
  const bridge = () => {
    const web = { atob, posted: [], window: {}, Uint8Array }; let transfer, hold = false; const waiting = [], sent = [];
    web.window.atob = atob; web.window.pdfjsLib = {};
    web.deliver = text => { const m = JSON.parse(text); web.posted.push(m); if (hold) waiting.push(m); else transfer.receive(m); };
    vm.runInNewContext(`function post(v){deliver(JSON.stringify(v))}${PDF_RECEIVER_SOURCE};window.take=takePdf;window.kind=pdfEngineError;`, web);
    transfer = createPdfTransfer(script => { sent.push(script.length); vm.runInNewContext(script, web); });
    return { web, transfer, sent, waiting, hold: value => { hold = value; } };
  };

  for (const size of [1, 2, 3, CHUNK - 1, CHUNK, CHUNK + 1, CHUNK * 3 + 17]) {
    bytes = crypto.randomBytes(size); reads.length = 0;
    const { web, transfer, sent } = bridge();
    assert.equal(await transfer.send(await openPdfSource('file:///books/a.pdf', signal)), true);
    assert.ok(bytes.equals(Buffer.from(web.window.take())), `${size} bytes chegam iguais`);
    assert.equal(reads.length, Math.ceil(size / CHUNK)); assert.ok(reads.every(([position, length], n) => position === n * CHUNK && length === CHUNK), 'nunca o arquivo inteiro');
    assert.ok(Math.max(...sent) < CHUNK * 1.34 + 200);
    assert.throws(() => web.window.take(), /incomplete/, 'o arquivo é solto depois de entregue');
  }
  // content:// não tem leitura por partes: lê uma vez e fatia; um PDF já em texto também.
  bytes = crypto.randomBytes(CHUNK + 5);
  for (const uri of ['content://drive/a', 'data:application/pdf;base64,' + bytes.toString('base64')]) {
    const { web, transfer } = bridge(), source = await openPdfSource(uri, signal);
    assert.equal(source.size, bytes.length); assert.equal(source.base64, bytes.toString('base64'), 'o OCR ainda acha o conteúdo');
    assert.equal(await transfer.send(source), true); assert.ok(bytes.equals(Buffer.from(web.window.take())));
  }
  // Um pedaço por vez: sem confirmação, o próximo nem é lido. Cancelar solta a espera e ignora a confirmação atrasada.
  { const b = bridge(); b.hold(true); reads.length = 0; const source = await openPdfSource('file:///a.pdf', signal), first = b.transfer.send(source);
    await new Promise(r => setTimeout(r, 5)); assert.equal(reads.length, 1); const late = b.waiting[0];
    b.transfer.cancel(); assert.equal(await first, false); b.transfer.receive(late); b.hold(false);
    assert.equal(await b.transfer.send(source), true); assert.ok(bytes.equals(Buffer.from(b.web.window.take())), 'a nova entrega recomeça do zero');
    b.hold(true); reads.length = 0; b.waiting.length = 0; const again = b.transfer.send(source); await new Promise(r => setTimeout(r, 5)); b.transfer.receive(late); await new Promise(r => setTimeout(r, 5));
    assert.equal(reads.length, 1, 'confirmação de outra entrega não libera o próximo pedaço'); b.transfer.cancel(); assert.equal(await again, false); }
  // Duas entregas seguidas: só a última termina.
  { const b = bridge(), source = await openPdfSource('file:///a.pdf', signal), [one, two] = await Promise.all([b.transfer.send(source), b.transfer.send(source)]); assert.deepEqual([one, two], [false, true]); assert.ok(bytes.equals(Buffer.from(b.web.window.take()))); }
  // Arquivo que encolheu no meio, ausente ou vazio: erro, nunca um PDF cortado.
  { const b = bridge(), source = await openPdfSource('file:///a.pdf', signal); bytes = bytes.subarray(0, CHUNK); await assert.rejects(b.transfer.send(source), /interrompida/); assert.throws(() => b.web.window.take()); }
  exists = false; const missing = await openPdfSource('file:///a.pdf', signal).catch(e => e); exists = true; bytes = Buffer.alloc(0);
  await assert.rejects(openPdfSource('file:///a.pdf', signal), /vazio/);

  // M36: só o pdf.js que não roda vira aviso do leitor; nome e frase próprios.
  const { pdfFailureMessage, PDF_FAILURE_MESSAGES } = load('src/domain/reader/pdfFailure.ts'), { web } = bridge();
  assert.equal(pdfFailureMessage(missing, 'x'), PDF_FAILURE_MESSAGES.missing);
  assert.equal(web.window.kind(new Error('Setting up fake worker failed: "Cannot load script at: https://x"')), 'PdfEngineMissing');
  assert.equal(web.window.kind({ name: 'InvalidPDFException', message: 'Invalid PDF structure.' }), 'InvalidPDFException');
  web.window.pdfjsLib = undefined; assert.equal(web.window.kind(new Error('x')), 'PdfEngineMissing');
  const offline = pdfFailureMessage({ name: 'PdfEngineMissing', message: 'x' }, 'y');
  assert.match(offline, /Android System WebView/); assert.match(offline, /Tente de novo/); assert.doesNotMatch(offline, /internet|dispositivo|aparelho/);

  const viewer = fs.readFileSync('src/presentation/components/PdfPageViewer.native.tsx', 'utf8');
  assert.doesNotMatch(viewer, /pdf-lib|readAsStringAsync|atob\(/, 'o visualizador não decodifica o PDF no JS do app'); assert.match(viewer, /onRenderProcessGone=/);
  console.log('PASS PDF to WebView transfer: sizes around the chunk limit arrive identical, one confirmed chunk at a time, cancel/late/duplicate sends, shrunken, missing and empty files, reason when pdf.js does not run. Controlled bridge, not a device.');
  process.exitCode = 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
