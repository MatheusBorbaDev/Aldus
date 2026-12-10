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

  // B3: o endereço do arquivo só é criado se o leitor ainda estiver aberto; a limpeza, que já rodou, não o liberaria.
  {
    const screen = read('src/presentation/screens/ReaderScreen.tsx');
    const creations = [...screen.matchAll(/URL\.createObjectURL\(file\)/g)];
    assert.equal(creations.length, 2, 'EPUB e PDF guardados no navegador');
    for (const match of creations) assert.match(screen.slice(match.index - 60, match.index), /if \(!active\) return;\s*objectUrl = $/, 'checa se o leitor ainda está aberto logo antes de criar');
    assert.match(screen, /if \(objectUrl\) URL\.revokeObjectURL\(objectUrl\);/, 'a limpeza libera o que foi criado');
    passed.push('B3 sem endereço de arquivo criado depois de sair');
  }
  // B5: a falha ao desenhar uma página não fica no livro todo; B9: o Worker do pdf.js de cada documento é encerrado.
  {
    const viewer = read('src/presentation/components/PdfPageViewer.web.tsx');
    const pageEffect = viewer.slice(viewer.indexOf('const renderTasks'), viewer.indexOf('const isDouble'));
    assert.match(pageEffect, /setLoading\(true\);[\s\S]*setFailed\(false\);/, 'cada página desenhada começa sem o erro da anterior');
    passed.push('B5 erro de uma página não fica no livro todo');
    const documentEffect = viewer.slice(viewer.indexOf('let task: PDFDocumentLoadingTask'), viewer.indexOf('}, [uri, pageMode]);'));
    assert.match(documentEffect, /worker = new Worker\(/, 'o Worker fica guardado no efeito do documento');
    assert.match(documentEffect, /return \(\) => \{[\s\S]*task\.destroy\(\)[\s\S]*created\.terminate\(\)/, 'fechar ou trocar o documento encerra o Worker depois de destruir a tarefa');
    assert.match(documentEffect, /catch \{[\s\S]*GlobalWorkerOptions\.workerPort = null;/, 'sem Worker novo, não reaproveita a porta de um encerrado');
    passed.push('B9 Worker do pdf.js encerrado ao fechar');
  }
  // B7: prévia aberta com o PDF esperando OCR diz o que fazer; B8: ilustrações somadas até aqui, com plural certo.
  {
    const { reflowProgressLabel } = load('src/presentation/components/PdfReflowProcessorProps.ts');
    const waiting = reflowProgressLabel({ stage: 'awaiting-ocr', currentPage: 0, totalPages: 12 });
    assert.doesNotMatch(waiting, /Extraindo página 0/); assert.match(waiting, /reconhecimento de texto/);
    passed.push('B7 prévia esperando OCR');
    assert.match(reflowProgressLabel({ stage: 'extracting', currentPage: 3, totalPages: 10, imageCount: 1 }), /· 1 ilustração até aqui$/);
    assert.match(reflowProgressLabel({ stage: 'extracting', currentPage: 3, totalPages: 10, imageCount: 0 }), /· 0 ilustrações até aqui$/);
    const web = read('src/presentation/components/PdfReflowProcessor.web.tsx');
    assert.match(web, /imagesSeen \+= content\.images\.length;\s*update\(\{ stage: "extracting", currentPage: pageNumber, totalPages: pdf\.numPages, imageCount: imagesSeen \}\)/, 'site: soma as páginas');
    passed.push('B8 ilustrações somadas e no singular');
  }
  // B10: o capítulo do grifo e do flashcard é o da âncora, não o da página aberta. B11: restaurar a cópia mantém o "Fixado".
  {
    const study = load('src/domain/usecases/StudyHighlights.ts');
    const chapters = [{ id: 'c1', title: 'I · Do título' }, { id: 'c2', title: 'II · Do livro' }, { id: 'c3', title: '  ' }];
    const anchor = chapterId => ({ version: 1, kind: 'epub-text', chapterId, start: 0, end: 5, quote: 'olhos', prefix: '', suffix: '', path: [0] });
    assert.equal(study.anchorChapterTitle(anchor('c1'), chapters, 'II · Do livro'), 'I · Do título', 'a âncora manda, não a tela');
    assert.equal(study.anchorChapterTitle(anchor('fora'), chapters, 'II · Do livro'), 'II · Do livro', 'capítulo fora da lista: o da tela');
    assert.equal(study.anchorChapterTitle(anchor('c3'), chapters, null), null, 'título vazio não conta');
    const screen = read('src/presentation/screens/ReaderScreen.tsx');
    assert.match(screen, /createStudyHighlight\(\{ bookId, anchor, chapterTitle: chapterOf\(anchor\) \?\? "", color/);
    assert.match(screen, /setFlashcardPassage\(\{ anchor, text, chapterTitle: chapterOf\(anchor\) \}\)/);
    passed.push('B10 capítulo pela âncora');
    const book = { id: 'b1', title: 'Dom Casmurro', author: 'Machado', fileHash: null };
    const pinned = study.createStudyHighlight({ bookId: 'b1', anchor: anchor('c1'), chapterTitle: 'I', color: 'yellow', id: 'h1', now: 1 });
    const plain = study.createStudyHighlight({ bookId: 'b1', anchor: anchor('c2'), chapterTitle: 'II', color: 'green', id: 'h2', now: 2 });
    const restored = study.parseStudyHighlightsBackup(study.exportStudyHighlights(book, [{ ...pinned, pinned: true }, { ...plain, pinned: 'sim' }]), book);
    assert.deepEqual(restored.map(h => h.pinned), [true, undefined], 'fixado volta; valor estranho não vira fixado');
    passed.push('B11 restaurar mantém Fixado');
  }
  // B12: no site sem Web Share, compartilhar o cartão copia o texto e o leitor avisa; com Web Share, usa a janela do navegador.
  {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const setNavigator = value => Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
    try {
      const copied = [], sharedTexts = [];
      setNavigator({ clipboard: { writeText: async text => { copied.push(text); } } });
      const { shareMessage } = load('src/presentation/services/exportFile.ts');
      assert.equal(await shareMessage('25 min de leitura'), 'copied'); assert.deepEqual(copied, ['25 min de leitura']);
      setNavigator({ share: async data => { sharedTexts.push(data.text); }, clipboard: { writeText: async text => { copied.push(text); } } });
      assert.equal(await shareMessage('plano'), 'shared'); assert.deepEqual(sharedTexts, ['plano']); assert.equal(copied.length, 1);
      setNavigator({ share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }, clipboard: { writeText: async text => { copied.push(text); } } });
      assert.equal(await shareMessage('cancelado'), 'cancelled'); assert.equal(copied.length, 1, 'desistir não copia');
      setNavigator({ clipboard: { writeText: async () => { throw new Error('negado'); } } });
      await assert.rejects(shareMessage('x'), /não permitiu copiar/);
    } finally { if (original) Object.defineProperty(globalThis, 'navigator', original); }
    const screen = read('src/presentation/screens/ReaderScreen.tsx');
    assert.match(screen, /result === "copied"\) setReflowFeedback\("Texto copiado\. Cole onde quiser compartilhar\."\)/);
    assert.equal((screen.match(/onShare=\{[^}]*shareCard\(/g) ?? []).length, 2, 'cartão de foco e de marcos');
    passed.push('B12 compartilhar no site sem Web Share copia e avisa');
  }
  // B14: no site, marcadores e grifos na ordem do Android (mais recentes primeiro); o painel lateral do PC põe os fixados no topo.
  {
    const rows = { bookmarks: [{ id: 'm1', bookId: 'b1', createdAt: 1 }, { id: 'm3', bookId: 'b1', createdAt: 3 }, { id: 'x', bookId: 'b2', createdAt: 9 }, { id: 'm2', bookId: 'b1', createdAt: 2 }],
      highlights: [{ id: 'h2', bookId: 'b1', createdAt: 5 }, { id: 'h1', bookId: 'b1', createdAt: 5 }, { id: 'h0', bookId: 'b1', createdAt: 1 }] };
    const store = { webGetAllPersistent: async name => rows[name] ?? [] };
    for (const key of ['webGet', 'webGetAll', 'webPut', 'webGetPersistent', 'webSaveBookPersistent', 'webReplaceChaptersPersistent', 'webPutPersistent', 'webDeletePersistent', 'webImportStudyPersistent']) store[key] = async () => undefined;
    const STORE_SPECIFIER = require('node:fs').readFileSync('src/data/repositories/IndexedDbRepositories.ts', 'utf8').match(/webImportStudyPersistent \} from "([^"]+)"/)[1];
    const repos = require('./community-test-loader.cjs')({ [STORE_SPECIFIER]: store })('src/data/repositories/IndexedDbRepositories.ts');
    assert.deepEqual((await new repos.IndexedDbBookmarkRepository().listByBookId('b1')).map(item => item.id), ['m3', 'm2', 'm1']);
    assert.deepEqual((await new repos.IndexedDbHighlightRepository().listByBookId('b1')).map(item => item.id), ['h1', 'h2', 'h0'], 'empate pelo id');
    assert.match(read('src/presentation/components/reader/ReaderSidePanel.tsx'), /\{orderHighlights\(highlights\)\.map\(highlight =>/, 'painel do PC: fixados primeiro, como o painel do livro');
    passed.push('B14 ordem dos marcadores igual no site e fixados no topo do painel do PC');
  }
  console.log(`PASS reader low bugs: ${passed.join('; ')}.`);
})().catch(error => { console.error(error); process.exit(1); });
