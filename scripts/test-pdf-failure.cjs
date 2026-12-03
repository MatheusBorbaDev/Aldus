// PDF WEB 04 (01/12/2026; corrigido em 03/12): PDF com senha ou danificado mostra o motivo em português, nunca o inglês do pdf.js.
// O pdf.js real (6.3.289, o do site) abre um PDF danificado, um vazio e um protegido por senha (gerado aqui, criptografia RC4 padrão),
// e o erro dele passa pela regra do app.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');

// PDF mínimo com senha de usuário (Standard Security Handler, R2, RC4 40 bits): o suficiente para o pdf.js pedir a senha.
function encryptedPdf() {
  const pad = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const userPassword = Buffer.concat([Buffer.from('senha'), pad]).subarray(0, 32), ownerPassword = Buffer.concat([Buffer.from('dono'), pad]).subarray(0, 32);
  // RC4 à mão (o OpenSSL 3 do Node não o oferece por padrão).
  const rc4 = (key, data) => {
    const S = [...Array(256).keys()]; let j = 0;
    for (let i = 0; i < 256; i++) { j = (j + S[i] + key[i % key.length]) & 255; [S[i], S[j]] = [S[j], S[i]]; }
    const out = Buffer.alloc(data.length); let i = 0; j = 0;
    for (let n = 0; n < data.length; n++) { i = (i + 1) & 255; j = (j + S[i]) & 255; [S[i], S[j]] = [S[j], S[i]]; out[n] = data[n] ^ S[(S[i] + S[j]) & 255]; }
    return out;
  };
  const ownerKey = crypto.createHash('md5').update(ownerPassword).digest().subarray(0, 5);
  const O = rc4(ownerKey, userPassword), P = Buffer.alloc(4); P.writeInt32LE(-44);
  const id = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  const key = crypto.createHash('md5').update(Buffer.concat([userPassword, O, P, id])).digest().subarray(0, 5);
  const U = rc4(key, pad);
  const hex = b => '<' + b.toString('hex') + '>';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    `<< /Filter /Standard /V 1 /R 2 /O ${hex(O)} /U ${hex(U)} /P -44 >>`];
  let body = '%PDF-1.4\n', offsets = [];
  objects.forEach((object, index) => { offsets.push(body.length); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [${hex(id)} ${hex(id)}] >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, 'latin1'));
}

(async () => {
  const load = require('./community-test-loader.cjs')({});
  const rule = load('src/domain/reader/pdfFailure.ts');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const open = async data => { try { await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise; return null; } catch (error) { return error; } };

  const locked = await open(encryptedPdf());
  assert.equal(locked?.name, 'PasswordException', 'o pdf.js real pede senha');
  assert.match(locked.message, /password/i, 'e responde em inglês');
  assert.equal(rule.pdfFailureKind(locked), 'password');
  assert.match(rule.pdfFailureMessage(locked, 'x'), /^Este PDF tem senha\. O Aldus ainda não abre PDFs com senha/);

  const damaged = await open(new Uint8Array(Buffer.from('%PDF-1.4\nisto não é um pdf de verdade\n%%EOF')));
  assert.ok(damaged, 'PDF danificado falha'); assert.equal(rule.pdfFailureKind(damaged), 'damaged', `${damaged.name}: ${damaged.message}`);
  assert.match(rule.pdfFailureMessage(damaged, 'x'), /danificado ou incompleto/);
  const empty = await open(new Uint8Array(0));
  assert.ok(empty); assert.notEqual(rule.pdfFailureMessage(empty, 'Não foi possível abrir este PDF.'), empty.message, 'nunca o inglês do pdf.js');

  // A regra sozinha: nomes do pdf.js, texto (Android manda só a frase), mensagens do Aldus passam, inglês desconhecido vira o genérico.
  assert.equal(rule.pdfFailureKind({ name: 'InvalidPDFException', message: 'x' }), 'damaged');
  assert.equal(rule.pdfFailureKind({ name: 'MissingPDFException', message: 'x' }), 'missing');
  assert.equal(rule.pdfFailureKind('No password given'), 'password');
  assert.equal(rule.pdfFailureMessage('Invalid PDF structure.', ''), rule.PDF_FAILURE_MESSAGES.damaged);
  assert.equal(rule.pdfFailureMessage(new Error('O motor PDF falhou. O PDF Original continua disponível.'), 'x'), 'O motor PDF falhou. O PDF Original continua disponível.');
  assert.equal(rule.pdfFailureMessage(new Error('Unknown worker error'), 'Não foi possível abrir este PDF.'), 'Não foi possível abrir este PDF.');
  assert.equal(rule.pdfFailureMessage(null, 'Não foi possível abrir este PDF.'), 'Não foi possível abrir este PDF.');

  // Ligações: Leitura Livre (site), volta ao Original (site e Android) e PDF Original (site) usam a regra; o aviso cobre a página inteira.
  const reflow = fs.readFileSync('src/presentation/components/PdfReflowProcessor.web.tsx', 'utf8');
  assert.match(reflow, /fail\(pdfFailureMessage\(failure, "Não foi possível extrair o conteúdo deste PDF\."\)\)/); assert.doesNotMatch(reflow, /failure instanceof Error \? failure\.message/);
  assert.match(fs.readFileSync('src/presentation/screens/ReaderScreen.tsx', 'utf8'), /\$\{pdfFailureMessage\(message, ""\)\}/);
  const viewer = fs.readFileSync('src/presentation/components/PdfPageViewer.web.tsx', 'utf8');
  assert.match(viewer, /\.catch\(\(reason: unknown\) => \{\n\s+if \(active\) \{\n\s+setFailed\(reason \?\? true\)/); assert.match(viewer, /failure: \{ top: 0, left: 0, right: 0, bottom: 0, justifyContent: "center"/);
  console.log('PASS pdf failure: o pdf.js real (6.3.289) pede senha (PDF criptografado gerado aqui) e falha com PDF danificado e vazio, em inglês; o app mostra a frase em português (senha, danificado, não encontrado) e nunca o inglês; mensagens do Aldus passam; Original com aviso centralizado.');
})().catch(error => { console.error(error); process.exitCode = 1; });
