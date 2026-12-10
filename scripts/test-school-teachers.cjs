// Escolas, etapa 1 (03/12/2026): pedido para ser professor e aprovação pelo dono, com o plano grátis só para escola pública.
// Servidor: a migration real num PostgreSQL local (PGlite). App: regras do formulário, repositório, tela do pedido e painel do Admin.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const { fixture } = require('./admin-test-fixture.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

(async () => {
  // --- Servidor ---
  const f = await fixture(); await f.db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, f.ids.owner]);
  await f.db.exec('reset role'); await f.db.exec(fs.readFileSync('supabase/migrations/20261203170000_school_teachers.sql', 'utf8'));
  await f.db.query("update public.profiles set username='prof_ficticia' where id=$1", [f.ids.second]);
  const rpc = async (who, sql, params = []) => { await f.as(who); try { return (await f.db.query(sql, params)).rows[0]?.v; } finally { await f.db.exec('reset role'); } };
  const request = (who, values) => rpc(who, 'select public.school_request_teacher($1,$2,$3,$4,$5,$6) as v', values);
  const valid = ['Maria Fictícia', 'Escola Estadual Exemplo', 'public', 'Florianópolis', 'sc', 'Turmas do 1º ano'];
  for (const [index, bad] of [[0, 'Ma'], [1, 'EE'], [2, 'municipal'], [3, 'X'], [4, 'SCX'], [5, 'x'.repeat(601)]])
    await assert.rejects(request('second', valid.map((value, i) => i === index ? bad : value)), undefined, 'campo inválido ' + index);
  const mine = await request('second', valid);
  assert.equal(mine.status, 'pending'); assert.equal(mine.state, 'SC', 'UF em maiúsculas'); assert.equal(mine.publicPlan, false); assert.equal(mine.revision, 1);
  assert.equal((await rpc('second', 'select public.school_my_teacher() as v')).schoolName, 'Escola Estadual Exemplo');
  assert.equal(await rpc('user', 'select public.school_my_teacher() as v'), null, 'cada um vê só o seu pedido');
  await f.as('second'); await assert.rejects(f.db.query('select * from public.school_teachers'), /permission denied/, 'tabela fechada'); await f.db.exec('reset role');
  await assert.rejects(rpc('second', "select public.school_admin_teachers('pending') as v"), /denied/, 'quem pede não vê a lista');
  const list = await rpc('owner', "select public.school_admin_teachers('pending') as v");
  assert.equal(list.length, 1); assert.equal(list[0].username, 'prof_ficticia'); assert.equal(list[0].userId, f.ids.second); assert.ok(!JSON.stringify(list).includes('@'), 'nenhum e-mail na lista');
  const decide = (who, id, revision, decision, publicPlan, reason = 'Conferido com a escola') => rpc(who, 'select public.school_admin_decide($1,$2,$3,$4,$5,$6) as v', [id, f.ids.second, revision, decision, publicPlan, reason]);
  await assert.rejects(decide('user', uuid(1), 1, 'approve', true), /denied/, 'conta sem permissão não decide');
  await assert.rejects(decide('owner', uuid(1), 1, 'approve', true, 'curto'), /invalid command/, 'motivo obrigatório');
  assert.deepEqual(await decide('owner', uuid(2), 9, 'approve', true), { ok: false, code: 'conflict', revision: 1 }, 'revisão conferida');
  const approved = await decide('owner', uuid(3), 1, 'approve', true); assert.equal(approved.ok, true); assert.equal(approved.revision, 2);
  assert.equal((await decide('owner', uuid(3), 1, 'approve', true)).replayed, true, 'o mesmo pedido não decide duas vezes');
  const after = await rpc('second', 'select public.school_my_teacher() as v'); assert.equal(after.status, 'approved'); assert.equal(after.publicPlan, true);
  await assert.rejects(request('second', valid), /already approved/, 'aprovado não troca os dados pelo pedido');
  await f.db.exec('reset role');
  const audit = (await f.db.query("select action, outcome, reason, changes from public.aldus_admin_audit where resource='school_teacher' order by id")).rows;
  assert.equal(audit.length, 1); assert.equal(audit[0].action, 'approve'); assert.equal(audit[0].changes.publicPlan, true); assert.equal(audit[0].reason, 'Conferido com a escola');
  assert.equal((await decide('owner', uuid(4), 2, 'revoke', false)).ok, true); assert.equal((await rpc('second', 'select public.school_my_teacher() as v')).publicPlan, false);
  // Escola particular nunca ganha o plano grátis.
  const privateSchool = await request('second', [...valid.slice(0, 2), 'private', ...valid.slice(3)]); assert.equal(privateSchool.status, 'pending');
  await assert.rejects(decide('owner', uuid(5), privateSchool.revision, 'approve', true), /public plan needs a public school/);
  assert.equal((await decide('owner', uuid(6), privateSchool.revision, 'approve', false)).ok, true);
  await f.db.close();

  // --- App: regras do formulário e leitura das respostas ---
  const plain = require('./community-test-loader.cjs')({});
  const domain = plain('src/domain/schools/teacherRequest.ts');
  const form = { fullName: 'Maria Fictícia', schoolName: 'Escola Estadual Exemplo', network: 'public', city: 'Florianópolis', state: 'sc', message: '' };
  assert.equal(domain.teacherRequestProblem(form), null);
  assert.match(domain.teacherRequestProblem({ ...form, state: 'XX' }), /estado/); assert.match(domain.teacherRequestProblem({ ...form, fullName: 'Ma' }), /nome completo/);
  assert.equal(domain.parseTeacherRequest({ ...mine, status: 'outro' }), null); assert.equal(domain.parseTeacherRequest(mine).fullName, 'Maria Fictícia');
  assert.equal(domain.parseAdminTeacherRequests([{ ...mine, userId: 'u', username: null }])[0].userId, 'u'); assert.equal(domain.parseAdminTeacherRequests([{ ...mine }]), null);

  // --- App: tela do pedido (com a chave ligada) e painel do Admin ---
  const calls = []; let stored = null;
  const repository = { schoolTeachers: {
    mine: async () => stored,
    request: async value => { calls.push(['request', value]); stored = { ...value, state: value.state.toUpperCase(), status: 'pending', publicPlan: false, requestedAt: '2026-12-03T12:00:00Z', decidedAt: null, revision: 1 }; return stored; },
    adminList: async status => { calls.push(['list', status]); return status === 'pending' ? [{ ...mine, userId: 'u2', username: 'prof_ficticia', revision: 1 }] : []; },
    adminDecide: async input => { calls.push(['decide', input]); return { ok: true }; },
  } };
  const ui = (enabled) => require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Switch: 'Switch' },
    'expo-router': { router: { push() {} } },
    '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children },
    '@/src/presentation/components/SettingsLayout': { SettingsLayout: ({ children }) => React.createElement('View', null, children), SettingsGroup: ({ title, children }) => React.createElement('View', null, React.createElement('Text', null, title), children) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { text: '#111', secondaryText: '#555', border: '#ccc', surface: '#fff', accent: '#a00', accentSoft: '#fee', onAccent: '#fff', danger: '#b00' } }) },
    '@/src/data/schools/SchoolTeacherRepository': repository,
    '@/src/domain/schools/schoolsFeature': { SCHOOLS_ENABLED: enabled, SCHOOL_CLASSES_ENABLED: false },
    './components': { Button: p => React.createElement('Pressable', { accessibilityLabel: p.title, onPress: p.onPress, disabled: p.disabled }), Card: ({ children }) => React.createElement('View', null, children),
      Field: p => React.createElement('TextInput', { accessibilityLabel: p.label, value: p.value, onChangeText: p.onChange }), Label: ({ children }) => React.createElement('Text', null, children),
      Muted: ({ children }) => React.createElement('Text', null, children), dateLabel: () => '03/12/2026', rowStyle: {} },
    '@/src/domain/entities/libraryId': { newLibraryId: () => 'req-1' },
  });
  let tree; const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const render = async element => { if (tree) await act(async () => tree.unmount()); await act(async () => { tree = create(element); }); await flush(); };
  const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  const by = (type, label) => tree.root.findAll(n => n.type === type && n.props.accessibilityLabel === label)[0];
  await render(React.createElement(ui(false)('app/schools/teacher.tsx').default)); assert.match(text(), /estão chegando ao Aldus/); assert.equal(calls.length, 0, 'chave desligada: nada é pedido ao servidor');
  await render(React.createElement(ui(true)('app/schools/teacher.tsx').default));
  assert.equal(by('Pressable', 'Enviar pedido').props.disabled, true, 'formulário vazio não envia');
  for (const [label, value] of [['Seu nome completo', 'Maria Fictícia'], ['Nome da escola', 'Escola Estadual Exemplo'], ['Cidade da escola', 'Florianópolis'], ['Estado (UF)', 'sc1']])
    await act(async () => by('TextInput', label).props.onChangeText(value));
  assert.equal(by('TextInput', 'Estado (UF)').props.value, 'SC', 'UF só letras, em maiúsculas');
  await act(async () => { await by('Pressable', 'Enviar pedido').props.onPress(); }); await flush();
  assert.equal(calls[0][0], 'request'); assert.equal(calls[0][1].network, 'public'); assert.match(text(), /Pedido enviado/);
  const { AdminTeachers } = ui(true)('src/admin/presentation/AdminTeachers.tsx');
  await render(React.createElement(AdminTeachers, { enabled: true, reload: 0 }));
  assert.match(text(), /Maria Fictícia · @prof_ficticia/); assert.match(text(), /Escola Estadual Exemplo \(pública\)/);
  await act(async () => { await by('Pressable', 'Aprovar Maria Fictícia').props.onPress(); }); assert.match(text(), /Escreva o motivo/, 'sem motivo, nada é enviado'); assert.ok(!calls.some(c => c[0] === 'decide'));
  await act(async () => by('TextInput', 'Motivo da decisão sobre Maria Fictícia').props.onChangeText('Conferido com a escola'));
  await act(async () => tree.root.findAll(n => n.type === 'Switch')[0].props.onValueChange(true));
  await act(async () => { await by('Pressable', 'Aprovar Maria Fictícia').props.onPress(); }); await flush();
  const decided = calls.find(c => c[0] === 'decide')[1];
  assert.deepEqual({ ...decided }, { requestId: 'req-1', userId: 'u2', revision: 1, decision: 'approve', publicPlan: true, reason: 'Conferido com a escola' });
  await render(React.createElement(AdminTeachers, { enabled: false, reload: 0 })); assert.equal(by('Pressable', 'Aprovar Maria Fictícia').props.disabled, true, 'sem confirmação do Admin, não decide');
  // B44 (auditoria 08/12/2026): trocar de aba rápido não deixa a lista da aba anterior chegar depois e tomar o lugar da atual.
  { const list = repository.schoolTeachers.adminList, waiting = {};
    repository.schoolTeachers.adminList = status => status === 'approved' ? new Promise(resolve => { waiting.approved = resolve; }) : list(status);
    await act(async () => by('Pressable', 'Aprovados').props.onPress()); await act(async () => by('Pressable', 'Recusados').props.onPress()); await flush();
    assert.match(text(), /Nada por aqui/);
    await act(async () => waiting.approved([{ ...mine, userId: 'u9', username: 'atrasada', revision: 1 }])); await flush();
    assert.doesNotMatch(text(), /@atrasada/, 'a resposta atrasada da aba anterior é descartada'); assert.match(text(), /Nada por aqui/);
    repository.schoolTeachers.adminList = list; }
  await act(async () => tree.unmount());
  console.log('PASS school teachers: pedido validado no servidor e no app (UF, rede, tamanhos), cada um vê só o seu, tabela fechada, lista do Admin sem e-mail, decisão com motivo, revisão, repetição sem efeito e auditoria; plano grátis só para escola pública; tela do pedido escondida pela chave; painel do Admin. PGlite local.');
})().catch(error => { console.error(error); process.exitCode = 1; });
