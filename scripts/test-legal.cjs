const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const routeFiles = ["index", "privacy", "terms", "copyright", "licenses", "data", "about", "version"];
for (const route of routeFiles) assert.ok(fs.existsSync(path.join(root, "app", "legal", `${route}.tsx`)), `rota legal ausente: ${route}`);

const layout = read("app/_layout.tsx");
const protectedAt = layout.indexOf("<Stack.Protected");
for (const route of routeFiles) {
  const routeAt = layout.indexOf(`name="legal/${route}"`);
  assert.ok(routeAt > -1 && routeAt < protectedAt, `rota legal/${route} deve ser pública`);
}

const settings = read("src/presentation/screens/SettingsScreen.tsx") + read("app/legal/index.tsx") + read("app/legal/version.tsx");
  for (const label of ["Legal e informações", "Sobre o Aldus Reader", "Política de Privacidade", "Termos de Uso", "Direitos Autorais e Conteúdo", "Licenças de terceiros", "Privacidade e Dados"]) {
  assert.match(settings, new RegExp(label), `item ausente em Ajustes: ${label}`);
}

for (const authFile of ["app/auth/login.tsx", "app/auth/signup.tsx"]) {
  const source = read(authFile);
  assert.match(source, /AuthLegalNotice/);
}
assert.match(read("app/auth/signup.tsx"), /Ao criar uma conta, você declara que leu/);
const authForm = read("src/presentation/components/AuthForm.tsx");
assert.match(authForm, /\/legal\/terms/);
assert.match(authForm, /\/legal\/privacy/);

