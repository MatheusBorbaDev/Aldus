// Baixos da Biblioteca, do Descobrir e do Sync da auditoria de 08/12/2026 (B25 a B30), um bloco por item. Sem rede, sem aparelho.
// B22 e B23 ficam em `catalog-records` (a tela do catálogo montada), B24 em `collections` e B28 em `saas-quota-driver`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./community-test-loader.cjs')({});
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const passed = [];

(async () => {
  const tab = read('app/(tabs)/library.tsx');
  // B27: ordenar por progresso conta o progresso informado à mão do livro sem arquivo.
  {
    const { libraryBookProgress } = load('src/domain/catalog/recordBook.ts');
    const record = { id: 'record-1', kind: 'record', progress: 0 }, file = { id: 'f', progress: 0.3 };
    assert.equal(libraryBookProgress(record, { manualProgress: { page: 150, totalPages: 200 } }), 0.75);
    assert.equal(libraryBookProgress(record, { manualProgress: { page: 150 } }), 0, 'sem total, nenhum progresso inventado');
    assert.equal(libraryBookProgress(record, undefined), 0); assert.equal(libraryBookProgress(file, { manualProgress: { page: 1, totalPages: 2 } }), 0.3);
    assert.match(tab, /if \(sort === "progress"\) return libraryBookProgress\(second, organization\[second\.id\]\) - libraryBookProgress\(first, organization\[first\.id\]\);/);
    passed.push('B27 ordenar por progresso conta o informado à mão');
  }
  // B25: "Continue lendo" respeita "Ocultar porcentagem e páginas".
  {
    assert.match(tab, /\{card\.author\}\{book\.progress > 0 && !hideCounts \?/); assert.match(tab, /\{book\.progress > 0 && !hideCounts \? <View style=\{\[styles\.shelfTrack/);
    passed.push('B25 "Continue lendo" sem porcentagem quando ocultada');
  }
  // B26: a barra de seleção diz "1 selecionado".
  {
    assert.match(tab, /\{countLabel\(selectedIds\.length, "selecionado", "selecionados"\)\}/);
    passed.push('B26 "1 selecionado"');
  }
  const panel = read('src/presentation/components/LibrarySyncControls.tsx');
  const { countLabel } = load('src/presentation/i18n/ptBR.ts');
  // B29: o painel de sincronização diz "1 livro" e "1 envio".
  {
    assert.match(panel, /label=\{`Confirmar vínculo de \$\{countLabel\(selected\.length,'livro','livros'\)\}`\}/);
    assert.match(panel, /' reservados em '\+countLabel\(sync\.engine\.quota\.usage\.reservedUploads,'envio','envios'\)/);
    assert.equal(countLabel(1, 'livro', 'livros'), '1 livro'); assert.equal(countLabel(1, 'envio', 'envios'), '1 envio');
    passed.push('B29 plurais do painel de sincronização');
  }
  // B30: resolvida a última escolha, a janela fecha.
  {
    assert.equal((panel.match(/setConflicts\(openConflicts\(await sync\.conflicts\(\)\)\)/g) ?? []).length, 2, 'as duas escolhas fecham a janela vazia');
    assert.doesNotMatch(panel, /setConflicts\(await sync\.conflicts\(\)\);\}\)\}/);
    const fn = panel.match(/export function openConflicts<T>\(entries: T\[\]\): T\[\] \| null \{ return (.*?); \}/);
    assert.ok(fn, 'openConflicts'); const openConflicts = new Function('entries', `return ${fn[1]};`);
    assert.equal(openConflicts([]), null); assert.deepEqual(openConflicts([1]), [1]);
    passed.push('B30 a janela de escolhas fecha quando a última é resolvida');
  }
  console.log(`PASS library low bugs: ${passed.join('; ')}.`);
})().catch(error => { console.error(error); process.exit(1); });
