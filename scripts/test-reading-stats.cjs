// Estatísticas de leitura (03/12/2026; Pro, liberado no beta): só tempo medido e livros concluídos com data. Totais por semana, mês e
// ano, por mês e por livro, sequência atual e melhor, sessão mais longa; minutos ocultáveis; nada estimado nem comparado.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const plain = require('./community-test-loader.cjs')({});
const stats = plain('src/domain/reader/readingStats.ts');
const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const session = (id, bookId, start, seconds) => ({ id, bookId, format: 'epub', startedAt: start, endedAt: start + seconds * 1000, activeSeconds: seconds, focusGoalMinutes: null, focusGoalReached: null });
const now = at(2026, 12, 3, 20);
const sessions = [
  session('a', 'b1', at(2026, 12, 3), 1800), session('b', 'b1', at(2026, 12, 2), 600), session('c', 'b2', at(2026, 12, 2, 21), 1200),
  session('d', 'b2', at(2026, 11, 26), 3600), session('e', 'b1', at(2026, 3, 1), 900), session('f', 'b2', at(2025, 12, 31), 7200),
  session('zero', 'b1', at(2026, 12, 1), 0), session('g', 'b3', at(2026, 6, 10), 300), session('h', 'b3', at(2026, 6, 11), 300), session('i', 'b3', at(2026, 6, 12), 300), session('j', 'b3', at(2026, 6, 13), 300),
];
const books = [{ id: 'b1', progress: 1, isDeleted: false }, { id: 'b2', progress: 0.3, isDeleted: false }, { id: 'b3', progress: 0, isDeleted: false }, { id: 'b4', progress: 0, isDeleted: false }];
const records = { b3: { bookId: 'b3', readingStatus: 'completed', completedAt: at(2026, 6, 20) }, b4: { bookId: 'b4', readingStatus: 'completed' } };
const r = stats.readingStats(sessions, books, records, new Map([['b1', 'Dom Casmurro'], ['b2', 'Quincas Borba'], ['b3', 'Helena']]), now);
assert.equal(r.year, 2026);
assert.equal(r.totalSeconds, 1800 + 600 + 1200 + 3600 + 900 + 7200 + 1200, 'tudo o que foi medido, sem a sessão vazia');
assert.equal(r.yearSeconds, 1800 + 600 + 1200 + 3600 + 900 + 1200, 'só 2026');
assert.equal(r.monthSeconds, 1800 + 600 + 1200, 'só dezembro');
assert.equal(r.weekSeconds, 1800 + 600 + 1200, 'últimos 7 dias contando hoje (27/11 a 3/12): 26/11 fica de fora');
assert.equal(r.readingDaysThisYear, 2 + 1 + 1 + 4, '3/12, 2/12, 26/11, 1/3 e 4 dias de junho');
assert.equal(r.averagePerReadingDay, Math.round(r.yearSeconds / r.readingDaysThisYear));
assert.equal(r.currentStreak, 2); assert.equal(r.bestStreak, 4, 'junho: 10 a 13'); assert.equal(r.longestSessionSeconds, 7200);
assert.equal(r.finishedThisYear, 2, 'Dom Casmurro (última sessão em dezembro) e Helena (data marcada em junho); sem data não conta');
assert.equal(r.months[11].finished, 1); assert.equal(r.months[5].finished, 1); assert.equal(r.months[5].seconds, 1200); assert.equal(r.months[11].seconds, 3600);
assert.deepEqual(r.books.map(b => [b.title, b.seconds, b.days]), [['Quincas Borba', 12000, 3], ['Dom Casmurro', 3300, 3], ['Helena', 1200, 4]]);
assert.equal(r.firstMeasuredAt, at(2025, 12, 31));
assert.equal(stats.bestStreak(['2026-02-28', '2026-03-01', '2026-03-02', '2026-03-04']), 3, 'virada de mês conta como seguido');
assert.equal(stats.bestStreak(['2026-12-31', '2027-01-01']), 2); assert.equal(stats.bestStreak([]), 0);
const empty = stats.readingStats([], [], {}, new Map(), now); assert.equal(empty.totalSeconds, 0); assert.equal(empty.firstMeasuredAt, null); assert.equal(empty.averagePerReadingDay, 0);
const removed = stats.readingStats([session('x', 'sumiu', at(2026, 12, 3), 60)], [], {}, new Map(), now); assert.equal(removed.books[0].title, 'Livro removido da biblioteca');

