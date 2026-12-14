// Painel de contas, visão 360, janela das ações e aviso da conta bloqueada (29/11/2026). Componentes reais com primitivas
// controladas e repositório falso; não prova navegador, aparelho nem o servidor.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const makeLoader = require('./community-test-loader.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
const palette = { text: '#111', secondaryText: '#555', surface: '#fff', surfaceSecondary: '#eee', border: '#ccc', accent: '#a54', accentSoft: '#fee', onAccent: '#fff', danger: '#b00', success: '#060', background: '#fff', input: '#fff' };
let width = 1440, next = 0, rpc = async () => ({ data: null, error: null });
const repo = {}, opened = [], memory = new Map();
const load = makeLoader({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator', Modal: 'Modal', Platform: { OS: 'web', select: options => options.web ?? options.default }, StyleSheet: { create: s => s }, useWindowDimensions: () => ({ width }), Linking: { openURL: async url => { opened.push(url); } } },
  '@expo/vector-icons/Ionicons': () => null, '@expo/vector-icons': { Ionicons: () => null },
  '@react-native-async-storage/async-storage': { getItem: async key => memory.get(key) ?? null, setItem: async (key, value) => { memory.set(key, value); } },
  '@/src/data/local/GridStateStore': { gridStateStore: { get: async () => null, set: async () => {} } }, '@/src/data/library/LibraryAccountScope': { libraryAccountScope: { userId: 'owner' } },
  'expo-router': { router: {} }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/domain/entities/libraryId': { newLibraryId: () => 'request-' + (++next) },
  '@/src/data/remote/supabase': { supabase: { rpc: (...args) => rpc(...args) } },
  '../data/AdminRepository': { AdminError: class AdminError extends Error { constructor(code, message) { super(message); this.code = code; } }, adminRepository: repo },
});
const D = load('src/admin/domain/accounts.ts'), R = load('src/domain/auth/accountRestriction.ts');
const owner = { role: 'OWNER', permissions: [], recentMfa: true, userId: 'owner' }, admin = { role: 'ADMIN', permissions: ['users.read', 'users.write'], recentMfa: true, userId: 'admin' };
const row = extra => ({ id: 'account-1', display_name: 'Leitora Teste', username: 'leitora', email: 'qa@example.invalid', created_at: '2026-11-01T12:00:00Z', last_sign_in_at: null, effective_plan: 'free', situation: 'active', until: null, deleting: false, is_admin: false, books: 3, ...extra });
const panel = extra => ({ total: 60, page: 0, pageSize: 25, observedAt: '2026-11-29T12:00:00Z', rows: [row()], summary: { status: { active: 57, paused: 2, banned: 1 }, plan: { free: 59, pro: 1 }, access: { '7d': 10, never: 50 }, books: { 0: 59, '1-10': 1 }, months: [{ month: '2026-10', count: 0 }, { month: '2026-11', count: 60 }], topBooks: [{ id: 'account-9', name: 'Maior estante', books: 9 }] }, ...extra });
const overview = extra => ({ id: 'account-1', handle: 'leitora', situation: 'active', until: null, message: '', restrictedAt: null, deleting: false, protected: false, library: { book: 3 }, ...extra });
const detail = extra => ({ account: { id: 'account-1', displayName: 'Leitora Teste', username: 'leitora', email: 'qa@example.invalid', emailVerified: true, status: 'active', createdAt: '2026-11-01T12:00:00Z', lastSignInAt: null },
  subscription: null, effectivePlan: null, entitlements: [], features: {}, usage: { books: 3, storageBytes: null, objects: 0, unknownSizeObjects: 1 }, revision: 4, sync: { receipts: 0, lastAcceptedAt: null, failures: null }, history: [], ...extra });

