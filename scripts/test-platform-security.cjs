// Configuração de plataforma ligada à segurança (verificação de 12–15/11/2026): permissões do Android, cabeçalhos da Web e o
// que não pode entrar no repositório. Lê arquivos; não compila, não publica e não comprova o comportamento do Vercel ou do aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const cp = require('node:child_process');

// Android: "sobrepor a outros apps" removido do release (o build de depuração mantém para o menu do desenvolvedor).
const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
assert.match(manifest, /<uses-permission android:name="android\.permission\.SYSTEM_ALERT_WINDOW" tools:node="remove"\/>/);
// 07/12/2026: a Play exigia a declaração de app de saúde por causa de ACTIVITY_RECOGNITION (vinda do expo-sensors); o anti-enjoo não precisa dela.
assert.match(manifest, /<uses-permission android:name="android\.permission\.ACTIVITY_RECOGNITION" tools:node="remove"\/>/);
for (const file of ['src/presentation/components/MotionCuesControl.tsx', 'src/presentation/motion/useMotionCues.ts'])
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /PermissionsAsync/, `${file} não pede permissão de movimento`);
assert.match(manifest, /xmlns:tools="http:\/\/schemas\.android\.com\/tools"/);
assert.match(fs.readFileSync('android/app/src/debug/AndroidManifest.xml', 'utf8'), /SYSTEM_ALERT_WINDOW/, 'depuração continua com o menu do desenvolvedor');
assert.doesNotMatch(manifest, /usesCleartextTraffic="true"/, 'release sem tráfego HTTP sem criptografia');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo.android;
assert.deepEqual(app.blockedPermissions, ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.ACTIVITY_RECOGNITION'], 'app.json espelha o manifesto');
assert.ok(!(app.permissions ?? []).includes('android.permission.SYSTEM_ALERT_WINDOW'));

// Backup desligado (decisão do dono, 16/11/2026): sessão de login e biblioteca local fora do backup na nuvem e da transferência
// entre aparelhos. allowBackup="false" vale abaixo do SDK 31; no SDK 31+ a transferência direta exige dataExtractionRules.
assert.match(manifest, /android:allowBackup="false"/);
assert.match(manifest, /android:fullBackupContent="false"/);
assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
assert.match(manifest, /tools:replace="android:allowBackup"/, 'biblioteca que declare allowBackup não religa o backup');
assert.equal(app.allowBackup, false, 'app.json espelha o manifesto');
const rules = fs.readFileSync('android/app/src/main/res/xml/data_extraction_rules.xml', 'utf8');
const domains = ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref'];
for (const section of ['cloud-backup', 'device-transfer']) {
  const body = rules.match(new RegExp(`<${section}>([\\s\\S]*?)</${section}>`))?.[1] ?? '';
  assert.ok(body, section);
  assert.doesNotMatch(body, /<include\b/, `${section}: nada incluído`);
  for (const domain of domains) assert.match(body, new RegExp(`<exclude domain="${domain}" path="\\." />`), `${section}: ${domain} excluído`);
}

// Web: não pode ser exibido dentro de outro site e não pede recursos sensíveis do navegador.
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const all = vercel.headers.find(rule => rule.source === '/(.*)').headers;
const header = key => all.find(h => h.key === key)?.value;
assert.equal(header('X-Content-Type-Options'), 'nosniff');
assert.equal(header('Referrer-Policy'), 'strict-origin-when-cross-origin');
assert.equal(header('X-Frame-Options'), 'DENY');
// 180 dias, só este endereço: sem subdomínios e sem a lista dos navegadores (preload), que demora meses para desfazer.
assert.equal(header('Strict-Transport-Security'), 'max-age=15552000');
// CSP (30/11/2026): nenhum script de fora ou escrito na página, só os do app e os de hash conhecido; calculada do export a cada build.
{
  const { contentSecurityPolicy, inlineScripts, readerScripts, sha256 } = require('./content-security-policy.cjs');
  const landing = '<script>landing()</script><script type="application/ld+json">{"a":1}</script><script src="/app.js" defer></script>';
  const policy = contentSecurityPolicy([landing]), rule = name => policy.split('; ').find(part => part.startsWith(name + ' '))?.slice(name.length + 1);
  assert.deepEqual(inlineScripts(landing), ['landing()'], 'data and files are not inline scripts');
  const scripts = rule('script-src').split(' ');
  assert.deepEqual(scripts.filter(value => !value.startsWith("'sha256-")), ["'self'", "'unsafe-eval'"], 'no other site, no unsafe-inline, no blob: or data: scripts');
  assert.ok(scripts.includes(sha256('landing()'))); assert.equal(sha256('a\r\nb'), sha256('a\nb'), 'the browser reads line breaks as LF');
  assert.deepEqual(['object-src', 'frame-ancestors', 'base-uri', 'form-action', 'default-src', 'frame-src'].map(rule), ["'none'", "'none'", "'self'", "'self'", "'self'", "'self'"]);
  assert.ok(!/cloudflareinsights|http:(?!s)|(?:^|[ ;])\*(?:[ ;]|$)/.test(policy), 'no statistics script, no plain http, no bare wildcard');
  // O script do leitor, com qualquer livro e ajuste, é um dos liberados (a política vale também dentro do iframe do livro).
  const reader = readerScripts(); assert.equal(reader.length, 4); for (const script of reader) assert.ok(scripts.includes(sha256(script)));
  const load = require('./community-test-loader.cjs')({ '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {} } } });
  const { createEpubReaderDocument } = load('src/presentation/components/EpubReaderDocument.ts');
  const book = createEpubReaderDocument([{ id: 'x', bookId: 'x', title: 'Título "com" <aspas>', html: '<p>Olá</p><script>roubar()</script>', orderIndex: 0, characterCount: 3 }], { fontSize: 19, fontFamily: 'System', marginSize: 33, textColor: '#222222', backgroundColor: '#fafafa', desktopInput: true, initialRestorePending: true });
  const inBook = inlineScripts(book); assert.equal(inBook.length, 1, 'a script written in the book is removed'); assert.ok(scripts.includes(sha256(inBook[0])));
  const { cloudflareFiles } = require('./write-cloudflare-assets.cjs');
  const files = cloudflareFiles({ vercelConfig: vercel, segments: ['library'], policy });
  assert.match(files.headers, /^\/\*\n(?: {2}.+\n)* {2}Content-Security-Policy: default-src 'self'; /); assert.equal(files.headers.split('Content-Security-Policy').length, 2);
  assert.throws(() => cloudflareFiles({ vercelConfig: vercel, segments: ['library'], policy: 'x'.repeat(2000) }), /longo demais/, 'Cloudflare would silently drop the line');
}
// Foto de perfil: só as do Google; outro endereço entregaria o IP de quem abre o perfil.
{
  const { trustedAvatar } = require('./community-test-loader.cjs')({})('src/domain/auth/avatar.ts');
  for (const good of ['https://lh3.googleusercontent.com/a/AbC-1=s96-c', 'https://lh6.googleusercontent.com/x/y']) assert.equal(trustedAvatar(good), good);
  for (const bad of [null, undefined, 7, '', 'https://exemplo.invalid/foto.png', 'http://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com.exemplo.invalid/a', 'https://exemplo.invalid/https://lh3.googleusercontent.com/a',
    'https://lh3.googleusercontent.com@exemplo.invalid/a', 'https://lh3.googleusercontent.com:8443/a', 'https://lh3.googleusercontent.com\\@exemplo.invalid/a', 'https://lh3.googleusercontent.com/', 'https://lh9.googleusercontent.com/a', 'https://sites.googleusercontent.com/a',
    'javascript:alert(1)', 'data:image/png;base64,AA', ' https://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com/a b', 'https://lh3.googleusercontent.com/' + 'a'.repeat(2048)]) assert.equal(trustedAvatar(bad), null, String(bad).slice(0, 70));
  for (const file of ['src/community/presentation/components.tsx', 'app/account/index.tsx']) { const source = fs.readFileSync(file, 'utf8'); assert.match(source, /trustedAvatar\(profile\??\.avatar/, file); assert.doesNotMatch(source, /uri: profile\??\.avatar/, file); }
}
for (const feature of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()']) assert.ok(header('Permissions-Policy').includes(feature), feature);

// Repositório: nenhum arquivo de ambiente ou chave privada versionado; só a chave de ensaio documentada.
const tracked = cp.execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
assert.deepEqual(tracked.filter(file => /(^|\/)\.env(\.|$)|\.(jks|keystore|p12|pem|key)$/i.test(file)), ['android/app/debug.keystore']);
const gitignore = fs.readFileSync('.gitignore', 'utf8');
for (const rule of ['.env*', '*.jks', '*.keystore']) assert.ok(gitignore.includes(rule), rule);
// Auditoria 08/12/2026 (M6, decisão do dono): link de fora não abre endereço qualquer numa tela com cara de Aldus. A rota reader/web, que
// nenhuma tela usava, foi removida; a única rota com WebView (serviços) só abre os endereços da lista fixa dela.
assert.ok(!fs.existsSync('app/reader/web.tsx'), 'sem a rota reader/web');
assert.doesNotMatch(fs.readFileSync('app/_layout.tsx', 'utf8'), /reader\/web/);
const webRoutes = cp.execFileSync('git', ['ls-files', 'app'], { encoding: 'utf8' }).split('\n')
  .filter(file => /\.tsx$/.test(file) && fs.existsSync(file) && /react-native-webview/.test(fs.readFileSync(file, 'utf8')));
assert.deepEqual(webRoutes, ['app/services/[provider].tsx'], 'só a rota de serviços abre WebView');
assert.match(fs.readFileSync('app/services/[provider].tsx', 'utf8'), /providers\[provider as keyof typeof providers\]/, 'serviços: endereço da lista fixa');
console.log('PASS platform security: nenhuma rota abre endereço vindo do link numa WebView (M6); release sem SYSTEM_ALERT_WINDOW e sem backup do Android (nuvem e transferência entre aparelhos; app.json espelhado), sem HTTP sem criptografia, Web com X-Frame-Options DENY e Permissions-Policy, nenhum .env ou chave privada versionado além da chave de ensaio. Sem build nem deploy.');
