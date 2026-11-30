// Content-Security-Policy do site (30/11/2026, autorizada pelo dono). Gerada a cada build por write-cloudflare-assets.cjs.
// O livro abre num iframe `srcdoc`, que HERDA esta política além da sua própria (nonce). Como o nonce muda a cada livro, o script do
// leitor é liberado pelo hash exato. Ele só varia em dois valores fixos, e todas as combinações entram aqui. Um script novo no
// documento, ou algo da pessoa dentro do script, faz o build falhar, em vez de publicar um leitor em branco.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const sha256 = text => `'sha256-${crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('base64')}'`;

/** Scripts escritos dentro do HTML, sem `src`. Dados (JSON) não são executados. */
function inlineScripts(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes) && !/\btype\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attributes)).map(match => match[2]);
}

function readerScripts() {
  const name = 'EXPO_PUBLIC_READER_NAVIGATION_DIAGNOSTICS', before = process.env[name], cwd = process.cwd();
  const chapters = text => [{ id: text, bookId: text, title: text, html: `<html lang="en"><body><p>${text}</p></body></html>`, orderIndex: 0, characterCount: 1 }];
  const small = { fontSize: 14, fontFamily: 'Georgia', marginSize: 16, textColor: '#111111', backgroundColor: '#ffffff', scriptNonce: 'a'.repeat(32) };
  const large = { fontSize: 26, fontFamily: 'Verdana', marginSize: 48, lineHeight: 2.2, paragraphSpacing: 2, maxWidth: 1200, alignment: 'justify', allowTextSelection: true, spread: true, textColor: '#e8e8e8', backgroundColor: '#000000', scriptNonce: 'b'.repeat(32) };
  const found = new Set();
  try {
    process.chdir(root);
    const load = require('./community-test-loader.cjs')({ '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {} } } });
    const { createEpubReaderDocument } = load('src/presentation/components/EpubReaderDocument.ts');
    for (const diagnostics of ['', '1']) for (const initialRestorePending of [true, false]) {
      process.env[name] = diagnostics;
      const [first, second] = [[chapters('a'), small], [chapters('outro livro'), large]]
        .map(([book, options]) => inlineScripts(createEpubReaderDocument(book, { ...options, initialRestorePending, desktopInput: true })));
      if (first.length !== 1 || second.length !== 1 || first[0] !== second[0] || first[0].length < 1000) throw Error('CSP: o script do leitor mudou de forma ou depende do livro ou dos ajustes. Revise scripts/content-security-policy.cjs.');
      found.add(first[0]);
    }
  } finally {
    process.chdir(cwd);
    if (before === undefined) delete process.env[name]; else process.env[name] = before;
  }
  return [...found];
}

/** `pages`: o HTML publicado (a landing tem um script próprio, curto e fixo). */
function contentSecurityPolicy(pages) {
  const hashes = [...new Set([...pages.flatMap(inlineScripts), ...readerScripts()].map(sha256))].sort();
  return [
    "default-src 'self'",
    // 'unsafe-eval': o desenho do PDF e do card usam código fixo do próprio app, o mesmo do Android, com `new Function`.
    `script-src 'self' 'unsafe-eval' ${hashes.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    // Capas de catálogos e bibliotecas, e conexões com as bibliotecas que a pessoa cadastra, vêm de qualquer endereço https.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob: https: wss://*.supabase.co",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Lê o HTML do export; falha se não houver nenhum. */
function policyForDist(dist = path.join(root, 'dist')) {
  const pages = fs.readdirSync(dist).filter(name => name.endsWith('.html')).map(name => fs.readFileSync(path.join(dist, name), 'utf8'));
  if (!pages.length) throw Error('CSP: export Web ausente.');
  return contentSecurityPolicy(pages);
}

module.exports = { contentSecurityPolicy, inlineScripts, policyForDist, readerScripts, sha256 };
