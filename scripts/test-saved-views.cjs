// Vistas salvas (plano Bitlab, Onda 2, B1): salvar, aplicar, renomear, excluir e abrir sempre numa vista; por tela e por conta, no
// aparelho (offline); nome vazio, repetido ou longo é recusado; coleção que sumiu avisa em vez de mostrar lista vazia. Sem rede.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;

(async () => {
  const memory = new Map(); let failWrites = false;
  const storage = { getItem: async key => memory.has(key) ? memory.get(key) : null, setItem: async (key, value) => { if (failWrites) throw new Error('quota'); memory.set(key, value); } };
  const scope = { userId: 'conta-a' };
  const base = { '@react-native-async-storage/async-storage': storage, '@/src/data/library/LibraryAccountScope': { libraryAccountScope: scope } };
  const plain = require('./community-test-loader.cjs')(base);
  const v = plain('src/domain/views/savedViews.ts');
  const { SavedViewsStore, savedViewsKey } = plain('src/data/local/SavedViewsStore.ts');

  // Domínio.
  let change = v.addView([], '  Lendo   PDF ', { q: 1 }, 'a'); assert.equal(change.error, null); assert.equal(change.views[0].name, 'Lendo PDF');
  let views = change.views;
  assert.equal(v.addView(views, 'lendo pdf', {}, 'b').error, 'Já existe uma vista com esse nome.');
  assert.equal(v.addView(views, 'Lêndo PDF', {}, 'b').error, 'Já existe uma vista com esse nome.', 'acento não diferencia');
  assert.equal(v.addView(views, '   ', {}, 'b').error, 'Dê um nome à vista.'); assert.equal(v.addView(views, 'x'.repeat(41), {}, 'b').error, 'Use até 40 caracteres.');
  let many = []; for (let i = 0; i < 12; i++) many = v.addView(many, `V${i}`, {}, `id${i}`).views;
  assert.match(v.addView(many, 'Mais uma', {}, 'z').error, /Cabem até 12 vistas/);
  views = v.addView(views, 'Favoritos', { q: 2 }, 'b').views;
  assert.equal(v.renameView(views, 'a', 'favoritos').error, 'Já existe uma vista com esse nome.'); assert.equal(v.renameView(views, 'a', 'Lendo PDF').error, null, 'o próprio nome vale');
  views = v.setDefaultView(views, 'b'); assert.deepEqual(views.map(x => x.isDefault), [false, true]); views = v.setDefaultView(views, 'a');
  assert.deepEqual(views.map(x => x.isDefault), [true, false], 'um padrão só'); assert.equal(v.defaultView(v.setDefaultView(views, null)), null);
  assert.deepEqual(v.removeView(views, 'a').map(x => x.id), ['b']); assert.equal(v.activeView(views, { q: 2 }).id, 'b'); assert.equal(v.activeView(views, { q: 3 }), null);
  const parse = raw => raw && typeof raw.q === 'number' ? raw : null;
  assert.deepEqual(v.cleanViews([{ id: 'a', name: 'A', filters: { q: 1 }, isDefault: true }, { id: 'b', name: 'a', filters: { q: 2 } }, { id: 'c', name: 'C', filters: { x: 1 } },
    { id: 'd', name: 'D', filters: { q: 4 }, isDefault: true }, 'lixo', null], parse).map(x => [x.id, x.isDefault]), [['a', true], ['d', false]], 'repetida, inválida e segundo padrão saem');
  assert.deepEqual(v.cleanViews({ not: 'list' }, parse), []);
  const options = { filters: ['all', 'reading'], sorts: ['recent', 'title'], groupings: ['none', 'author'] };
  const ok = { query: 'machado', filter: 'reading', sort: 'title', collection: 'Clássicos', format: 'pdf', grouping: 'author' };
  assert.deepEqual(v.parseLibraryFilters(ok, options), ok);
  for (const bad of [{ ...ok, filter: 'sumiu' }, { ...ok, sort: 'x' }, { ...ok, format: 'mobi' }, { ...ok, grouping: 'cor' }, { ...ok, query: 3 }, null]) assert.equal(v.parseLibraryFilters(bad, options), null);
  assert.deepEqual(v.applyLibraryView(ok, ['Clássicos']), { filters: ok, warning: null });
  assert.deepEqual(v.applyLibraryView(ok, ['Outra']), { filters: { ...ok, collection: '' }, warning: 'A coleção “Clássicos” não existe mais. A vista foi aplicada sem ela.' });
  assert.deepEqual(v.parseAnnotationFilters({ query: 'a', filter: 'pinned' }), { query: 'a', filter: 'pinned' }); assert.equal(v.parseAnnotationFilters({ query: 'a', filter: 'cor' }), null);
  // Guarda: por tela e por conta; sem conta, "local"; leitura com falha vira lista vazia.
  const store = new SavedViewsStore(storage);
  await store.set('library', 'conta-a', views); assert.equal((await store.get('library', 'conta-b', parse)).length, 0, 'A não aparece em B');
  assert.equal((await store.get('annotations', 'conta-a', parse)).length, 0, 'tela separada'); assert.equal((await store.get('library', 'conta-a', parse)).length, 2);
  assert.equal(savedViewsKey('library', null), '@aldus/saved-views.v1:library:local');
  assert.deepEqual(await new SavedViewsStore({ getItem: async () => '{quebrado', setItem: async () => undefined }).get('library', 'x', parse), []);
  memory.clear();

  // Hook e barra reais numa tela de teste.
  const Text = props => h('Text', props, props.children);
  const loader = require('./community-test-loader.cjs')({ ...base,
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { StyleSheet: { create: s => s }, View: props => h('View', props, props.children), TextInput: props => h('TextInput', props) },
    '@/src/ui': { AppText: Text, Button: props => h('Button', props), Chip: props => h('Chip', props), ChipRow: props => h('ChipRow', props, props.children), radius: { md: 6 }, space: { xs: 2, sm: 4, md: 8 }, typography: { body: {} } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { danger: '#a00', border: '#ccc', input: '#fff', text: '#000', secondaryText: '#666' } }) },
  });
  const { SavedViewsBar, useSavedViews } = loader('src/presentation/components/SavedViewsBar.tsx');
  const parseFilters = raw => raw && typeof raw.query === 'string' && typeof raw.collection === 'string' ? { query: raw.query, collection: raw.collection } : null;
  let setFilters, ready = true; const collections = ['Clássicos'];
  function Harness() {
    const [filters, set] = React.useState({ query: '', collection: '' }); setFilters = set;
    const apply = React.useCallback(next => { const gone = next.collection && !collections.includes(next.collection); set(gone ? { ...next, collection: '' } : next); return gone ? `A coleção “${next.collection}” não existe mais.` : null; }, []);
    const state = useSavedViews('library', parseFilters, React.useMemo(() => filters, [filters]), apply, ready);
    return h('View', null, h(Text, { testID: 'filters' }, JSON.stringify(filters)), h(SavedViewsBar, { state, count: '3 livros', canSave: !!(filters.query || filters.collection) }));
  }
  const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  let tree; await act(async () => { tree = create(h(Harness)); }); await flush();
  const texts = () => tree.root.findAllByType('Text').map(node => [].concat(node.props.children).join('')).join('\n');
  const filtersNow = () => JSON.parse(tree.root.findAll(n => n.type === 'Text' && n.props.testID === 'filters')[0].props.children);
  const button = label => tree.root.findAll(n => n.type === 'Button' && n.props.label === label)[0];
  const press = async label => { await act(async () => { await button(label).props.onPress(); }); await flush(); };
  const type = async value => act(async () => tree.root.findByType('TextInput').props.onChangeText(value));
  const chips = () => tree.root.findAllByType('Chip').map(chip => chip.props.label);
  assert.equal(button('Salvar vista'), undefined, 'sem filtro, nada a salvar');
  await act(async () => setFilters({ query: 'machado', collection: 'Clássicos' }));
  await press('Salvar vista'); await type('Clássicos do Machado'); await press('Salvar');
  assert.deepEqual(chips(), ['Clássicos do Machado']); assert.ok(texts().includes('Vista “Clássicos do Machado” · 3 livros'), texts());
  assert.equal(JSON.parse(memory.get('@aldus/saved-views.v1:library:conta-a')).length, 1, 'gravado por conta, no aparelho');
  await act(async () => setFilters({ query: 'assis', collection: '' })); await press('Salvar vista'); await type('clássicos do machado'); await press('Salvar');
  assert.ok(texts().includes('Já existe uma vista com esse nome.')); await type('Assis'); await press('Salvar'); assert.deepEqual(chips(), ['Clássicos do Machado', 'Assis']);
  await act(async () => tree.root.findAllByType('Chip')[0].props.onPress()); await flush();
  assert.deepEqual(filtersNow(), { query: 'machado', collection: 'Clássicos' }, 'aplicar a vista refaz busca e filtro');
  await press('Renomear'); await type('Machado'); await press('Renomear'); assert.deepEqual(chips(), ['Machado', 'Assis']);
  await press('Abrir sempre nela'); assert.deepEqual(chips(), ['Machado · padrão', 'Assis']); assert.ok(texts().includes('A tela passa a abrir nesta vista.'));
  await act(async () => tree.unmount());
  // Abrir de novo: a vista padrão volta sozinha, mas só quando a tela está pronta (coleções lidas).
  ready = false; await act(async () => { tree = create(h(Harness)); }); await flush();
  assert.deepEqual(filtersNow(), { query: '', collection: '' }, 'antes de pronta, não aplica');
  ready = true; await act(async () => tree.update(h(Harness))); await flush();
  assert.deepEqual(filtersNow(), { query: 'machado', collection: 'Clássicos' });
  // Coleção apagada: avisa e aplica sem ela, em vez de lista vazia.
  collections.length = 0; await act(async () => tree.root.findAllByType('Chip')[0].props.onPress()); await flush();
  assert.deepEqual(filtersNow(), { query: 'machado', collection: '' }); assert.ok(texts().includes('A coleção “Clássicos” não existe mais.'));
  await act(async () => tree.unmount());
  // Outra conta não vê as vistas da primeira.
  scope.userId = 'conta-b'; await act(async () => { tree = create(h(Harness)); }); await flush();
  assert.deepEqual(chips(), []); assert.deepEqual(filtersNow(), { query: '', collection: '' });
  await act(async () => tree.unmount()); scope.userId = 'conta-a';
  // Gravação falhou: a mudança vale na sessão e a tela diz.
  failWrites = true; await act(async () => { tree = create(h(Harness)); }); await flush();
  await act(async () => tree.root.findAllByType('Chip')[1].props.onPress()); await flush();
  await press('Excluir'); assert.deepEqual(chips(), ['Machado · padrão']); assert.ok(texts().includes('Não foi possível guardar neste aparelho.'));
  assert.equal(JSON.parse(memory.get('@aldus/saved-views.v1:library:conta-a')).length, 2, 'nada gravado pela metade');
  await act(async () => tree.unmount());
  console.log('PASS saved views: salvar, aplicar, renomear, excluir e abrir sempre numa vista; nome vazio/repetido (sem diferença de acento)/longo recusado, até 12; por tela e por conta no aparelho (A não vê B); padrão só com a tela pronta; coleção apagada avisa; falha ao gravar avisa.');
})().catch(error => { console.error(error); process.exit(1); });