let historyStart = null;
(async () => {
  const realNow = Date.now; Date.now = () => now;
  let hide = false;
  const routes = [];
  const ui = { Button: 'Button', AppText: ({ children }) => React.createElement('Text', null, children), EmptyState: ({ title }) => React.createElement('Text', null, title),
    Screen: ({ header, children }) => React.createElement('View', null, header, children), ScreenHeader: ({ title, subtitle }) => React.createElement('Text', null, `${title} | ${subtitle}`) };
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', StyleSheet: { create: x => x, hairlineWidth: 1 } }, '@/src/ui': ui, 'expo-router': { router: { push: to => routes.push(to) } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { border: '#ddd', surface: '#fff', surfaceSecondary: '#eee', accent: '#a00' } }) },
    '@/src/presentation/contexts/ReaderSettingsContext': { useReaderSettings: () => ({ hideReadingCounts: hide }) },
    '@/src/presentation/services/dependencies': { libraryOrganization: { list: async () => records }, appDependencies: { readingSessions: { list: async () => sessions, historyStart: async () => historyStart }, bookRepository: { listActive: async () => books.map(b => ({ ...b, title: { b1: 'Dom Casmurro', b2: 'Quincas Borba', b3: 'Helena', b4: 'Iaiá' }[b.id] })) } } },
    '@/src/presentation/services/bookDisplay': { readableBookTitle: book => book.title },
    '@/src/data/local/ReadingSessionStore': { MAX_STORED_READING_SESSIONS: 2000 },
    '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { capture: () => ({ userId: 'A', check: () => undefined }) } },
  });
  const { ReadingStatsScreen } = load('src/presentation/screens/ReadingStatsScreen.tsx');
  let tree; const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const render = async () => { if (tree) await act(async () => tree.unmount()); await act(async () => { tree = create(React.createElement(ReadingStatsScreen)); }); await flush(); };
  const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  const labels = () => tree.root.findAll(n => n.type === 'View' && n.props.accessibilityLabel).map(n => n.props.accessibilityLabel);
  await render();
  assert.match(text(), /Estatísticas de leitura \| Pro, grátis no beta/);
  assert.match(text(), /Medido pelo Aldus desde/); assert.ok(!/neste aparelho/.test(text()), 'as sessões acompanham a conta (M19)');
  assert.ok(labels().includes('Esta semana: 1 h')); assert.ok(labels().includes('Livros concluídos no ano: 2')); assert.ok(labels().includes('Melhor sequência: 4 dias'));
  assert.ok(labels().includes('dezembro: 1 h, 1 livro concluído') && labels().includes('janeiro: sem leitura medida'), 'mês sem leitura não vira "menos de 1 min"'); assert.ok(labels().some(l => l.startsWith('junho: 20 min, 1 livro concluído')));
  assert.equal(labels().filter(l => /^(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro):/.test(l)).length, 12, 'meses até o atual');
  assert.match(text(), /Quincas Borba · 3 h 20 min em 3 dias/);
  assert.ok(!/sessões mais recentes/.test(text()), 'histórico inteiro: sem aviso');
  // B21 (auditoria 08/12/2026): com o histórico cortado pelo limite do aparelho, a tela diz desde quando as contas começam.
  historyStart = new Date(2024, 2, 5, 12).getTime(); await render(); assert.match(text(), /O aparelho guarda as 2\.000 sessões mais recentes: as contas começam em 05\/03\/2024\./); historyStart = null;
  // Sobra do B2 (14/12/2026): dali se chega ao hub Exportar, que tem a planilha do tempo.
  await act(async () => tree.root.findByProps({ label: 'Exportar tempo de leitura' }).props.onPress()); assert.deepEqual(routes, ['/export']);
  hide = true; await render();
  assert.ok(!/\d+ min|\d+ h/.test(text() + labels().join('\n')), 'minutos ocultos em tudo'); assert.match(text(), /Os minutos estão ocultos/); assert.match(text(), /Quincas Borba · 3 dias/);
  await act(async () => tree.unmount()); Date.now = realNow;
  assert.match(fs.readFileSync('app/(tabs)/library.tsx', 'utf8'), /label: "Estatísticas de leitura"[^\n]*router\.push\("\/stats"/);
  assert.match(fs.readFileSync('app/stats.tsx', 'utf8'), /<AuthGuard><ReadingStatsScreen \/><\/AuthGuard>/);
  console.log('PASS reading stats: semana, mês e ano só com tempo medido; livros concluídos com data; por mês e por livro; sequência atual e melhor (virada de mês e ano); minutos ocultáveis em toda a tela; Pro, grátis no beta. Sem aparelho.');
})().catch(error => { console.error(error); process.exit(1); });
