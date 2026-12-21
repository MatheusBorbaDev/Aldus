// Sistema de design, tela por tela (item 3 do levantamento de 18/12, iniciado em 21/12/2026): as telas já migradas usam os papéis de
// `typography` (src/ui/tokens.ts) e não voltam a ter tamanho de letra solto. Tela nova já nasce nos papéis.
const assert = require('node:assert/strict');
const fs = require('node:fs');
// 21/12/2026, 5ª leva: todas as telas (.tsx de app/ e src/) migraram; a lista deu lugar a uma varredura do app inteiro.
// Exceções desenhadas à parte, cada uma com motivo: arte da abertura, cartão de livro (papéis com ajuste fino), números da
// figura (sem escala de fonte, dentro do alvo) e estrelas da nota (símbolo, não texto).
const EXCEPTIONS = new Set([
  'src/presentation/components/AppLoadingScreen.tsx', 'src/presentation/components/BookCard.tsx',
  'src/presentation/components/flashcards/FigureView.tsx', 'src/presentation/components/BookOrganizationModal.tsx',
]);
const path = require('node:path');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.posix.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
});
const screens = [...walk('app'), ...walk('src')];
assert(screens.length > 150, `varredura encontrou poucas telas (${screens.length})`);
for (const file of EXCEPTIONS) assert(fs.existsSync(file), `exceção sem arquivo: ${file}`);
const loose = [];
for (const file of screens) {
  if (EXCEPTIONS.has(file)) continue;
  const source = fs.readFileSync(file, 'utf8');
  for (const [index, line] of source.split(/\r?\n/).entries()) if (/fontSize\s*:\s*\d/.test(line)) loose.push(`${file}:${index + 1}`);
}
assert.deepEqual(loose, [], `tamanho de letra solto; use um papel de typography:\n${loose.join('\n')}`);
// Os papéis continuam sendo os nove do contrato, todos com tamanho e entrelinha.
const tokens = fs.readFileSync('src/ui/tokens.ts', 'utf8');
for (const role of ['display', 'title', 'heading', 'subheading', 'body', 'bodySmall', 'label', 'caption', 'overline'])
  assert.match(tokens, new RegExp(`\\b${role}: \\{[^}]*fontSize: \\d+, lineHeight: \\d+`), role);
console.log(`PASS design adoption: ${screens.length - EXCEPTIONS.size} telas sem tamanho de letra solto (${EXCEPTIONS.size} exceções desenhadas à parte)`);
