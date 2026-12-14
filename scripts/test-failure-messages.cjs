// Erros com causa (plano Bitlab, Onda 2, B6): a falha técnica da plataforma vira causa e ação em português; a mensagem do próprio
// Aldus passa; nada técnico (pilha, inglês, endereço) chega à tela. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./community-test-loader.cjs')({});
const { classifyFailure, failureMessage, looksPortuguese } = load('src/domain/errors/failure.ts');

const kind = error => classifyFailure(error).kind;
// Rede: navegador, Android, Supabase.
for (const error of [new TypeError('Failed to fetch'), new TypeError('Network request failed'), new TypeError('Load failed'), { name: 'FunctionsFetchError', message: 'x' }, { name: 'AuthRetryableFetchError' }, new Error('connect ETIMEDOUT 10.0.0.1:443')])
  assert.equal(kind(error), 'network', String(error.message ?? error.name));
assert.deepEqual({ ...classifyFailure(new TypeError('Failed to fetch')) }, { kind: 'network', message: 'Sem conexão com o servidor. Confira a internet e tente de novo.', retry: true });
// Sessão, permissão, armazenamento, arquivo, cancelamento.
assert.equal(kind({ message: 'JWT expired', status: 401 }), 'auth'); assert.equal(classifyFailure({ status: 401 }).retry, false, 'sem entrar de novo, repetir não resolve');
assert.equal(kind({ code: '42501', message: 'permission denied for table x' }), 'permission'); assert.equal(kind({ context: { status: 403 } }), 'permission');
assert.equal(kind({ name: 'QuotaExceededError', message: 'The quota has been exceeded.' }), 'storage'); assert.equal(kind(new Error('database or disk is full (code 13 SQLITE_FULL)')), 'storage');
assert.equal(kind(new Error("ENOENT: no such file or directory, open '/data/x.epub'")), 'file'); assert.equal(kind({ name: 'NotReadableError', message: 'file could not be read' }), 'file');
assert.equal(kind(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })), 'cancelled');
// O próprio Aldus: português passa como está; inglês desconhecido vira a frase do lugar.
assert.deepEqual({ ...classifyFailure({ message: 'Muitas tentativas de entrar. Aguarde alguns minutos e tente de novo.', status: 401 }) }, { kind: 'auth', message: 'Muitas tentativas de entrar. Aguarde alguns minutos e tente de novo.', retry: false }, 'a frase própria vale; o tipo continua');
assert.equal(failureMessage(new Error('Este deck não tem flashcards completos.'), 'x'), 'Este deck não tem flashcards completos.');
assert.equal(failureMessage(new Error('Unexpected token < in JSON at position 0'), 'Não foi possível salvar o grifo.'), 'Não foi possível salvar o grifo.');
assert.equal(failureMessage(null, 'Não foi possível carregar.'), 'Não foi possível carregar.'); assert.equal(failureMessage('loose English text', 'F.'), 'F.');
assert.equal(failureMessage(new Error('Cannot read properties of undefined (reading "id")')), 'Não foi possível concluir agora. Tente de novo.');
assert.equal(failureMessage(new Error('a'.repeat(500) + ' não')), 'Não foi possível concluir agora. Tente de novo.', 'texto enorme não vai para a tela');
for (const text of ['disk full', 'Session expired', 'useEffect broke', 'Failed to do it', 'see https://example.com/x', 'de-duplicate failed', 'undefined is not a function']) assert.equal(looksPortuguese(text), false, text);
for (const text of ['Sem conexão', 'Entre na sua conta para participar.', 'Selecione pelo menos um livro.', 'Disco cheio.', 'Arquivo maior que o limite de 512 MiB.']) assert.equal(looksPortuguese(text), true, text);
// A importação usa a mesma classificação: nada de "Erro de armazenamento: QuotaExceededError".
{ const { friendlyImportError } = load('src/domain/import/importErrors.ts');
  assert.equal(friendlyImportError(Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' })), 'O armazenamento do aparelho está cheio ou indisponível. Libere espaço e tente de novo.');
  assert.equal(friendlyImportError(new TypeError('Network request failed')), 'Sem conexão com o servidor. Confira a internet e tente de novo.');
  assert.equal(friendlyImportError(new Error('undefined is not an object')), 'Não foi possível importar este arquivo.');
  assert.equal(friendlyImportError(new Error('Arquivo maior que o limite de 512 MiB.')), 'Arquivo maior que o limite de 512 MiB.');
  assert.equal(friendlyImportError(Object.assign(new Error('x'), { name: 'AbortError' })), 'Importação cancelada.'); }
// Nenhuma mensagem técnica: toda tela usa a classificação no lugar de `error.message` cru.
const files = [];
const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (full.endsWith('.tsx')) files.push(full); } };
walk(path.join(__dirname, '..', 'src')); walk(path.join(__dirname, '..', 'app'));
// Qualquer quebra de linha ou espaçamento (14/12/2026: a versão antiga só via uma linha e deixou passar 25 pontos), e o `setError(e.message)` direto.
const RAW = [/(\w+)\s+instanceof\s+Error\s*(?:&&\s*\1\.message\s*)?\?\s*\1\.message/, /catch\(\s*\(?(\w+)\)?\s*=>\s*\{?[^;]*?set\w+\(\1\.message\)/];
for (const sample of ['e instanceof Error?e.message:1', 'failure instanceof Error\n ? failure.message\n : 1', '.catch((e) => {\n if (active) setError(e.message)', '.catch(e => setError(e.message))']) assert.ok(RAW.some(re => re.test(sample)), sample);
const raw = files.filter(file => RAW.some(re => re.test(fs.readFileSync(file, 'utf8')))).map(file => path.relative(path.join(__dirname, '..'), file));
assert.deepEqual(raw, [], 'telas mostrando error.message cru');
console.log('PASS failure messages: rede, sessão, permissão, armazenamento, arquivo e cancelamento viram causa e ação em português (com "tentar de novo" só quando adianta); a mensagem do Aldus passa; inglês técnico vira a frase do lugar; nenhuma tela mostra error.message cru.');