(async () => {
  // 1. Regras puras.
  assert.deepEqual(D.accountActions(owner, overview()), ['pause', 'ban']);
  assert.deepEqual(D.accountActions(admin, overview()), ['pause']);
  assert.deepEqual(D.accountActions(owner, overview({ situation: 'paused' })), ['reactivate', 'pause', 'ban', 'delete']);
  assert.deepEqual(D.accountActions(admin, overview({ situation: 'paused' })), ['reactivate', 'pause']);
  assert.deepEqual(D.accountActions(owner, overview({ situation: 'banned' })), ['unban', 'delete']);
  assert.deepEqual(D.accountActions(admin, overview({ situation: 'banned' })), []);
  assert.ok(!D.accountActions(owner, overview({ situation: 'disabled' })).includes('delete'), 'a legacy disabled account is paused or banned first');
  assert.deepEqual(D.accountActions(owner, overview({ situation: 'banned', deleting: true })), ['delete']);
  assert.deepEqual(D.accountActions(owner, overview({ protected: true })), []);
  assert.deepEqual(D.accountActions({ ...admin, permissions: ['users.read'] }, overview()), []);
  const now = new Date(2026, 10, 29, 12).getTime();
  assert.equal(D.pauseUntil('none', '', now), null); assert.equal(Date.parse(D.pauseUntil('7', '', now)) - now, 7 * 86400000);
  assert.equal(new Date(D.pauseUntil('date', '29/11/2026', now)).getHours(), 23, 'until the end of the chosen day');
  for (const bad of ['28/11/2026', '31/02/2027', '2026-12-01', '', '01/01/2040']) assert.equal(D.pauseUntil('date', bad, now), undefined, bad);
  assert.equal(D.isAccountsPanel(panel()), true); assert.equal(D.isAccountOverview(overview()), true);
  for (const bad of [null, {}, panel({ total: -1 }), panel({ rows: [row({ situation: 'x' })] }), panel({ summary: { ...panel().summary, status: { active: '3' } } }), panel({ summary: { ...panel().summary, months: undefined } })]) assert.equal(D.isAccountsPanel(bad), false, 'an incomplete answer never becomes zeros');
  assert.equal(R.parseAccountRestriction(null), null);
  for (const bad of [undefined, {}, { kind: 'x', message: '' }, { kind: 'paused', message: '', until: 'ontem' }]) assert.throws(() => R.parseAccountRestriction(bad));

  let view; const errors = [];
  const text = () => view.root.findAllByType('Text').map(n => n.children.filter(v => typeof v === 'string').join('')).join('\n');
  const button = label => view.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label);
  const click = label => act(async () => { const b = button(label); assert.ok(b, 'button ' + label); assert.ok(!b.props.disabled, label + ' is disabled'); b.props.onPress(); });
  const type = (label, value) => act(async () => { const i = view.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === label); assert.ok(i, 'field ' + label); i.props.onChangeText(value); });
  const render = async element => { if (view) await act(async () => view.unmount()); await act(async () => { view = create(element); }); };
  try {
    // 2. Painel: gráfico filtra e limpa, volta à primeira página, erro visível sem zeros falsos, resposta atrasada ignorada.
    const { AdminAccounts } = load('src/admin/presentation/AdminAccounts.tsx');
    let calls = []; repo.accounts = async f => { calls.push(f); return panel({ page: f.page ?? 0 }); };
    repo.read = async () => detail(); repo.accountOverview = async () => overview();
    const Host = ({ session = owner, initialStatus }) => { const [selected, setSelected] = React.useState(null); return React.createElement(AdminAccounts, { session, ask: () => {}, reload: 0, onDenied: () => errors.push('denied'), selected, setSelected, initialStatus }); };
    await render(React.createElement(Host));
    assert.match(text(), /60 contas no total/); assert.match(text(), /Leitora Teste/); assert.match(text(), /Nunca entrou/); assert.match(text(), /Página 1 de 3/);
    await click('Usuários: próxima página'); assert.equal(calls.at(-1).page, 1);
    await click('Situação: Banidas, 1 (2%)'); assert.deepEqual([calls.at(-1).status, calls.at(-1).page], ['banned', 0]); assert.match(text(), /com os filtros aplicados/);
    await click('Plano: Pro, 1 (2%)'); assert.deepEqual([calls.at(-1).status, calls.at(-1).plan], ['banned', 'pro'], 'filters add up');
    await click('Situação: Banidas, 1 (2%)'); assert.equal(calls.at(-1).status, '', 'a second tap clears it');
    await click('Nome'); await type('Nome, usuário, e-mail ou identificador', '  leitora '); await click('Pesquisar usuários'); assert.deepEqual([calls.at(-1).search, calls.at(-1).sort], ['leitora', 'name']);
    await click('Limpar filtros'); assert.deepEqual(calls.at(-1), { sort: 'name' });
    const waiting = []; repo.accounts = () => new Promise(resolve => waiting.push(resolve));
    await click('Último login: Nunca entrou, 50 (83%)'); await click('Livros na conta: 1 a 10 livros, 1 (2%)');
    await act(async () => waiting[1](panel({ total: 2 }))); await act(async () => waiting[0](panel({ total: 999 })));
    assert.match(text(), /2 contas/); assert.doesNotMatch(text(), /999/, 'an older answer never replaces the newer filter');
    repo.accounts = async () => { throw new Error('PRIVATE_PROVIDER_DETAIL'); };
    await click('Limpar filtros'); assert.match(text(), /Não foi possível consultar as contas/); assert.doesNotMatch(text(), /PRIVATE_PROVIDER|0 contas/);
    repo.accounts = async f => { calls.push(f); return panel(); };
    await click('Tentar de novo'); width = 390; await render(React.createElement(Host)); assert.match(text(), /Livros: /); width = 1440;

    // 2b. Vistas salvas: filtros e ordem, nunca a busca (nome ou e-mail de alguém); padrão ao abrir, menos quando veio de um contador.
    const key = '@aldus/saved-views.v1:admin-accounts:owner', saved = () => JSON.parse(memory.get(key) ?? '[]');
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    await render(React.createElement(Host)); await settle(); assert.equal(button('Salvar estes filtros como vista'), undefined, 'sem filtro, nada a salvar');
    await click('Situação: Pausadas, 2 (3%)'); await click('Nome'); assert.ok(button('Salvar estes filtros como vista'));
    await type('Nome, usuário, e-mail ou identificador', 'qa@example.invalid'); await click('Pesquisar usuários');
    assert.equal(button('Salvar estes filtros como vista'), undefined, 'com uma busca, nada vira vista'); await click('Limpar filtros');
    await click('Situação: Pausadas, 2 (3%)'); await click('Salvar estes filtros como vista'); await type('Nome da vista', 'Pausadas por nome'); await click('Salvar'); await settle();
    assert.deepEqual(saved().map(view => [view.name, view.filters]), [['Pausadas por nome', { status: 'paused', plan: '', access: '', books: '', sort: 'name' }]]); assert.doesNotMatch(memory.get(key), /qa@example/);
    assert.match(text(), /Vista “Pausadas por nome” · 60 contas/);
    await type('Nome, usuário, e-mail ou identificador', 'leitora'); await click('Pesquisar usuários'); assert.doesNotMatch(text(), /Vista “Pausadas/, 'com a busca, a tela já não é a vista');
    await click('Usuários: próxima página'); await click('Pausadas por nome');
    assert.deepEqual(calls.at(-1), { status: 'paused', plan: '', access: '', books: '', sort: 'name', page: 0 }, 'a vista tira a busca e volta à primeira página');
    assert.equal(view.root.findAllByType('TextInput')[0].props.value, '');
    await click('Abrir a tela sempre na vista Pausadas por nome'); await settle(); assert.match(text(), /A tela passa a abrir nesta vista/);
    await render(React.createElement(Host)); await settle(); assert.deepEqual([calls.at(-1).status, calls.at(-1).sort], ['paused', 'name'], 'abre na vista padrão');
    await render(React.createElement(Host, { initialStatus: 'banned' })); await settle(); assert.deepEqual(calls.at(-1), { status: 'banned' }, 'o contador vale mais que a vista padrão');
    await render(React.createElement(Host)); await settle(); await click('Excluir a vista Pausadas por nome'); await settle(); assert.match(text(), /Vista excluída\. As contas continuam iguais\./); assert.deepEqual(saved(), []);
    for (const bad of [null, 'x', { status: 'sumiu' }, { access: '1d' }, { books: '9' }, { sort: 'email' }, { plan: 'PRO<' }, { plan: 3 }]) assert.equal(D.parseAccountView(bad), null);

    // 3. Visão 360: dado ausente fica indisponível; ações só com código recente e conforme o papel.
    await render(React.createElement(Host)); await click('Gerenciar leitora');
    assert.match(text(), /Visão 360/); assert.match(text(), /Plano atual\nIndisponível/); assert.doesNotMatch(text(), /Gerenciar benefícios\n.*Conceder/);
    assert.ok(button('Pausar conta') && button('Banir conta')); assert.equal(button('Excluir conta'), undefined); assert.match(text(), /primeiro pause ou bana/);
    await render(React.createElement(Host, { session: { ...owner, recentMfa: false } })); await click('Gerenciar leitora');
    assert.equal(button('Pausar conta').props.disabled, true); assert.match(text(), /Confirme o código de segurança/);
    await render(React.createElement(Host, { session: admin })); await click('Gerenciar leitora');
    assert.ok(button('Pausar conta')); assert.equal(button('Banir conta'), undefined);

    // 4. Pausar: motivo obrigatório, prazo fixo na nova tentativa, novo pedido quando algo muda, sem sucesso presumido.
    const sent = []; let answer = async () => { throw new Error('offline'); };
    repo.moderate = async (...args) => { sent.push(args); return answer(); };
    await click('Pausar conta'); const submit = () => button('Confirmar: Pausar conta');
    const send = () => act(async () => { assert.ok(!submit().props.disabled); submit().props.onPress(); });
    assert.equal(submit().props.disabled, true); await type('Motivo interno (mínimo 8 caracteres, só na auditoria)', 'Spam repetido'); assert.equal(submit().props.disabled, false);
    await type('Mensagem para a pessoa (opcional, ela vai ler)', 'x'.repeat(501)); assert.equal(submit().props.disabled, true);
    await type('Mensagem para a pessoa (opcional, ela vai ler)', 'Volte na semana que vem.');
    await send(); assert.match(text(), /não dá para saber se a ação foi concluída/); await new Promise(r => setTimeout(r, 5)); await send();
    assert.deepEqual(sent[0].slice(0, 8), sent[1].slice(0, 8), 'the retry is the very same request, including the end date');
    assert.deepEqual([sent[0][1], sent[0][2], sent[0][3], sent[0][5]], ['pause', 'account-1', 4, 'Volte na semana que vem.']);
    await click('Sem prazo'); answer = async () => ({ ok: false, code: 'forbidden_or_mfa' }); await send();
    assert.notEqual(sent[2][0], sent[1][0]); assert.equal(sent[2][4], null); assert.match(text(), /código de segurança venceu/); assert.deepEqual(errors, [], 'the form is kept while the dialog is open');
    await click('Voltar'); assert.deepEqual(errors, ['denied'], 'permission is checked again on close');
    answer = async () => ({ ok: true }); await click('Pausar conta'); await type('Motivo interno (mínimo 8 caracteres, só na auditoria)', 'Spam repetido');
    repo.accountOverview = async () => overview({ situation: 'paused', message: 'Volte na semana que vem.', restrictedAt: '2026-11-29T12:00:00Z' }); repo.read = async () => detail({ revision: 5 });
    await send(); assert.match(text(), /Conta pausada\./); assert.match(text(), /Sem prazo para voltar/); assert.ok(button('Reativar conta') && button('Alterar pausa'));

    // 5. Excluir: nome digitado exato; falha no meio não vira sucesso; sucesso volta para a lista com aviso.
    const deletions = []; let deletion = { ok: false, code: 'incomplete' }; repo.deleteAccount = async (...args) => { deletions.push(args); return deletion; };
    await render(React.createElement(Host)); await click('Gerenciar leitora'); await click('Excluir conta');
    assert.match(text(), /Não dá para desfazer/); await type('Motivo interno (mínimo 8 caracteres, só na auditoria)', 'Pedido do titular');
    for (const wrong of ['EXCLUIR', 'excluir leitora', 'EXCLUIR outra']) { await type('Para confirmar, digite: EXCLUIR leitora', wrong); assert.equal(button('Confirmar: Excluir para sempre').props.disabled, true, wrong); }
    await type('Para confirmar, digite: EXCLUIR leitora', 'EXCLUIR leitora'); await click('Confirmar: Excluir para sempre');
    assert.match(text(), /A conta continua bloqueada/); assert.doesNotMatch(text(), /Conta excluída/);
    deletion = { ok: true }; await click('Confirmar: Excluir para sempre');
    assert.deepEqual(deletions[0].slice(0, 5), deletions[1].slice(0, 5), 'the retry continues the same deletion'); assert.equal(deletions[0][2], 5);
    assert.match(text(), /Conta excluída\./); assert.match(text(), /60 contas no total/);
    repo.accountOverview = async () => overview({ situation: 'banned', deleting: true }); await click('Gerenciar leitora');
    assert.ok(button('Concluir exclusão')); assert.equal(button('Desfazer banimento'), undefined); assert.match(text(), /Exclusão incompleta/);

    // 6. Aviso da conta bloqueada.
    const { BlockedAccount } = load('src/presentation/components/BlockedAccount.tsx'); let refreshed = 0, left = 0;
    const blocked = () => React.createElement(BlockedAccount, { refreshProfile: async () => { refreshed++; }, signOut: async () => { left++; } });
    rpc = async name => { assert.equal(name, 'aldus_account_restriction'); return { data: { kind: 'paused', until: '2026-12-06T15:00:00Z', message: 'Volte na semana que vem.' }, error: null }; };
    await render(blocked()); assert.match(text(), /Conta pausada/); assert.match(text(), /06\/12\/2026/); assert.match(text(), /Volte na semana que vem/); assert.match(text(), /suporte@aldusreader\.com\.br/); assert.equal(refreshed, 0);
    await click('Falar com o suporte'); assert.deepEqual(opened, ['mailto:suporte@aldusreader.com.br']); await click('Sair'); assert.equal(left, 1);
    rpc = async () => ({ data: { kind: 'banned', until: null, message: '' }, error: null }); await render(blocked()); assert.match(text(), /Conta banida/); assert.doesNotMatch(text(), /Mensagem da equipe/);
    rpc = async () => ({ data: null, error: null }); await render(blocked()); assert.equal(refreshed, 1, 'the pause is over: the profile is loaded again'); assert.match(text(), /Conta desativada/);
    await act(async () => view.update(blocked())); assert.equal(refreshed, 1, 'never in a loop'); await click('Verificar de novo'); assert.equal(refreshed, 2);
    rpc = async () => ({ data: null, error: { message: 'PRIVATE_SERVER' } }); await render(blocked()); assert.match(text(), /Conta desativada/); assert.doesNotMatch(text(), /PRIVATE_SERVER/); assert.equal(refreshed, 2, 'a server failure never unlocks');
    const entry = fs.readFileSync('src/presentation/components/AccountEntry.tsx', 'utf8'); assert.match(entry, /account_status === "disabled"\) return <BlockedAccount/);
  } finally { if (view) await act(async () => view.unmount()); }
  console.log('PASS account panel: server filters from charts, saved views without the search text, late answers ignored, missing data never zero, 360 view, actions by role and recent code, same request on retry, typed confirmation, incomplete deletion is not success, blocked-account notice without loops or private details. Controlled primitives only.');
})().catch(error => { console.error(error); process.exitCode = 1; });
