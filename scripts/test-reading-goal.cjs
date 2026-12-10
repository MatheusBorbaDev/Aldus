// Meta do ano e sequência de dias (03/12/2026, pedido do dono, grátis): só dados medidos ou marcados. A sequência conta dias com sessão
// medida; a meta conta livros concluídos com data conhecida (data gravada ao marcar "Concluído" ou fim da última sessão); sem data, à parte.
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
// B20 (auditoria 08/12/2026): singular, dezembro sem "por mês até dezembro", outro ano sem ritmo.
assert.equal(goal.goalPaceText({ year: 2026, books: 12 }, 11, now), 'Falta 1 livro até o fim do ano.');
assert.equal(goal.goalPaceText({ year: 2026, books: 12 }, 2, now), 'Faltam 10 livros até o fim do ano.');
assert.equal(goal.goalPaceText({ year: 2026, books: 12 }, 2, at(2026, 1, 15)), 'Faltam 10 livros; cerca de 0,8 por mês até dezembro.');
assert.equal(goal.goalPaceText({ year: 2026, books: 12 }, 11, at(2026, 1, 15)), 'Falta 1 livro; cerca de 0,1 por mês até dezembro.');
assert.equal(goal.goalPaceText({ year: 2025, books: 3 }, 1, now), 'Faltam 2 livros.');assert.equal(goal.goalPaceText({ year: 2026, books: 3 }, 5, now), 'Meta cumprida.');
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

  // Livro terminado (auditoria 08/12/2026, M18; decisão do dono em 09/12): "Concluído" gravado, uma vez só. Antes, a data da meta vinha
  // sempre da última sessão: reabrir o livro levava a data para o dia da nova leitura (às vezes outro ano), e voltar algumas páginas
  // tirava o livro da meta.
  const { OpenBookUseCase } = plain('src/domain/usecases/OpenBookUseCase.ts');
  const { UpdateReadingProgressUseCase } = plain('src/domain/usecases/UpdateReadingProgressUseCase.ts');
  assert.equal(goal.lastSessionEndOf([session('a', 'x', at(2025, 12, 1)), session('b', 'x', at(2025, 12, 20)), session('c', 'y', at(2026, 1, 2))], 'x'), at(2025, 12, 20) + 600000);
  assert.equal(goal.lastSessionEndOf([session('c', 'y', at(2026, 1, 2))], 'x'), undefined);
  {
    const kept = {}, shelf = new Set(['fim', 'antigo', 'sem-sessao', 'escolhido', 'relendo', 'meio', 'falha']);
    const orgStorage = { list: async () => ({ ...kept }), save: async value => { kept[value.bookId] = value; }, saveMany: async () => { throw new Error('não usado'); } };
    const organization = new AccountOrganizationRepository(orgStorage, { scope, findById: async id => shelf.has(id) ? { id } : null, listActive: async () => [...shelf].map(id => ({ id })) });
    const saved = new Map(), progressRepo = { findByBookId: async id => saved.get(id) ?? null, save: async value => { saved.set(value.bookId, value); } };
    const update = new UpdateReadingProgressUseCase(progressRepo, organization);
    const write = (bookId, percentage) => update.execute({ bookId, currentChapterId: null, percentage, pageNumber: 1 });

    // Chegou ao fim lendo: "Concluído" com a data do dia. Continuar no fim, voltar páginas ou chegar ao fim de novo não muda a data.
    Date.now = () => at(2026, 3, 10); await write('fim', 0.6); assert.equal(kept.fim, undefined, 'no meio, nada muda');
    await write('fim', 1); assert.deepEqual([kept.fim.readingStatus, kept.fim.completedAt, kept.fim.revision], ['completed', at(2026, 3, 10), 1]);
    Date.now = () => at(2027, 1, 2); await write('fim', 1); await write('fim', 0.3); await write('fim', 1);
    assert.equal(kept.fim.completedAt, at(2026, 3, 10), 'uma vez só');
    assert.equal(org.inferredReadingStatus(book('fim', 0.3), kept.fim), 'completed', 'voltar páginas não tira o livro da meta');

    // Estado escolhido pela pessoa: reabrir já no fim não troca a escolha (releitura marcada como "Lendo"); chegar ao fim vindo de antes, sim.
    kept.escolhido = record('escolhido', { readingStatus: 'reading', favorite: true, collections: ['Clássicos'], revision: 4 }); saved.set('escolhido', { bookId: 'escolhido', percentage: 1 });
    await write('escolhido', 1); assert.equal(kept.escolhido.readingStatus, 'reading', 'já estava no fim');
    await write('escolhido', 0.2); await write('escolhido', 1);
    assert.deepEqual([kept.escolhido.readingStatus, kept.escolhido.completedAt, kept.escolhido.favorite, kept.escolhido.collections, kept.escolhido.revision], ['completed', at(2027, 1, 2), true, ['Clássicos'], 5]);

    // Reaberto já no fim, sem estado escolhido: guarda o fim da última sessão de antes de reabrir; sem sessão, fica concluído sem data.
    const ends = { antigo: at(2025, 12, 20) }, asked = [];
    const open = new OpenBookUseCase({ findById: async id => book(id, 0) }, { listByBookId: async () => [] }, progressRepo, organization, undefined, undefined, async id => { asked.push(id); return ends[id]; });
    saved.set('antigo', { bookId: 'antigo', percentage: 1 }); saved.set('sem-sessao', { bookId: 'sem-sessao', percentage: 1 }); saved.set('meio', { bookId: 'meio', percentage: 0.5 });
    Date.now = () => at(2026, 1, 5);
    assert.equal((await open.execute('antigo')).progress.percentage, 1);
    assert.deepEqual([kept.antigo.readingStatus, kept.antigo.completedAt], ['completed', at(2025, 12, 20)]);
    await write('antigo', 1); await write('antigo', 0.4);
    const relido = [session('s0', 'antigo', at(2025, 12, 20) - 600000), session('s9', 'antigo', at(2026, 1, 5))];
    assert.deepEqual(goal.goalProgress([book('antigo', 0.4)], { antigo: kept.antigo }, relido, 2025), { done: 1, undated: 0 }, 'a data fica em 2025');
    assert.deepEqual(goal.goalProgress([book('antigo', 0.4)], { antigo: kept.antigo }, relido, 2026), { done: 0, undated: 0 }, 'e não vai para 2026');
    await open.execute('sem-sessao'); assert.equal(kept['sem-sessao'].readingStatus, 'completed'); assert.equal('completedAt' in kept['sem-sessao'], false, 'sem sessão, sem data inventada');
    await open.execute('meio'); assert.equal(kept.meio, undefined, 'livro no meio não muda');
    kept.relendo = record('relendo', { readingStatus: 'reading', revision: 2 }); saved.set('relendo', { bookId: 'relendo', percentage: 1 });
    const before = asked.length; await open.execute('antigo'); await open.execute('relendo');
    assert.equal(asked.length, before, 'já concluído ou com estado escolhido: nem procura a sessão'); assert.equal(kept.relendo.revision, 2, 'a escolha fica');

    // Falhas: abrir o livro e gravar o progresso vêm primeiro.
    const failing = new OpenBookUseCase({ findById: async id => book(id, 1) }, { listByBookId: async () => [] }, { findByBookId: async () => null }, organization, undefined, undefined, async () => { throw new Error('sessões ilegíveis'); });
    assert.ok(await failing.execute('falha')); assert.equal(kept.falha, undefined, 'sem a última sessão, não grava');
    const refused = new UpdateReadingProgressUseCase(progressRepo, { list: async () => ({}), save: async () => { throw new Error('conta trocada'); } });
    await refused.execute({ bookId: 'quebra', currentChapterId: null, percentage: 1, pageNumber: 9 }); assert.equal(saved.get('quebra').pageNumber, 9);
    const unread = new UpdateReadingProgressUseCase({ findByBookId: async () => { throw new Error('ilegível'); }, save: async value => { saved.set(value.bookId, value); } }, organization);
    await unread.execute({ bookId: 'falha', currentChapterId: null, percentage: 1, pageNumber: 3 }); assert.equal(saved.get('falha').pageNumber, 3); assert.equal(kept.falha, undefined, 'sem o progresso de antes, não marca');
    Date.now = realNow;
  }
  // O app liga as duas pontas: a última sessão vem da conta, e o progresso grava pela organização da conta.
  const composition = fs.readFileSync('src/presentation/services/dependencies.ts', 'utf8');
  assert.match(composition, /markPositionSeen\(id\)\.catch\(\(\)=>undefined\), bookLastSessionEnd\)/);
  assert.match(composition, /new UpdateReadingProgressUseCase\(readingProgressRepository, libraryOrganization\)/);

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
  assert.deepEqual(saved, { year: 2026, books: 12 }); assert.match(text(), /Meta de 2026: 2 de 12 livros/); assert.match(text(), /Faltam 10 livros até o fim do ano\./);
  await press('Remover meta'); assert.equal(saved, null); assert.match(text(), /Definir meta do ano|Defina quantos livros/);
  saved = { year: 2025, books: 5 }; await act(async () => tree.unmount()); await act(async () => { tree = create(React.createElement(ReadingGoalCard)); }); await flush();
  assert.match(text(), /Defina quantos livros quer ler em 2026/, 'meta de outro ano não vale para este');
  await act(async () => tree.unmount()); Date.now = realNow;
  console.log('PASS reading goal: sequência de dias medidos (hoje ou ontem), meta do ano só com livros de data conhecida (marcada ou última sessão), sem data à parte, ritmo por mês, data de conclusão gravada/mantida/removida no repositório, "Concluído" ao chegar ao fim e ao reabrir já no fim, uma vez só (M18), meta por conta, cartão no diário. Sem aparelho.');
})().catch(error => { console.error(error); process.exit(1); });
