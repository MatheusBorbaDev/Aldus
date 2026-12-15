// Aba Operação do Admin (plano Bitlab, Onda 3, C3): contadores vindos do servidor, indisponível nunca vira zero, uma consulta que falha não
// apaga as outras, permissão por contador, atalho com o filtro certo e nada que altere dados. Tela real; servidor controlado.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
class AdminError extends Error { constructor(code, message) { super(message); this.code = code; } }
const calls = [], opened = []; let deniedTimes = 0, server;
const panel = (status, total) => ({ total, page: 0, pageSize: 25, observedAt: '2026-12-14T00:00:00Z', rows: [], summary: { status, plan: {}, access: {}, books: {}, months: [], topBooks: [] } });
const fresh = () => ({ reports: { version: 1, page: 0, more: true, rows: Array(25).fill({}) }, teachers: [{}, {}], vestibular: { vestibulares: [{ id: 'fuvest', active: true, watch_url: 'https://www.fuvest.br/' }, { id: 'ufpr', active: true, watch_url: null }, { id: 'uel', active: false, watch_url: null }, { id: 'unicamp', active: true, watch_url: 'https://www.comvest.unicamp.br/' }], lists: [], suggestions: Array(200).fill({}), alerts: [{}],
  watch: [{ vestibular_id: 'fuvest', checked_at: new Date().toISOString(), status: null, error: 'certificate', ok_at: null }, { vestibular_id: 'unicamp', checked_at: new Date().toISOString(), status: 200, error: null, ok_at: null }] }, accounts: panel({ active: 5, paused: 2 }, 7), audit: { page: 0, rows: Array.from({ length: 8 }, (_, id) => ({ id, action: 'x', outcome: 'success', occurred_at: '2026-12-14T00:00:00Z' })) } });
const answer = key => { calls.push(key); const value = server[key]; return value instanceof Error ? Promise.reject(value) : Promise.resolve(value); };
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: s => s, hairlineWidth: 1 } }, '@expo/vector-icons/Ionicons': () => null,
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: {} }) }, '@/src/data/schools/SchoolTeacherRepository': { schoolTeachers: { adminList: async status => { assert.equal(status, 'pending'); return answer('teachers'); } } },
  '../data/AdminRepository': { AdminError, adminRepository: { communityReports: async (status, page) => { assert.deepEqual([status, page], ['open', 0]); return answer('reports'); }, read: async section => answer(section), accounts: async filters => { assert.deepEqual(filters, {}); return answer('accounts'); } } },
  './components': { Button: props => React.createElement('Pressable', { accessibilityLabel: props.title, onPress: props.onPress }), Label: props => React.createElement('Text', null, props.children), Muted: props => React.createElement('Text', null, props.children), dateLabel: v => v },
  './panels': { Panel: props => React.createElement('View', null, React.createElement('Text', null, props.title), props.children) },
});
const D = load('src/admin/domain/operations.ts'), { canAdmin, SECTION_PERMISSION } = load('src/admin/domain/contracts.ts'), { AdminOperations } = load('src/admin/presentation/AdminOperations.tsx');
// 1. Regras.
assert.deepEqual(D.situationTally(panel({ active: 7 }, 7), 'banned'), { count: 0, atLeast: false }); assert.equal(D.situationTally(panel({ active: 6 }, 7), 'banned'), null, 'resposta que não fecha a conta não vira zero');
assert.equal(D.tallyLabel(null), 'Indisponível'); assert.equal(D.tallyLabel({ count: 0, atLeast: false }), '0'); assert.equal(D.tallyLabel({ count: 25, atLeast: true }), '25 ou mais');

