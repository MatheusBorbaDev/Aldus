// PDF WEB 04 (01/12/2026; corrigido em 03/12): PDF com senha ou danificado mostra o motivo em português, nunca o inglês do pdf.js.
// O pdf.js real (6.3.289, o do site) abre um PDF danificado, um vazio e um protegido por senha (gerado aqui, criptografia RC4 padrão),
// e o erro dele passa pela regra do app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { encryptedPdf } = require('./pdf-encrypted-fixture.cjs');

(async () => {
  const load = require('./community-test-loader.cjs')({});
  const rule = load('src/domain/reader/pdfFailure.ts');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const open = async data => { try { await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise; return null; } catch (error) { return error; } };

  const locked = await open(new Uint8Array(encryptedPdf()));
  assert.equal(locked?.name, 'PasswordException', 'o pdf.js real pede senha');
  assert.match(locked.message, /password/i, 'e responde em inglês');
  assert.equal(rule.pdfFailureKind(locked), 'password');
  assert.match(rule.pdfFailureMessage(locked, 'x'), /^Este PDF tem senha\. Abra o livro no PDF Original e digite a senha/);

  // O documento espera a senha (14/12/2026): errada pede de novo, certa abre o mesmo carregamento.
  {
    const { pdfPasswords, createPasswordGate } = load('src/presentation/services/pdfPasswords.ts');
    const { libraryAccountScope } = load('src/data/library/LibraryAccountScope.ts');
    const asked = [];
    const openWith = async (uri, typed) => {
      const task = pdfjs.getDocument({ data: new Uint8Array(encryptedPdf('senha', { pages: 2, lines: 3 })), isEvalSupported: false, verbosity: 0 });
      const gate = createPasswordGate(uri, request => { asked.push(request.incorrect); if (request.incorrect) assert.equal(pdfPasswords.has(uri), false, 'a senha recusada é esquecida'); request.answer(typed.shift()); });
      task.onPassword = (answer, reason) => gate(answer, reason === 2);
      const pdf = await task.promise, text = (await (await pdf.getPage(2)).getTextContent()).items.map(item => item.str).join(' ');
      return text;
    };
    assert.match(await openWith('a', ['errada', 'senha']), /Pagina protegida 2/); assert.deepEqual(asked.splice(0), [false, true]);
    assert.match(await openWith('a', []), /Pagina protegida 2/); assert.deepEqual(asked, [], 'nesta sessão não pergunta de novo');
    pdfPasswords.remember('a', 'antiga'); await openWith('a', ['senha']); assert.deepEqual(asked.splice(0), [false], 'senha lembrada que não serve: pergunta sem acusar erro');
    await openWith('b', ['senha']); assert.deepEqual(asked.splice(0), [false], 'cada arquivo tem a sua');
    libraryAccountScope.set('conta-b'); assert.equal(pdfPasswords.has('a') || pdfPasswords.has('b'), false, 'trocar de conta esquece as senhas');
    const source = fs.readFileSync('src/presentation/services/pdfPasswords.ts', 'utf8'); assert.doesNotMatch(source, /Storage|fetch\(|console\.|supabase/i, 'a senha não é gravada, enviada nem registrada');
  }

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
