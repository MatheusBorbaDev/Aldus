// Grade de dados (plano Bitlab, Onda 2, B2): 500 linhas, colunas, densidade e ordem guardadas por conta, seleção da lista filtrada, contagem
// do lote igual ao que é entregue às ações e à exportação, tabela no PC e cartões no celular, setas do teclado. Componente real.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, loader = require('./community-test-loader.cjs');
const grid = loader({})('src/domain/grid/dataGrid.ts');
const rules = [{ id: 'name', required: true, sort: row => row.name }, { id: 'size', sort: row => row.size }, { id: 'extra', hiddenAtFirst: true }];

// 1. Ordem: números como números, sem acento, sem valor no fim nos dois sentidos, empate mantém a ordem recebida.
const rows = [{ k: 1, name: 'Érico', size: 10 }, { k: 2, name: 'ana', size: null }, { k: 3, name: 'Livro 10', size: 9 }, { k: 4, name: 'Livro 2', size: 10 }];
const order = sort => grid.sortGridRows(rows, rules, sort).map(row => row.k);
assert.deepEqual(order(null), [1, 2, 3, 4]); assert.deepEqual(order({ column: 'name', descending: false }), [2, 1, 4, 3]);
assert.deepEqual(order({ column: 'size', descending: false }), [3, 1, 4, 2]); assert.deepEqual(order({ column: 'size', descending: true }), [1, 4, 3, 2]); assert.deepEqual(order({ column: 'extra', descending: false }), [1, 2, 3, 4]);
// 2. Estado: três toques; coluna obrigatória não some; o guardado que não existe mais cai fora.
let state = grid.initialGridState(rules); assert.deepEqual(state, { hidden: ['extra'], density: 'comfortable', sort: null });
state = grid.cycleSort(state, 'size'); assert.deepEqual(state.sort, { column: 'size', descending: false }); state = grid.cycleSort(state, 'size'); assert.equal(state.sort.descending, true); assert.equal(grid.cycleSort(state, 'size').sort, null);
assert.deepEqual(grid.toggleColumn(state, rules[0]).hidden, ['extra']); assert.deepEqual(grid.toggleColumn(state, rules[2]).hidden, []); assert.deepEqual(grid.toggleColumn(state, rules[1]).hidden, ['extra', 'size']);
assert.deepEqual(grid.parseGridState({ hidden: ['name', 'sumiu', 'size', 'size', 4], density: 'x', sort: { column: 'extra' } }, rules), { hidden: ['size'], density: 'comfortable', sort: null });
for (const bad of [null, 'x', [], 7]) assert.deepEqual(grid.parseGridState(bad, rules), grid.initialGridState(rules));
// 3. Seleção só conta o que está na lista.
assert.deepEqual(grid.selectedRows(rows, row => String(row.k), new Set(['2', '99'])).map(row => row.k), [2]); assert.equal(grid.toggleAll(rows, row => String(row.k), new Set(['1'])).size, 4); assert.equal(grid.toggleAll(rows, row => String(row.k), new Set(['1', '2', '3', '4'])).size, 0);

