// BUG 20 (onda B2): a última página é a do último conteúdo real, não a de uma margem de seção. O comportamento é provado no
// Chromium (test:reader:reflow:web e test:reader:browser verificam texto visível na última página); aqui travamos o script gerado.
const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
const out = ts.transpileModule(fs.readFileSync('src/presentation/components/EpubReaderDocument.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = {}; new Function('require', 'exports', out)(() => new Proxy({}, { get: (_t, k) => k === '__esModule' ? false : () => '' }), m);
const palette = { background: '#fff', text: '#000', secondaryText: '#555', accent: '#a00', panel: '#fff', separator: '#ddd', onAccent: '#fff' };
const html = m.createEpubReaderDocument([{ id: 'c', title: 't', html: '<p>texto</p>' }], { palette, fontSize: 16, fontFamily: 'Georgia', margin: 20, lineHeight: 1.6, paragraphSpacing: 1, maxWidth: 900 });
assert.match(html, /function lastContentPage\(left, width\)/, 'content-based last page is in the iframe script');
assert.match(html, /\(node\.nodeValue \|\| ""\)\.trim\(\)\.length > 0/, 'non-empty text check survives the template string');
assert.doesNotMatch(html, /\/S\/\.test\(node\.nodeValue/, 'no regex mangled into /S/ by template escaping');
assert.match(html, /var byContent = lastContentPage\(left, width\);\s*if \(byContent > 0\) return byContent;/, 'falls back to section fragments only without content');
// Rolagem (auditoria 08/12/2026, M8): o fim da rolagem é a última página; o comportamento é provado no Chromium (test:reader:browser).
assert.match(html, /function scrollCurrentPage\(\) \{\s*if \(viewport\.scrollTop >= viewport\.scrollHeight - viewport\.clientHeight - 2\) return totalPages;/, 'end of the scroll is the last page');
assert.equal((html.match(/currentPage = scrollCurrentPage\(\);/g) || []).length, 2, 'both scroll reports use it');
// Link de capítulo na Rolagem (auditoria 08/12/2026, M9): o capítulo vai para o topo; provado no Chromium (test:reader:browser).
assert.match(html, /if \(isScrollFlow\(\)\) \{ scrollTargetTop = topForRect\(rect\); window\.goToPage\(pageForRect\(rect\)\); return; \}/, 'chapter link in Rolagem');
// Busca e link #id no modo Páginas (auditoria 08/12/2026, M11): sem rolagem por dentro do viewport; provado no Chromium (test:reader:browser).
assert.match(html, /if \(found\) \{\s*resetPagedScroll\(\);/, 'search resets the inner scroll');
assert.match(html, /var chapter = fragmentTarget\(id\);\s*if \(!chapter\) return;\s*resetPagedScroll\(\);/, '#id links go through the reader');
assert.match(html, /var named = document\.getElementsByName\(id\);/, 'old <a name> notes are found too');
// Busca no EPUB (auditoria 08/12/2026, M37): só durante a busca o texto aceita seleção; provado no Chromium (test:reader:browser).
assert.match(html, /html\.reader-searching, html\.reader-searching body, html\.reader-searching #reader-content, html\.reader-searching #reader-content \* \{\s*user-select: text !important;/, 'search can select the text');
assert.match(html, /root\.classList\.add\("reader-searching"\);\s*try \{\s*found = window\.find\(term/, 'only while searching');
assert.match(html, /\} finally \{\s*root\.classList\.remove\("reader-searching"\);\s*\}/, 'and not selectable again afterwards');
// Generated script must still parse.
const scripts = [...html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map(x => x[1]); assert.ok(scripts.length);
for (const code of scripts) new Function(code);
console.log('PASS reader last page (BUG 20): content-based total in the generated iframe script, escape-safe text check, fragment fallback, script parses.');
