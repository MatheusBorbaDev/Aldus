// Meta do ano e sequência de dias (03/12/2026, pedido do dono, grátis): só dados medidos ou marcados. A sequência conta dias com sessão
// medida; a meta conta livros concluídos com data conhecida (data gravada ao marcar "Concluído" ou fim da última sessão); sem data, à parte.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const plain = require('./community-test-loader.cjs')({ '@react-native-async-storage/async-storage': {} });
const goal = plain('src/domain/reader/readingGoal.ts');
const org = plain('src/domain/types/libraryOrganization.ts');
const { ReadingGoalStore } = plain('src/data/local/ReadingGoalStore.ts');
const { AccountOrganizationRepository } = plain('src/data/library/AccountOrganizationRepository.ts');

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const session = (id, bookId, start, seconds = 600) => ({ id, bookId, format: 'epub', startedAt: start, endedAt: start + seconds * 1000, activeSeconds: seconds, focusGoalMinutes: null, focusGoalReached: null });
const book = (id, progress = 0) => ({ id, title: id, author: 'A', progress, isDeleted: false });
const record = (bookId, extra = {}) => ({ bookId, favorite: false, collections: [], tags: [], series: '', volume: null, readingStatus: null, updatedAt: 1, revision: 1, ...extra });

// Sequência: dias com leitura medida, até hoje ou ontem; dia sem tempo ativo não conta; dois no mesmo dia contam um.
const now = at(2026, 12, 3, 20);
assert.equal(goal.readingStreak([session('a', 'b', at(2026, 12, 3)), session('b', 'b', at(2026, 12, 3, 15)), session('c', 'b', at(2026, 12, 2)), session('d', 'b', at(2026, 12, 1))], now), 3);
assert.equal(goal.readingStreak([session('c', 'b', at(2026, 12, 2)), session('d', 'b', at(2026, 12, 1))], now), 2, 'ler hoje ainda mantém a sequência de ontem');
assert.equal(goal.readingStreak([session('d', 'b', at(2026, 12, 1))], now), 0, 'um dia sem leitura quebra a sequência');
assert.equal(goal.readingStreak([session('z', 'b', at(2026, 12, 3), 0), session('c', 'b', at(2026, 12, 2))], now), 1, 'sessão sem tempo ativo não conta');
assert.equal(goal.readingStreak([], now), 0);

// Meta: data marcada vence; sem ela, a última sessão; sem nenhuma, "sem data". Ano errado não conta; não concluído não conta.
const books = [book('marcado'), book('lido-pdf', 1), book('ano-passado'), book('sem-data'), book('lendo', 0.5), { ...book('apagado', 1), isDeleted: true }];
const records = { marcado: record('marcado', { readingStatus: 'completed', completedAt: at(2026, 3, 1) }), 'ano-passado': record('ano-passado', { readingStatus: 'completed', completedAt: at(2025, 12, 31) }),
  'sem-data': record('sem-data', { readingStatus: 'completed' }) };
const sessions = [session('s1', 'lido-pdf', at(2025, 12, 20)), session('s2', 'lido-pdf', at(2026, 1, 5)), session('s4', 'outro', at(2026, 2, 2))];
assert.deepEqual(goal.goalProgress(books, records, sessions, 2026), { done: 2, undated: 1 });
assert.deepEqual(goal.goalProgress(books, records, sessions, 2025), { done: 1, undated: 1 });
assert.deepEqual(goal.goalPace({ year: 2026, books: 12 }, 2, now), { remaining: 10, perMonth: 10 }, 'dezembro: todo o resto neste mês');
assert.deepEqual(goal.goalPace({ year: 2026, books: 12 }, 2, at(2026, 1, 15)), { remaining: 10, perMonth: 0.8 });
assert.deepEqual(goal.goalPace({ year: 2026, books: 3 }, 5, now), { remaining: 0, perMonth: 0 });
assert.equal(goal.goalPace({ year: 2025, books: 3 }, 1, now).perMonth, null, 'ano que não é o atual: sem ritmo');
for (const bad of [null, [], { year: 2026, books: 0 }, { year: 2026, books: 1001 }, { year: 2026, books: 2.5 }, { year: 1999, books: 3 }, { year: '2026', books: 3 }]) assert.equal(goal.parseReadingGoal(bad), null);
assert.deepEqual(goal.parseReadingGoal({ year: 2026, books: 12, extra: 1 }), { year: 2026, books: 12 });

// Data de conclusão no registro: gravada ao passar a "Concluído", mantida enquanto concluído, removida ao trocar, nunca inventada.
assert.equal(org.stampCompletion(record('x', { readingStatus: 'completed' }), record('x', { readingStatus: 'reading' }), 500).completedAt, 500);
assert.equal(org.stampCompletion(record('x', { readingStatus: 'completed' }), undefined, 500).completedAt, 500);
assert.equal(org.stampCompletion(record('x', { readingStatus: 'completed' }), record('x', { readingStatus: 'completed', completedAt: 100 }), 500).completedAt, 100);
assert.equal(org.stampCompletion(record('x', { readingStatus: 'completed', completedAt: 100 }), record('x', { readingStatus: 'completed', completedAt: 100 }), 500).completedAt, 100);
assert.equal('completedAt' in org.stampCompletion(record('x', { readingStatus: 'completed' }), record('x', { readingStatus: 'completed' }), 500), false, 'registro antigo concluído sem data continua sem data');
assert.equal('completedAt' in org.stampCompletion(record('x', { readingStatus: 'reading', completedAt: 100 }), record('x', { readingStatus: 'completed', completedAt: 100 }), 500), false);
assert.equal(org.parseOrganizationRecord(record('x', { readingStatus: 'completed', completedAt: 100 })).completedAt, 100, 'a data viaja com o registro (sync, backup)');
assert.equal('completedAt' in org.parseOrganizationRecord(record('x', { readingStatus: 'reading', completedAt: 100 })), false);
assert.throws(() => org.parseOrganizationRecord(record('x', { readingStatus: 'completed', completedAt: -1 })), /conclusão/);

