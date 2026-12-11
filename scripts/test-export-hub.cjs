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
  let items = byId(exportHubItems({ highlights: { books: 3, highlights: 12, notes: 1, bookmarkNotes: 0 }, libraryBooks: 1, signedIn: true }));
  assert.equal(items.highlights.summary, '3 livros · 12 grifos · 1 nota'); assert.equal(items.highlights.blocked, null);
  assert.deepEqual(items.highlights.formats, ['Markdown', 'CSV (Readwise)', 'Texto', 'Word', 'PDF']);
  assert.equal(items.library.summary, '1 livro'); assert.deepEqual(items.library.formats, ['CSV (Goodreads)']); assert.equal(items.organization.blocked, null);
  items = byId(exportHubItems({ highlights: null, libraryBooks: null, signedIn: false }));
  assert.equal(items.highlights.summary, null, 'sem leitura, nada de zero'); assert.equal(items.highlights.blocked, null); assert.equal(items.library.summary, null);
  assert.equal(items.organization.blocked, 'Entre na conta para exportar a organização.');
  items = byId(exportHubItems({ highlights: { books: 0, highlights: 0, notes: 0, bookmarkNotes: 0 }, libraryBooks: 0, signedIn: true }));
  assert.equal(items.highlights.blocked, 'Nenhum grifo ou nota de marcador ainda.'); assert.equal(items.library.blocked, 'A biblioteca está vazia.');
  items = byId(exportHubItems({ highlights: { books: 1, highlights: 0, notes: 0, bookmarkNotes: 2 }, libraryBooks: 4, signedIn: true }));
  assert.equal(items.highlights.blocked, null, 'só notas de marcador ainda exportam'); assert.ok(items.highlights.summary.endsWith('2 notas de marcador'));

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
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ session }) },
    '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: props => h('HighlightExportModal', props) },
    '@/src/presentation/services/highlightExport': { loadHighlightExport: id => { assert.equal(id, null, 'todos os livros'); return highlights(); } },
    '@/src/presentation/services/libraryCsvExport': { libraryCsvCount: () => count(), exportLibraryCsv: () => csv() },
  });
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
  assert.ok(texts().includes('O armazenamento do aparelho está cheio ou indisponível.'), texts());
  assert.equal(button('Escolher formato e exportar').props.disabled, true); assert.ok(button('Tentar de novo'));
  highlights = async () => []; await press('Tentar de novo');
  assert.ok(texts().includes('Nenhum grifo ou nota de marcador ainda.'));
  await press('Abrir exportação dos dados'); assert.deepEqual(routes, ['/legal/data']);
  await act(async () => tree.unmount());
  console.log('PASS export hub: grifos (5 formatos), lista da biblioteca (CSV Goodreads) e organização (JSON) com contagem antes de gerar; "Contando…" sem leitura, motivo quando vazio ou sem conta; falha com causa e "Tentar de novo"; o modal de grifos abre para todos os livros.');
})().catch(error => { console.error(error); process.exit(1); });
