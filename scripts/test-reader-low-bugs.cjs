// Baixos do leitor e do PDF da auditoria de 08/12/2026 (B1, B3 a B14), um bloco por item. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./community-test-loader.cjs')({});
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const passed = [];

(async () => {
  // B1: aviso das marcações que não acharam lugar, com plural certo e só as partes que existem.
  {
    const { highlightPlacementNotice } = load('src/presentation/i18n/ptBR.ts');
    const tail = '. As notas continuam disponíveis; não foram reposicionadas.';
    assert.equal(highlightPlacementNotice(0, 0), null);
    assert.equal(highlightPlacementNotice(1, 0), '1 grifo sem trecho' + tail);
    assert.equal(highlightPlacementNotice(0, 1), '1 grifo ambíguo' + tail);
    assert.equal(highlightPlacementNotice(2, 1), '2 grifos sem trecho e 1 ambíguo' + tail);
    assert.equal(highlightPlacementNotice(1, 3), '1 grifo sem trecho e 3 ambíguos' + tail);
    assert.match(read('src/presentation/screens/ReaderScreen.tsx'), /highlightPlacementNotice\(result\.missing \?\? 0, result\.ambiguous \?\? 0\)/);
    passed.push('B1 plural do aviso dos grifos');
  }

  console.log(`PASS reader low bugs: ${passed.join('; ')}.`);
})().catch(error => { console.error(error); process.exit(1); });