(async () => {
  // Repositório da conta: save e saveMany gravam a data pela mesma regra.
  const stored = {}; const scope = { capture: () => ({ check: () => undefined }) };
  const storage = { list: async () => ({ ...stored }), save: async value => { stored[value.bookId] = value; }, saveMany: async (values, check) => { check?.({ ...stored }); for (const value of values) stored[value.bookId] = value; } };
  const repo = new AccountOrganizationRepository(storage, { scope, findById: async id => ({ id }), listActive: async () => [{ id: 'p' }, { id: 'q' }] });
  const realNow = Date.now; Date.now = () => 777;
  await repo.save(record('p', { readingStatus: 'completed' })); assert.equal(stored.p.completedAt, 777);
  Date.now = () => 999;
  await repo.save({ ...stored.p, title: 'Outro título', revision: 2 }); assert.equal(stored.p.completedAt, 777, 'editar outro campo mantém a data');
  await repo.saveMany([{ ...stored.p, readingStatus: 'reading', revision: 3 }, record('q', { readingStatus: 'completed' })]);
  assert.equal('completedAt' in stored.p, false); assert.equal(stored.q.completedAt, 999);
  Date.now = realNow;

  // Meta guardada por conta.
  const kv = new Map(); const goals = new ReadingGoalStore({ getItem: async k => kv.get(k) ?? null, setItem: async (k, v) => { kv.set(k, v); }, removeItem: async k => { kv.delete(k); } });
  await goals.set('A', { year: 2026, books: 12 }); assert.deepEqual(await goals.get('A'), { year: 2026, books: 12 }); assert.equal(await goals.get('B'), null, 'conta B não vê a meta de A');
  await assert.rejects(goals.set('A', { year: 2026, books: 0 }), /1 a 1000/);
  kv.set([...kv.keys()][0], '{quebrado'); assert.equal(await goals.get('A'), null);
  await goals.set('A', null); assert.equal(kv.size, 0);

  // Cartão no diário: mostra sequência, define, altera e remove a meta.
  Date.now = () => now;
  let saved = null;
  const deps = { libraryOrganization: { list: async () => records }, appDependencies: {
    readingSessions: { list: async () => [session('h', 'lido-pdf', at(2026, 12, 3)), session('o', 'lido-pdf', at(2026, 12, 2))] },
    bookRepository: { listActive: async () => books },
    readingGoals: { get: async () => saved, set: async (_user, value) => { saved = value; } },
  } };
  const ui = { AppText: ({ children }) => React.createElement('Text', null, children),
    Button: props => React.createElement('Pressable', { accessibilityLabel: props.label, onPress: props.onPress, disabled: props.disabled }) };
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', TextInput: 'TextInput', StyleSheet: { create: x => x, hairlineWidth: 1 } }, '@/src/ui': ui,
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { border: '#ddd', surface: '#fff', text: '#111', secondaryText: '#555' } }) },
    '@/src/presentation/services/dependencies': deps,
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ userId: 'A', check: () => undefined }) } },
  });
  const { ReadingGoalCard } = load('src/presentation/components/ReadingGoalCard.tsx');
  let tree; const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  await act(async () => { tree = create(React.createElement(ReadingGoalCard)); }); await flush();
  const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  const press = async label => { await act(async () => tree.root.findAll(n => n.type === 'Pressable' && n.props.accessibilityLabel === label)[0].props.onPress()); await flush(); };
  assert.match(text(), /2 dias seguidos de leitura/); assert.match(text(), /Defina quantos livros quer ler em 2026/);
  assert.match(text(), /1 livro concluído não tem data e fica fora da meta/);
  await press('Definir meta do ano');
  const input = () => tree.root.findByType('TextInput');
  await act(async () => input().props.onChangeText('0')); assert.equal(tree.root.findAll(n => n.type === 'Pressable' && n.props.accessibilityLabel === 'Salvar meta')[0].props.disabled, true);
  await act(async () => input().props.onChangeText('12a')); await press('Salvar meta');
  assert.deepEqual(saved, { year: 2026, books: 12 }); assert.match(text(), /Meta de 2026: 2 de 12 livros/); assert.match(text(), /Faltam 10; cerca de 10 por mês até dezembro/);
  await press('Remover meta'); assert.equal(saved, null); assert.match(text(), /Definir meta do ano|Defina quantos livros/);
  saved = { year: 2025, books: 5 }; await act(async () => tree.unmount()); await act(async () => { tree = create(React.createElement(ReadingGoalCard)); }); await flush();
  assert.match(text(), /Defina quantos livros quer ler em 2026/, 'meta de outro ano não vale para este');
  await act(async () => tree.unmount()); Date.now = realNow;
  console.log('PASS reading goal: sequência de dias medidos (hoje ou ontem), meta do ano só com livros de data conhecida (marcada ou última sessão), sem data à parte, ritmo por mês, data de conclusão gravada/mantida/removida no repositório, meta por conta, cartão no diário. Sem aparelho.');
})().catch(error => { console.error(error); process.exit(1); });