const content = read("src/legal/legalContent.ts");
const publicLegalText = content + read("src/legal/legalConfig.ts");
assert.equal((content.match(/LOOKUP_DISCLOSURE/g) ?? []).length, 3, "approved lookup text (30/11/2026): defined once, shown in the policy and in the data summary");
assert.ok(content.includes('{ heading: "Fica no dispositivo", bullets: [') && content.split("No Android, a lista das pastas escolhidas para procurar livros e o registro dos arquivos já importados ou ocultos, separados por conta.").length === 2, "approved folder text (30/11/2026), once, exactly as approved");
// 19/11/2026: Gutendex/Gutenberg/BibliON/MEC saíram do app; o catálogo usa Google Books e Open Library (redação aprovada pelo dono).
assert.doesNotMatch(publicLegalText, /Gutendex|Project Gutenberg|BibliON|MEC Livros/, "fontes removidas não são mais citadas");
// 04/12/2026 (textos 0.23 aprovados pelo dono em 03/12): com as turmas ligadas, a Política diz o que o professor vê e os Termos dizem quem pode estar na turma.
if (/SCHOOL_CLASSES_ENABLED = true/.test(read("src/domain/schools/schoolsFeature.ts"))) {
  const content = read("src/legal/legalContent.ts");
  assert.ok(content.includes("se grifou e quantas vezes (nunca o trecho nem as notas)"), "turmas exigem a seção da Política");
  assert.ok(content.includes("Turmas são para alunos de 13 anos ou mais"), "turmas exigem o item dos Termos");
  assert.ok(!content.includes("não oferece meio de enviar seus arquivos a outras pessoas."), "o item 7 não pode negar o envio à turma");
  const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 23), "turmas exigem a versão 0.23");
}
// 03/12/2026 (texto 0.22 aprovado pelo dono): com "Para professores" ligado, a Política diz quais dados do pedido ficam guardados.
if (/SCHOOLS_ENABLED = true/.test(read("src/domain/schools/schoolsFeature.ts"))) {
  assert.ok(read("src/legal/legalContent.ts").includes("Se você pedir para ser professor no Aldus, o nome completo, a escola, a rede"), "pedido de professor exige o texto da Política");
  const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 22), "pedido de professor exige a versão 0.22");
}
// 03/12/2026 (texto 0.21 aprovado pelo dono): com o botão Comprar no app, a Política diz o que a loja recebe e que pode haver comissão.
if (/storeLinks\(/.test(read("src/presentation/components/BookOrganizationModal.tsx"))) {
  assert.ok(read("src/legal/legalContent.ts").includes("Ao tocar em Comprar, o Aldus abre a busca da loja com o título e o autor do livro"), "Comprar exige o texto da Política");
  const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 21), "Comprar exige a versão 0.21");
}
// 03/12/2026 (texto 0.20 aprovado pelo dono): com a sincronização das sessões ligada, a Política diz o que vai e a exclusão diz que elas saem do servidor.
{
  const on = /READING_SESSIONS_SYNC_ENABLED = true/.test(read("src/data/library/ReadingSessionSync.ts")), content = read("src/legal/legalContent.ts");
  if (on) {
    assert.ok(content.includes("a data em que você marca um livro como concluído também são sincronizadas"), "sessões sincronizadas exigem o texto da Política");
    assert.ok(content.includes("as notas, as sessões de leitura e o Estudo sincronizados"), "a exclusão da conta lista as sessões");
    const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 20), "texto das sessões exige a versão 0.20");
  }
}
// 02/12/2026 (texto 0.19 aprovado pelo dono): o tema do app vai para a conta, então a Política precisa dizer isso; a aparência do leitor continua no aparelho.
if (read("src/presentation/components/AccountThemeSync.tsx").includes("updateUser")) {
  for (const expected of ["Tema do aplicativo que você escolher (paleta e modo claro, escuro ou do sistema) e o horário da escolha", "aparência do leitor (letra, margens e cores da página) permanecem no dispositivo; o tema do aplicativo acompanha a conta"]) assert.ok(publicLegalText.includes(expected), `tema na conta sem aviso na Política: ${expected}`);
  const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 19), "texto do tema exige a versão 0.19 ou posterior");
}
for (const expected of ["Supabase", "Google", "Google Books", "Open Library", "o texto selecionado é enviado ao Wikcionário, da Wikimedia", "o texto selecionado é enviado ao Google Tradutor", "somente após a sua confirmação", "nunca o conteúdo nem links de download", "armazenamento local", "Lei nº 13.709/2018", "Lei nº 12.965/2014", "Lei nº 9.610/1998", "c. 1450–1515", "formato octavo", "revisão profissional pendente"]) {
  assert.match(publicLegalText, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `conteúdo esperado ausente: ${expected}`);
}
// 18/12/2026 (texto 0.24 aprovado pelo dono): com o Estudo sincronizado, a Política diz o que vai, e a exclusão diz que ele sai do servidor.
const studySyncOn = /STUDY_SYNC_ENABLED = true/.test(read("src/data/library/StudySync.ts"));
if (studySyncOn) {
  assert.ok(content.includes("export const STUDY_SYNC_DISCLOSURE = \"O que você cria no Estudo também é sincronizado com a conta") && (content.match(/STUDY_SYNC_DISCLOSURE/g) ?? []).length === 2, "Estudo sincronizado exige o texto aprovado, uma vez, na seção 3");
  assert.ok(content.includes("o Estudo sincronizados (decks, flashcards, revisões, vocabulário, fichas e frases de capítulo)"), "a exclusão da conta lista o Estudo");
  const version = read("src/legal/legalConfig.ts").match(/LEGAL_DOCUMENT_VERSION = "(\d+)\.(\d+)"/); assert.ok(version && (+version[1] > 0 || +version[2] >= 24), "Estudo sincronizado exige a versão 0.24");
}
// 04/12/2026: os decks das turmas estão no ar (Política 0.23 seção 12); desde 18/12 (0.24) também o Estudo sincronizado; fora disso, a regra continua.
assert.doesNotMatch(publicLegalText.replace(/Ao entrar numa turma[^"]*/g, "").replace(studySyncOn ? /STUDY_SYNC_DISCLOSURE = "[^"]*"|o Estudo sincronizados \([^)]*\)/g : /$^/g, ""), /flashcard|batalha|deck/i, "dados de Flashcards preparados, mas fora desta implantação funcional, não devem ser anunciados publicamente");
assert.match(read("PROJECT_CONTEXT.md"), /Batalha[\s\S]*Supabase/i, "o contexto único deve manter o tratamento técnico de batalha");
// Fase 1 (antipirataria): o texto não afirma "não distribui" enquanto o acervo embutido existir.
assert.match(content, /não vende nem empresta livros e não oferece meio de enviar seus arquivos a outras pessoas/);
assert.doesNotMatch(publicLegalText, /não distribui livros/);
for (const forbidden of [/\bTODO\b/, /100% segur[oa]/i, /totalmente (em )?conformidade/i, /garantimos? conformidade/i, /inventou o livro de bolso/i]) {
  assert.doesNotMatch(publicLegalText, forbidden, `afirmação pública proibida: ${forbidden}`);
}

const legalScreen = read("src/presentation/components/legal/LegalDocumentScreen.tsx");
for (const expected of ["ScrollView", "router.back", "router.canGoBack", "useAppTheme", "useSafeAreaInsets"]) assert.match(legalScreen, new RegExp(expected.replace(".", "\\.")));
const metadata = read("src/legal/appMetadata.ts");
assert.match(metadata, /Constants\.expoConfig\?\.version/);
assert.match(metadata, /Constants\.nativeBuildVersion/);
assert.doesNotMatch(read("app/legal/version.tsx"), /version:\s*["']\d/);

const pkg = JSON.parse(read("package.json"));
const generated = read("src/legal/thirdPartyNotices.generated.ts");
for (const dependency of Object.keys(pkg.dependencies)) assert.ok(generated.includes(`"name": "${dependency}"`), `dependência ausente dos avisos: ${dependency}`);
// 03/12/2026: as quatro fontes embutidas no leitor (OFL) entram nos avisos com a licença inteira; fora elas, só dependências diretas.
const bundledFonts = ["fonte Atkinson Hyperlegible", "fonte Lora", "fonte Literata", "fonte EB Garamond"];
for (const font of bundledFonts) assert.ok(generated.includes(`"name": "${font}"`), `fonte embutida ausente dos avisos: ${font}`);
assert.ok((generated.match(/SIL OPEN FONT LICENSE Version 1\.1/g) ?? []).length >= 1, "texto da OFL nos avisos");
assert.equal((generated.match(/"name": /g) ?? []).length, Object.keys(pkg.dependencies).length + bundledFonts.length, "o inventário público deve conter apenas dependências diretas de runtime e as fontes embutidas");
const noticesCheck = spawnSync(process.execPath, [path.join(root, "scripts", "generate-third-party-notices.cjs"), "--check"], { cwd: root, encoding: "utf8" });
assert.equal(noticesCheck.status, 0, noticesCheck.stderr || noticesCheck.stdout);

// 25/11/2026 (owner): public contacts are @aldusreader.com.br only; the personal address never ships in the app or site.
{ const walk = d => require('node:fs').readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(tsx?|cjs|json)$/.test(e.name) ? [`${d}/${e.name}`] : []);
  for (const file of [...walk('src'), ...walk('app')]) assert.ok(!/matheusborbaifc/i.test(read(file)), `personal e-mail in ${file}`);
  assert.match(read('src/legal/legalConfig.ts'), /\|\| "contato@aldusreader\.com\.br"/); }
console.log(`Legal PASS: ${routeFiles.length} rotas públicas, conteúdo auditável e ${Object.keys(pkg.dependencies).length} dependências de runtime inventariadas.`);
