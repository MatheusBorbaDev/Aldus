// Escolas, arquivo enviado pelo professor (auditoria 08/12/2026, G4): no Android o arquivo sai do próprio aparelho, em envio binário a partir
// do endereço do arquivo (como os livros da biblioteca), sem Blob, que o React Native não envia; no site, o File escolhido vai pelo Storage.
// Envio recusado tira o livro da turma e avisa. Cliente do Supabase e envio simulados; não prova o envio real nem o aparelho.
const assert = require('node:assert/strict');
const makeLoader = require('./community-test-loader.cjs');
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://projeto-teste.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_KEY = 'chave-publica-de-teste';
const PATH = 'class-1/0f8fad5b-d9cb-469f-a165-70867728950e.pdf';

function client(log) {
  return {
    rpc: async (name, args) => { log.push(['rpc', name, args]); return { data: name === 'school_add_book' ? { id: 'book-1', uploadPath: PATH } : null, error: null }; },
    auth: { getSession: async () => ({ data: { session: { access_token: 'sessao-de-teste', user: { id: 'teacher' } } }, error: null }) },
    storage: { from: bucket => ({ upload: async (path, body, options) => { log.push(['storage', bucket, path, body, options]); return { error: null }; } }) },
  };
}

(async () => {
  // Android: envio binário do arquivo do aparelho.
  const uploads = []; let status = 200;
  const android = makeLoader({
    'react-native': { Platform: { OS: 'android' } },
    'expo-file-system/legacy': { FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 }, uploadAsync: async (url, uri, options) => { uploads.push({ url, uri, options }); return { status, body: '' }; } },
    '@/src/data/remote/supabase': { supabase: null },
  })('src/data/schools/SchoolClassRepository.ts');
  let log = [];
  const id = await new android.SchoolClassRepository(client(log)).addBook('class-1', { title: 'Apostila', author: 'Prof.', file: { uri: 'file:///data/cache/apostila.pdf', body: null, extension: 'pdf' }, declaredRights: true });
  assert.equal(id, 'book-1');
  assert.equal(uploads.length, 1, 'um envio');
  assert.equal(uploads[0].url, `https://projeto-teste.supabase.co/storage/v1/object/aldus-school-files/${PATH}`);
  assert.equal(uploads[0].uri, 'file:///data/cache/apostila.pdf', 'o arquivo sai do próprio aparelho');
  assert.equal(uploads[0].options.httpMethod, 'POST'); assert.equal(uploads[0].options.uploadType, 0, 'envio binário, sem formulário');
  assert.deepEqual(uploads[0].options.headers, { apikey: 'chave-publica-de-teste', Authorization: 'Bearer sessao-de-teste', 'Content-Type': 'application/pdf', 'x-upsert': 'false' });
  assert.equal(log.some(entry => entry[0] === 'storage'), false, 'no Android nada passa pelo envio com Blob');

  // Envio recusado (por exemplo, arquivo acima do limite): o livro sai da turma e o professor vê o aviso.
  status = 413; log = [];
  await assert.rejects(new android.SchoolClassRepository(client(log)).addBook('class-1', { title: 'Apostila', author: '', file: { uri: 'file:///data/cache/apostila.pdf', body: null, extension: 'pdf' }, declaredRights: true }),
    /Não foi possível enviar o arquivo/);
  assert.ok(log.some(([kind, name, args]) => kind === 'rpc' && name === 'school_remove_book' && args.p_book === 'book-1'), 'o livro sem arquivo não fica na turma');

  // Site: o File escolhido vai pelo Storage, sem envio do aparelho.
  const web = makeLoader({
    'react-native': { Platform: { OS: 'web' } },
    'expo-file-system/legacy': { uploadAsync: async () => { throw new Error('não existe no site'); } },
    '@/src/data/remote/supabase': { supabase: null },
  })('src/data/schools/SchoolClassRepository.ts');
  const chosen = new Blob(['%PDF-1.4 teste'], { type: 'application/pdf' }); log = [];
  await new web.SchoolClassRepository(client(log)).addBook('class-1', { title: 'Apostila', author: '', file: { uri: null, body: chosen, extension: 'pdf' }, declaredRights: true });
  const sent = log.find(entry => entry[0] === 'storage');
  assert.ok(sent, 'o site envia pelo Storage');
  assert.deepEqual(sent.slice(1, 4), ['aldus-school-files', PATH, chosen]);
  assert.deepEqual(sent[4], { contentType: 'application/pdf', upsert: false });

  // Livro do acervo: nada é enviado.
  log = []; uploads.length = 0;
  await new android.SchoolClassRepository(client(log)).addBook('class-1', { title: 'Dom Casmurro', author: 'Machado', file: null, declaredRights: false });
  assert.equal(uploads.length, 0); assert.equal(log.some(entry => entry[0] === 'storage'), false);

  console.log('PASS school upload: Android envia o arquivo do aparelho (binário, sessão e tipo), sem Blob; envio recusado tira o livro e avisa; site envia o File pelo Storage; acervo não envia nada. Envio simulado, NÃO TESTADO no aparelho.');
})().catch(error => { console.error(error); process.exitCode = 1; });
