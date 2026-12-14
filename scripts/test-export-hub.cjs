// Hub "Exportar" (plano Bitlab, Onda 2, B3): cada exportação diz o que sai, em que formato e quanto antes de gerar; contagem não lida
// é "Contando…" (nunca zero); vazio e sem conta explicam o motivo; falha diz o que houve e oferece tentar de novo. Tela real, sem rede.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;

(async () => {
  const { exportHubItems } = require('./community-test-loader.cjs')({})('src/domain/export/exportHub.ts');
  const byId = items => Object.fromEntries(items.map(item => [item.id, item]));
  let items = byId(exportHubItems({ highlights: { books: 3, highlights: 12, notes: 1, bookmarkNotes: 0 }, libraryBooks: 1, reading: { days: 1, books: 2, since: null }, signedIn: true }));
  assert.equal(items.highlights.summary, '3 livros · 12 grifos · 1 nota'); assert.equal(items.highlights.blocked, null);
  assert.deepEqual(items.highlights.formats, ['Markdown', 'CSV (Readwise)', 'Texto', 'Word', 'PDF']);
  assert.equal(items.library.summary, '1 livro'); assert.deepEqual(items.library.formats, ['CSV (Goodreads)']); assert.equal(items.organization.blocked, null);
  items = byId(exportHubItems({ highlights: null, libraryBooks: null, reading: { days: 0, books: 0, since: null }, signedIn: false }));
  assert.equal(items.highlights.summary, null, 'sem leitura, nada de zero'); assert.equal(items.highlights.blocked, null); assert.equal(items.library.summary, null);
  assert.equal(items.organization.blocked, 'Entre na conta para exportar a organização.');
  items = byId(exportHubItems({ highlights: { books: 0, highlights: 0, notes: 0, bookmarkNotes: 0 }, libraryBooks: 0, reading: { days: 0, books: 0, since: null }, signedIn: true }));
  assert.equal(items.highlights.blocked, 'Nenhum grifo ou nota de marcador ainda.'); assert.equal(items.library.blocked, 'A biblioteca está vazia.');
  items = byId(exportHubItems({ highlights: { books: 1, highlights: 0, notes: 0, bookmarkNotes: 2 }, libraryBooks: 4, reading: null, signedIn: true }));
  assert.equal(items.highlights.blocked, null, 'só notas de marcador ainda exportam'); assert.ok(items.highlights.summary.endsWith('2 notas de marcador'));

  assert.equal(items.reading.summary, null, 'sem leitura da contagem, nada de zero'); assert.equal(items.reading.blocked, null);
  const reading = (value, signedIn = true) => byId(exportHubItems({ highlights: null, libraryBooks: null, reading: value, signedIn })).reading;
  assert.equal(reading({ days: 1, books: 2, since: null }).summary, '1 dia com leitura · 2 livros');
  assert.equal(reading({ days: 3, books: 1, since: new Date(2026, 2, 5, 12).getTime() }).summary, '3 dias com leitura · 1 livro · desde 05/03/2026', 'histórico cortado diz desde quando');
  const decks = (value, signedIn = true) => byId(exportHubItems({ highlights: null, libraryBooks: null, reading: null, decks: value, signedIn })).decks;
  assert.equal(decks({ decks: 2, cards: 1 }).summary, '2 decks · 1 flashcard'); assert.equal(decks(null).summary, null); assert.equal(decks({ decks: 1, cards: 0 }).blocked, 'Nenhum flashcard ainda.');
  assert.deepEqual([decks(undefined), decks({ decks: 1, cards: 1 }, false)], [undefined, undefined], 'sem flashcards na conta, o item não aparece');
  assert.equal(reading({ days: 0, books: 0, since: null }).blocked, 'Nenhuma leitura medida ainda.');
  assert.deepEqual([reading({ days: 0, books: 0, since: null }, false).blocked, reading({ days: 0, books: 0, since: null }, false).summary], ['Entre na conta para exportar o tempo de leitura.', null]);

  // Planilha do tempo: pelo serviço real, com sessões de dois dias, livro removido, autor desconhecido e título que a planilha leria como fórmula.
  const at = (day, hour) => new Date(2026, 11, day, hour).getTime(), files = []; let saved = 'saved', checked = 0;
  const session1 = (id, bookId, day, hour, activeSeconds) => ({ id, bookId, startedAt: at(day, hour), endedAt: at(day, hour) + activeSeconds * 1000, activeSeconds });
  const sessions = [session1('1', 'a', 12, 9, 3599), session1('2', 'a', 12, 20, 3), session1('3', 'b', 10, 9, 59), session1('4', 'x', 12, 22, 90061), session1('5', 'a', 11, 9, 0)];
  let userId = 'u1';
  const service = require('./community-test-loader.cjs')({
    '@/src/presentation/services/dependencies': { appDependencies: { readingSessions: { list: async () => sessions, historyStart: async () => 123 },
      bookRepository: { listActive: async () => [{ id: 'a', title: 'Amor; "e" outros', author: ' Machado; Assis ' }, { id: 'b', title: '=SOMA(1)', author: null }] } } },
    '@/src/presentation/services/bookDisplay': { readableBookTitle: book => book.title },
    '@/src/presentation/services/exportFile': { saveTextFile: async (...args) => { files.push(args); return saved; } },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ userId, check: () => { checked++; } }) } },
  })('src/presentation/services/readingTimeExport.ts');
  assert.deepEqual({ ...await service.readingTimeCount() }, { days: 2, books: 3, since: 123 }, 'sessão sem tempo não conta');
  assert.match(await service.exportReadingTime(), /^Tempo de leitura exportado/); assert.ok(checked >= 2, 'troca de conta é conferida');
  assert.match(files[0][0], /^aldus-tempo-de-leitura-\d{4}-\d{2}-\d{2}\.csv$/); assert.equal(files[0][1], 'text/csv');
  assert.equal(files[0][2], ['\uFEFFData;Livro;Autor;Tempo de leitura;Sessões', "2026-12-10;'=SOMA(1);;0:00:59;1",
    '2026-12-12;Livro removido da biblioteca;;25:01:01;1', '2026-12-12;"Amor; ""e"" outros";"Machado; Assis";1:00:02;2', ''].join('\r\n'));
  saved = 'cancelled'; assert.equal(await service.exportReadingTime(), null, 'desistir de salvar não é sucesso');
  userId = null; assert.deepEqual({ ...await service.readingTimeCount() }, { days: 0, books: 0, since: null });

  // Tela real.
  const routes = [], exported = []; let highlights = async () => [{ title: 'Dom Casmurro', author: 'Machado', highlights: [{ text: 'a', note: 'n' }, { text: 'b', note: '' }], bookmarkNotes: [] }];
  let count = async () => 7, csv = async () => { exported.push('csv'); return 'Lista da biblioteca exportada.'; }, session = null;
  const Text = props => h('Text', props, props.children);
  const loader = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { StyleSheet: { create: s => s }, View: props => h('View', props, props.children) },
    'expo-router': { router: { push: to => routes.push(to) } },
    '@/src/ui': { AppText: Text, Button: props => h('Button', props), Screen: props => h('Screen', props, props.header, props.children), ScreenHeader: props => h('Header', props), radius: { lg: 8 }, space: { xs: 2, sm: 4, md: 8, lg: 12 } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { border: '#ccc', surface: '#fff', danger: '#a00' } }) },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ session, canUse: () => true }) },
    '@/src/data/local/FlashcardRepository': { flashcardsForUser: id => { assert.equal(id, 'u1'); return { load: () => study() }; } },
    '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: props => h('HighlightExportModal', props) },
    '@/src/presentation/services/highlightExport': { loadHighlightExport: id => { assert.equal(id, null, 'todos os livros'); return highlights(); } },
    '@/src/presentation/services/libraryCsvExport': { libraryCsvCount: () => count(), exportLibraryCsv: () => csv() },
    '@/src/presentation/services/readingTimeExport': { readingTimeCount: async () => ({ days: 2, books: 1, since: null }), exportReadingTime: () => time() },
  });
  let study = async () => ({ decks: [{}], cards: [{}, {}] });
  let time = async () => { exported.push('tempo'); return 'Tempo de leitura exportado.'; };
  const { ExportHubScreen } = loader('src/presentation/screens/ExportHubScreen.tsx');
  let tree; await act(async () => { tree = create(h(ExportHubScreen)); });
  const texts = () => tree.root.findAllByType('Text').map(node => [].concat(node.props.children).join('')).join('\n');
  const button = label => tree.root.findAll(n => n.type === 'Button' && n.props.label === label)[0];
  const press = async label => act(async () => button(label).props.onPress());
  assert.ok(texts().includes('1 livro · 2 grifos · 1 nota') && texts().includes('7 livros') && texts().includes('Entre na conta para exportar a organização.'));
  assert.equal(button('Abrir exportação dos dados').props.disabled, true, 'sem conta, a organização não abre');
  await press('Escolher formato e exportar'); assert.equal(tree.root.findAllByType('HighlightExportModal').length, 1);
  await act(async () => tree.root.findByType('HighlightExportModal').props.onClose()); assert.equal(tree.root.findAllByType('HighlightExportModal').length, 0);
  await press('Exportar CSV'); assert.deepEqual(exported, ['csv']); assert.ok(texts().includes('Lista da biblioteca exportada.'));
  csv = async () => { throw new TypeError('Failed to fetch'); }; await press('Exportar CSV');
  assert.ok(texts().includes('Sem conexão com o servidor. Confira a internet e tente de novo.'), 'falha com causa, sem texto técnico');
  await act(async () => tree.unmount());
  // Falha ao contar: diz o motivo e oferece tentar de novo; com conta, a organização abre /legal/data.
  highlights = async () => { throw new Error('IndexedDB: InvalidStateError'); }; session = { user: { id: 'u1' } };
  await act(async () => { tree = create(h(ExportHubScreen)); });
  assert.ok(texts().includes('O armazenamento do aparelho está cheio ou indisponível.'), texts()); assert.ok(texts().includes('1 deck · 2 flashcards'));
  await press('Escolher o deck no Estudo'); assert.deepEqual(routes.splice(0), ['/study']);
  assert.equal(button('Escolher formato e exportar').props.disabled, true); assert.ok(button('Tentar de novo'));
  exported.length = 0; await press('Exportar planilha'); assert.deepEqual(exported, ['tempo'], 'não gera a lista da biblioteca'); assert.ok(texts().includes('Tempo de leitura exportado.'));
  time = async () => null; await press('Exportar planilha'); assert.ok(!texts().includes('Tempo de leitura exportado.'), 'desistir não confirma'); assert.equal(button('Exportar planilha').props.disabled, false);
  highlights = async () => []; await press('Tentar de novo');
  assert.ok(texts().includes('Nenhum grifo ou nota de marcador ainda.'));
  await press('Abrir exportação dos dados'); assert.deepEqual(routes, ['/legal/data']);
  await act(async () => tree.unmount());
  console.log('PASS export hub: grifos (5 formatos), lista da biblioteca (CSV Goodreads), tempo de leitura (CSV por dia e livro) e organização (JSON) com contagem antes de gerar; "Contando…" sem leitura, motivo quando vazio ou sem conta; falha com causa e "Tentar de novo"; o modal de grifos abre para todos os livros.');
})().catch(error => { console.error(error); process.exit(1); });
