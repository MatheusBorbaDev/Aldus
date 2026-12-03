// Histórico do armazenamento no painel (03/12/2026): um retrato por dia, gravado na consulta do painel, só para quem tem métricas; nada
// antes do primeiro dia nem nos dias sem consulta. Servidor na migration real (PGlite); app: validação da resposta e a parte do painel.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const { fixture } = require('./admin-test-fixture.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;

(async () => {
  // --- Servidor ---
  const f = await fixture(); await f.db.query('select aldus_admin_private.bootstrap_owner($1,$2)', [f.ownerEmail, f.ids.owner]);
  await f.db.exec('reset role'); await f.db.exec(fs.readFileSync('supabase/migrations/20261203150000_storage_history.sql', 'utf8'));
  const history = async (who, days = 90) => { await f.as(who); return (await f.db.query('select public.aldus_admin_storage_history($1) as v', [days])).rows[0].v; };
  await f.db.exec('reset role');
  const base = (await f.db.query('select aldus_admin_private.usage() as u')).rows[0].u, baseBytes = Number(base.storageBytes), baseObjects = Number(base.objects);
  await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-private-library',$1,$2),('aldus-private-library',$3,$4)",
    [`${f.ids.user}/a/${'1'.repeat(64)}.epub`, { size: 1000 }, `${f.ids.second}/b/${'2'.repeat(64)}.pdf`, { size: 500 }]);
  const first = await history('owner');
  assert.equal(first.version, 1); assert.equal(first.days.length, 1, 'só o dia de hoje existe'); assert.equal(first.firstDay, first.today);
  assert.deepEqual(Object.keys(first.days[0]).sort(), ['books', 'day', 'objects', 'storageBytes'], 'só agregados');
  assert.equal(first.days[0].storageBytes, baseBytes + 1500); assert.equal(first.days[0].objects, baseObjects + 2);
  // Mesma data: vale a última consulta (um retrato por dia).
  await f.db.exec('reset role'); await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('aldus-private-library',$1,$2)", [`${f.ids.user}/c/${'3'.repeat(64)}.epub`, { size: 250 }]);
  const again = await history('owner'); assert.equal(again.days.length, 1); assert.equal(again.days[0].storageBytes, baseBytes + 1750);
  // Dias antigos (inseridos aqui como se o painel tivesse sido aberto) entram na janela pedida; fora dela, não.
  await f.db.exec('reset role');
  await f.db.query("insert into public.aldus_storage_daily(day,storage_bytes,objects,unknown_size_objects,books) values((now() at time zone 'America/Sao_Paulo')::date - 10, 900, 1, 0, 1), ((now() at time zone 'America/Sao_Paulo')::date - 200, 100, 1, 0, 1)");
  const window90 = await history('owner'); assert.deepEqual(window90.days.map(d => d.storageBytes), [900, baseBytes + 1750], 'janela de 90 dias, em ordem');
  assert.equal(window90.firstDay < window90.days[0].day, true, 'o primeiro dia medido aparece mesmo fora da janela');
  // Arquivo sem tamanho confiável já é recusado pelo banco (trusted storage size); o dia "em verificação" fica coberto no app, abaixo.
  // Quem não tem métricas, conta comum e visitante: barrados. Pedido fora do limite: recusado. Tabela fechada.
  await assert.rejects(() => history('user'), /denied/); await assert.rejects(() => history(null), /permission denied/);
  await assert.rejects(() => history('owner', 0), /invalid days/); await assert.rejects(() => history('owner', 400), /invalid days/);
  await f.as('owner'); await assert.rejects(f.db.query('select * from public.aldus_storage_daily'), /permission denied/);
  await f.db.close();

  // --- App ---
  const load = require('./community-test-loader.cjs')({});
  const domain = load('src/admin/domain/storageHistory.ts');
  const ok = { version: 1, today: '2026-12-03', firstDay: '2026-11-20', days: [{ day: '2026-12-03', storageBytes: 2000, objects: 3, books: 2 }, { day: '2026-11-20', storageBytes: 500, objects: 1, books: 1 }] };
  const parsed = domain.parseStorageHistory(ok); assert.deepEqual(parsed.days.map(d => d.day), ['2026-11-20', '2026-12-03'], 'ordem por dia');
  assert.deepEqual(domain.storageGrowth(parsed), { bytes: 1500, from: '2026-11-20', to: '2026-12-03' });
  assert.equal(domain.storageGrowth({ ...parsed, days: [parsed.days[0]] }), null, 'um dia só: sem comparação');
  assert.equal(domain.storageGrowth({ ...parsed, days: [{ ...parsed.days[0], storageBytes: null }, parsed.days[1]] }), null, 'sem tamanho conhecido nos dois: sem comparação');
  for (const bad of [null, { ...ok, version: 2 }, { ...ok, today: 'ontem' }, { ...ok, days: [{ day: '2026-12-03', storageBytes: -1, objects: 1, books: 1 }] }, { ...ok, days: [{ day: 'x', storageBytes: 1, objects: 1, books: 1 }] }])
    assert.equal(domain.parseStorageHistory(bad), null);
  let answer = ok, fail = false;
  const view = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text' },
    './components': { bytes: n => `${n} B`, Label: ({ children }) => React.createElement('Text', null, children), Muted: ({ children }) => React.createElement('Text', null, children) },
    '../data/AdminRepository': { adminRepository: { storageHistory: async () => { if (fail) throw Error('offline'); return domain.parseStorageHistory(answer); } } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { surfaceSecondary: '#eee', accent: '#a00' } }) },
    '@/src/presentation/i18n/ptBR': { dayLabel: d => d.split('-').reverse().join('/'), numberLabel: n => String(n) },
  });
  const { AdminStorageHistory } = view('src/admin/presentation/AdminStorageHistory.tsx');
  let tree; const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const render = async () => { if (tree) await act(async () => tree.unmount()); await act(async () => { tree = create(React.createElement(AdminStorageHistory)); }); await flush(); };
  const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
  await render();
  assert.match(text(), /Medido desde 20\/11\/2026/); assert.match(text(), /nada antes disso foi estimado/); assert.match(text(), /De 20\/11\/2026 a 03\/12\/2026: cresceu 1500 B\./);
  assert.ok(tree.root.findAll(n => n.type === 'View' && n.props.accessibilityLabel === '03/12/2026: 2000 B, 2 livros').length === 1);
  answer = { ...ok, days: [{ day: '2026-12-03', storageBytes: null, objects: 3, books: 2 }] }; await render(); assert.ok(tree.root.findAll(n => n.type === 'View' && n.props.accessibilityLabel === '03/12/2026: tamanho em verificação, 2 livros').length === 1);
  answer = { ...ok, firstDay: null, days: [] }; await render(); assert.match(text(), /Ainda sem dias medidos/); assert.ok(!/cresceu/.test(text()));
  fail = true; await render(); assert.match(text(), /Histórico do armazenamento indisponível agora/);
  await act(async () => tree.unmount());
  console.log('PASS storage history: retrato por dia na consulta do painel (o último do dia vale), janela de dias, primeiro dia, tamanho em verificação sem número, só para quem tem métricas, tabela fechada; app valida a resposta, compara só dias com tamanho conhecido e nunca estima. PGlite local.');
})().catch(error => { console.error(error); process.exitCode = 1; });