(async () => {
  const all = ['users', 'reports', 'vestibular', 'teachers', 'audit', 'operations']; let tree;
  const owner = { userId: 'o', role: 'OWNER', permissions: [], recentMfa: true };
  const show = async (session, sections = all) => { if (tree) await act(async () => tree.unmount()); calls.length = 0; await act(async () => { tree = create(React.createElement(AdminOperations, { session, sections, reload: 0, onOpen: (...args) => opened.push(args), onDenied: () => { deniedTimes++; } })); }); await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
  const tiles = () => tree.root.findAllByType('Pressable').map(node => node.props.accessibilityLabel), tile = name => tree.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel.startsWith(name));
  server = fresh(); await show(owner);
  assert.deepEqual(tiles(), ['Denúncias para ver: 25 ou mais. Abrir a lista', 'Pedidos de professor: 2. Abrir a lista', 'Sugestões de vestibular: 200 ou mais. Abrir a lista', 'Avisos do robô de vestibular: 1. Abrir a lista', 'Vestibulares sem leitura do robô: 2. Abrir a lista', 'Contas pausadas: 2. Abrir a lista', 'Contas banidas: 0. Abrir a lista', 'Abrir a auditoria']);
  assert.equal(calls.filter(key => key === 'vestibular').length, 1); assert.equal(calls.filter(key => key === 'accounts').length, 1);
  tile('Vestibulares sem leitura').props.onPress(); assert.deepEqual(opened.pop(), ['vestibular', undefined]);
  // Servidor anterior à migration de 15/12: a leitura das páginas é indisponível, nunca zero; os outros contadores seguem.
  server = fresh(); delete server.vestibular.watch; await show(owner);
  assert.match(tile('Vestibulares sem leitura').props.accessibilityLabel, /: Indisponível\./); assert.match(tile('Avisos do robô').props.accessibilityLabel, /: 1\./);
  server = fresh(); await show(owner);
  assert.equal(tree.root.findAllByType('Text').filter(node => node.children.join('').includes('2026-12-14')).length, 5, 'cinco últimas ações');
  for (const name of ['Contas pausadas', 'Denúncias', 'Abrir a auditoria']) tile(name).props.onPress(); assert.deepEqual(opened, [['users', 'paused'], ['reports', undefined], ['audit']]);
  // 2. Falha de uma não apaga as outras; nunca vira zero; recusa do servidor confere o acesso de novo.
  server = { ...fresh(), accounts: new AdminError('unavailable', 'Servidor fora.'), reports: new AdminError('denied', 'Negado.') }; await show(owner);
  assert.match(tile('Contas pausadas').props.accessibilityLabel, /Indisponível/); assert.match(tile('Contas banidas').props.accessibilityLabel, /Indisponível/); assert.match(tile('Pedidos').props.accessibilityLabel, /: 2\./); assert.equal(deniedTimes, 1);
  // 3. Sem o código recente, as denúncias não são consultadas. Delegado só vê e só consulta o que pode.
  server = fresh(); await show({ ...owner, recentMfa: false }); assert.match(tile('Denúncias').props.accessibilityLabel, /Pede o código/); assert.ok(!calls.includes('reports'));
  await show({ userId: 'a', role: 'ADMIN', permissions: ['users.read'], recentMfa: true }); assert.deepEqual(tiles().map(label => label.split(':')[0]), ['Pedidos de professor', 'Contas pausadas', 'Contas banidas']); assert.deepEqual(calls.sort(), ['accounts', 'teachers']);
  await show(owner, all.filter(id => id !== 'reports')); assert.ok(!tile('Denúncias'), 'seção desligada não aparece'); assert.ok(!calls.includes('reports'));
  assert.equal(canAdmin({ ...owner, role: 'ADMIN', permissions: ['audit.read'] }, SECTION_PERMISSION.operations), false);
  await act(async () => tree.unmount());
  // 4. Só leitura, e ligada à tela do Admin com o filtro.
  const code = fs.readFileSync('src/admin/presentation/AdminOperations.tsx', 'utf8'); assert.doesNotMatch(code, /moderate|adminDecide|vestibularChange|communityModerate|\.change\(|\.remove/);
  const screen = fs.readFileSync('src/admin/presentation/AdminScreen.tsx', 'utf8'); assert.match(screen, /section==='operations'\?<AdminOperations/); assert.match(screen, /initialStatus=\{userStatus\}/);
  console.log('PASS admin operations: contadores do servidor, "ou mais" no limite, indisponível nunca zero, falhas independentes, permissão por contador, código para denúncias, atalho com filtro, só leitura; vestibulares sem leitura do robô contados pela situação de cada página.');
})().catch(error => { console.error(error); process.exit(1); });
