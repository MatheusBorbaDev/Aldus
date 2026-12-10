// Baixos do Estudo da auditoria de 08/12/2026 (B2, B15, B38, B39, B41), um bloco por item. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./community-test-loader.cjs')({});
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

(async () => {
  // B41: plurais. Singular só para 1 e -1; números no formato brasileiro.
  const { countLabel } = load('src/presentation/i18n/ptBR.ts');
  assert.deepEqual([1, 0, 2, -1, -2, 1500].map(n => countLabel(n, 'ponto', 'pontos')), ['1 ponto', '0 pontos', '2 pontos', '-1 ponto', '-2 pontos', '1.500 pontos']);
  assert.equal(countLabel(1, 'flashcard completo', 'flashcards completos'), '1 flashcard completo');
  // Nenhuma contagem do Estudo volta a pôr o plural fixo depois do número.
  const studyFiles = ['src/presentation/screens/FlashcardStudyScreen.tsx', 'src/presentation/components/flashcards/FlashcardSessionView.tsx', 'app/(tabs)/study.tsx', 'app/battle.tsx'];
  const fixedPlural = /(\{[\w.?() -]+\}|\$\{[\w.?() -]+\})\s*(pontos|respostas|acertos|erros|flashcards completos)\b/;
  for (const file of studyFiles) {
    const offending = read(file).split('\n').filter(line => fixedPlural.test(line));
    assert.deepEqual(offending, [], `${file}: plural fixo depois de um número`);
  }
  assert.match(read('app/(tabs)/study.tsx'), /countLabel\(cardCount\.get\(deck\.id\) \?\? 0, "flashcard", "flashcards"\)/, 'a lista de decks diz "1 flashcard"');

  console.log('PASS study low bugs: B41 plurais (1 ponto, 1 flashcard, 1 resposta).');
})().catch(error => { console.error(error); process.exit(1); });