(async () => {
  const stored = new Map(), batches = [], opened = []; let account = 'A';
  const load = loader({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    '@react-native-async-storage/async-storage': { getItem: async key => stored.get(key) ?? null, setItem: async (key, value) => { stored.set(key, value); } },
    'react-native': { Platform: { OS: 'web' }, Pressable: 'Pressable', StyleSheet: { create: s => s, hairlineWidth: 1 }, useWindowDimensions: () => ({ width: 1280 }), View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/ui': { ActionMenu: props => props.visible ? h('Menu', props) : null, AppText: props => h('Text', props, props.children), Button: props => h('Button', props), radius: {}, space: {}, touchTarget: 44 },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: {} }) },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { get userId() { return account; } } },
  });
  const { DataGrid } = load('src/presentation/components/DataGrid.tsx');
  const many = Array.from({ length: 500 }, (_, i) => ({ id: 'r' + i, name: 'Linha ' + (500 - i), size: i % 7, extra: 'x' + i }));
  const columns = [{ id: 'name', label: 'Nome', flex: 2, required: true, text: row => row.name, sort: row => row.name }, { id: 'size', label: 'Tamanho', flex: 1, text: row => row.size ? String(row.size) : null, sort: row => row.size }, { id: 'extra', label: 'Extra', flex: 1, hiddenAtFirst: true, text: row => row.extra }];
  const ui = list => h(DataGrid, { screen: 'annotations', columns, rows: list, keyOf: row => row.id, labelOf: row => 'Abrir ' + row.name, onOpen: row => opened.push(row.id), noun: ['linha', 'linhas'], batch: (picked, clear) => { batches.push(picked); return h('Button', { label: 'Agir', onPress: clear }); } });
  let tree; await act(async () => { tree = create(ui(many)); });
  const texts = () => tree.root.findAllByType('Text').map(node => [].concat(node.props.children).join('')); const has = text => texts().some(value => value.includes(text));
  const press = async (type, name) => act(async () => tree.root.findAll(node => node.type === type && (node.props.accessibilityLabel === name || node.props.label === name))[0].props.onPress());
  const open = () => tree.root.findAll(node => node.type === 'Pressable' && node.props.testID === 'grid-open');
  assert.equal(open().length, 50); assert.ok(has('50 de 500 linhas')); assert.ok(!has('x0')); assert.ok(has('—'), 'sem valor não vira zero');
  await press('Button', 'Mostrar mais 50'); assert.equal(open().length, 100);
  await press('Pressable', 'Ordenar por Nome'); assert.equal(open()[0].props.accessibilityLabel, 'Abrir Linha 1'); assert.equal(open()[1].props.accessibilityLabel, 'Abrir Linha 2');
  // Marcar todas vale para as 500; a barra, as ações e a contagem são a mesma lista.
  await press('Pressable', 'Marcar 500 linhas'); assert.ok(has('500 linhas marcadas')); assert.equal(batches.at(-1).length, 500);
  await press('Pressable', 'Marcar Abrir Linha 1'); assert.ok(has('499 linhas marcadas')); assert.equal(batches.at(-1).length, 499); assert.equal(tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === 'Marcar 500 linhas')[0].props['aria-checked'], 'mixed');
  await act(async () => tree.update(ui(many.slice(0, 3)))); assert.ok(has('3 linhas marcadas'), 'o filtro reduz o lote ao que está na tela'); assert.equal(batches.at(-1).length, 3);
  await press('Button', 'Agir'); assert.ok(!has('marcadas')); open()[0].props.onPress(); assert.equal(opened.length, 1);
  // Colunas e densidade guardadas por conta.
  await press('Button', 'Colunas e espaçamento'); const menu = () => tree.root.findByType('Menu').props.items; assert.deepEqual(menu().map(item => item.key), ['size', 'extra', 'density']);
  await act(async () => menu().find(item => item.key === 'extra').onPress()); await act(async () => menu().find(item => item.key === 'density').onPress()); assert.ok(has('x0'));
  assert.deepEqual(JSON.parse(stored.get('@aldus/grid.v1:annotations:A')), { hidden: [], density: 'compact', sort: { column: 'name', descending: false } });
  await act(async () => tree.unmount()); await act(async () => { tree = create(ui(many)); }); assert.ok(has('x499'), 'volta como ficou'); assert.equal(open()[0].props.accessibilityLabel, 'Abrir Linha 1');
  await act(async () => tree.unmount()); account = 'B'; await act(async () => { tree = create(ui(many)); }); assert.equal(open()[0].props.accessibilityLabel, 'Abrir Linha 500', 'conta B começa do zero'); assert.ok(!has('x499'));
  // Setas do teclado.
  const table = tree.root.findAll(node => node.props.testID === 'data-grid')[0]; let focused = null, prevented = 0;
  const line = (index, all) => ({ get nextElementSibling() { return all[index + 1]; }, get previousElementSibling() { return all[index - 1]; }, querySelector: selector => ({ focus: () => { focused = [index, selector]; } }) });
  const lines = []; lines.push(line(0, lines), line(1, lines));
  const control = { getAttribute: () => 'grid-check', closest: selector => selector.includes('grid-row') ? lines[0] : control };
  table.props.onKeyDown({ key: 'ArrowDown', target: control, preventDefault: () => prevented++ }); assert.deepEqual(focused, [1, "[data-testid='grid-check']"]); table.props.onKeyDown({ key: 'Tab', target: control, preventDefault: () => prevented++ }); assert.equal(prevented, 1);
  table.props.onKeyDown({ key: 'ArrowUp', target: control, preventDefault: () => prevented++ }); assert.equal(prevented, 1, 'na primeira linha, a seta segue a página');
  // Celular: cartões; tocar abre; "Selecionar" passa a marcar.
  const width = value => act(async () => tree.root.findAll(node => node.type === 'View' && node.props.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: value } } }));
  await width(350); assert.equal(tree.root.findAll(node => node.props.testID === 'data-grid').length, 0); assert.ok(has('Tamanho: —'));
  await press('Pressable', 'Abrir Linha 500'); assert.equal(opened.length, 2); await press('Button', 'Selecionar'); await press('Pressable', 'Abrir Linha 500'); assert.equal(opened.length, 2); assert.ok(has('1 linha marcada'));
  await press('Button', 'Marcar todas'); assert.ok(has('500 linhas marcadas')); await press('Button', 'Cancelar a seleção'); assert.ok(!has('marcada'));
  await act(async () => tree.unmount());

  // Exportação só do marcado: a mesma conta da barra.
  const highlight = id => ({ id, bookId: 'b', highlightedText: 'Trecho ' + id, colorLabel: 'yellow', createdAt: 1 });
  const { loadHighlightExport } = loader({
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ check() {} }) } },
    '@/src/presentation/services/bookDisplay': { catalogBookFor: () => undefined, readableBookTitle: book => book.title },
    '@/src/presentation/services/dependencies': { libraryOrganization: { list: async () => ({}) }, appDependencies: { bookRepository: { listActive: async () => [{ id: 'b', title: 'Livro', author: 'A' }] }, highlightRepository: { listByBookId: async () => [highlight('1'), highlight('2'), highlight('3')] },
      bookmarkRepository: { listByBookId: async () => [{ id: '1', bookId: 'b', note: 'nota', textPreview: '', createdAt: 1 }, { id: '4', bookId: 'b', note: 'outra', textPreview: '', createdAt: 1 }] } } },
  })('src/presentation/services/highlightExport.ts');
  const some = await loadHighlightExport(null, new Set(['h:1', 'h:3', 'b:4'])); assert.deepEqual([some[0].highlights.map(item => item.text), some[0].bookmarkNotes.map(item => item.note)], [['Trecho 1', 'Trecho 3'], ['outra']]);
  assert.equal((await loadHighlightExport(null))[0].highlights.length, 3); assert.deepEqual(await loadHighlightExport(null, new Set(['h:9'])), []);
  console.log('PASS data grid: 500 linhas, ordem (números, acentos, sem valor no fim), colunas e densidade por conta, marcar todas = lista filtrada, lote = exportação, setas do teclado, cartões no celular.');
})().catch(error => { console.error(error); process.exit(1); });
