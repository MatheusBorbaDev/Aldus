// Diagnóstico para o suporte (plano Bitlab, Onda 2, B5): o relatório traz versão, aparelho, conta mascarada, sincronização, espaço,
// notificações e recursos; o que o aparelho não informou fica "indisponível"; nunca e-mail, token ou id inteiro. Tela real, aparelho
// simulado, sem rede.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;

(async () => {
  const plain = require('./community-test-loader.cjs')({});
  const report = plain('src/domain/support/diagnosticReport.ts');
  const device = plain('src/presentation/services/deviceDiagnostics.ts');
  const USER = '3f2a9c1e-7b4d-4e8a-9f10-22c4d8e5a1b2';
  const base = {
    now: new Date(2026, 11, 10, 15, 0), app: { version: '1.0.0-beta.2', build: '25', revision: 'a72fadb' },
    device: { platform: 'android', osVersion: 'Android 14 (API 34)', browser: null }, online: true,
    account: { signedIn: true, userId: USER, plan: 'Gratuito' },
    sync: { running: false, pending: 2, conflicts: 1, lastSync: new Date(2026, 11, 10, 14, 30).getTime(), error: null },
    storage: { freeBytes: 5 * 1024 ** 3, usedBytes: null, quotaBytes: null }, notifications: 'denied', flags: { Comunidade: true, Escolas: false },
  };
  const text = report.diagnosticReportText(base);
  for (const expected of ['- Versão: 1.0.0-beta.2', '- Build: 25', '- Código: a72fadb', '- Sistema: Android 14 (API 34)', '- Internet: conectado',
    '- Identificação: …a1b2', '- Plano: Gratuito', '- Estado: com pendências', '- Operações pendentes: 2', '- Conflitos: 1', '- Livre: 5 GB',
    '- Notificações: negadas', '- Comunidade: ligado', '- Escolas: desligado']) assert.ok(text.includes(expected), expected);
  assert.ok(!text.includes(USER), 'o id inteiro não sai'); assert.ok(!/Navegador/.test(text), 'navegador só no site');
  // NÃO INVENTAR DADOS: sem informação, "indisponível", nunca zero.
  const unknown = report.diagnosticReportText({ ...base, app: { version: '1.0.0-beta.2', build: '25', revision: null }, online: null,
    account: { signedIn: true, userId: null, plan: null }, sync: null, storage: { freeBytes: null, usedBytes: null, quotaBytes: null }, notifications: null });
  for (const expected of ['- Código: indisponível', '- Internet: indisponível', '- Identificação: indisponível', '- Plano: indisponível',
    '- Livre: indisponível', '- Notificações: indisponível']) assert.ok(unknown.includes(expected), expected);
  assert.ok(!/: 0 B|: 0$/m.test(unknown), 'nada vira zero sem medição');
  // Sem conta: nada da conta e a sincronização aparece desligada.
  const guest = report.diagnosticReportText({ ...base, account: { signedIn: false, userId: null, plan: null }, sync: null });
  assert.ok(guest.includes('- Situação: sem conta conectada') && guest.includes('- Estado: desligada sem conta') && !guest.includes('Identificação'));
  // Um erro de sync que carregue e-mail, token ou id sai limpo.
  const leaky = report.diagnosticReportText({ ...base, sync: { ...base.sync, error: `Falhou para ana.leitora@exemplo.com com eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abc e ${USER} chave sb_4f9d2a8c7e1b3f5a9d2c8e7b1a4f6d3c2b` } });
  assert.ok(!/@exemplo|eyJhbG|3f2a9c1e|sb_4f9d/.test(leaky), leaky);
  assert.ok(leaky.includes('[e-mail removido]') && leaky.includes('[token removido]') && leaky.includes('[id removido]') && leaky.includes('[chave removida]'));
  assert.equal(report.scrubReport('Código: a72fadb'), 'Código: a72fadb', 'o commit curto fica');
  assert.equal(report.formatBytes(1536), '1,5 KB'); assert.equal(report.formatBytes(null), 'indisponível'); assert.equal(report.maskAccountId('abc'), 'indisponível');
  // Navegador e sistema pelo user agent, sem guardar a string inteira.
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  assert.equal(device.browserName(ua), 'Chrome 131'); assert.equal(device.systemName(ua), 'Windows');
  assert.equal(device.browserName(ua + ' Edg/131.0.0.0'), 'Edge 131');
  assert.equal(device.systemName('Mozilla/5.0 (Linux; Android 14; 23124RA7EO) Chrome/131'), 'Android 14');
  assert.equal(device.browserName('Mozilla/5.0 (Macintosh) AppleWebKit Version/17.4 Safari/605.1.15'), 'Safari 17');

  // Tela real: mostra as linhas, copia o mesmo texto do relatório e explica a falha de cópia.
  const copied = []; let copyFails = false;
  const Text = props => h('Text', props, props.children), Btn = props => h('Button', props);
  const loader = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { StyleSheet: { create: s => s }, View: props => h('View', props, props.children) },
    '@/src/ui': { AppText: Text, Button: Btn, Screen: props => h('Screen', props, props.header, props.children), ScreenHeader: props => h('Header', props), radius: { lg: 8 }, space: { xs: 2, sm: 4, md: 8, lg: 12 } },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { border: '#ccc', surface: '#fff', accent: '#a00', danger: '#a00' } }) },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ session: { user: { id: USER, email: 'ana.leitora@exemplo.com' } } }) },
    '@/src/presentation/contexts/PublicSettingsContext': { usePublicSettings: () => ({ settings: { communityEnabled: true } }) },
    '@/src/presentation/components/LibrarySyncControls': { useLibrarySync: () => ({ version: 1, status: { running: false, pendingFiles: 1, error: null },
      engine: { status: { running: false, pending: 2, conflicts: 0, lastSync: null, error: null }, quota: { effectivePlan: 'free' } } }) },
    '@/src/presentation/components/MotionCuesControl': { MOTION_CUES_SUPPORTED: true },
    '@/src/core/utils/appUpdate': { pageRevision: async () => '2ac57cd' },
    '@/src/presentation/services/deviceDiagnostics': { collectDeviceDiagnostics: async () => ({ platform: 'web', osVersion: 'Windows', browser: 'Chrome 131', online: false, freeBytes: null, usedBytes: 10 * 1024 ** 2, quotaBytes: null, notifications: 'undetermined' }) },
    '@/src/presentation/services/exportFile': { copyText: async value => { if (copyFails) throw new Error('O navegador não permitiu copiar. Baixe o arquivo.'); copied.push(value); }, shareMessage: async () => 'shared' },
    '@/src/presentation/i18n/ptBR': { planLabel: plan => plan === 'free' ? 'Gratuito' : plan },
    '@/src/legal/appMetadata': { getAppMetadata: () => ({ version: '1.0.0-beta.2', build: '25', revision: null }) },
  });
  const { DiagnosticsScreen } = loader('src/presentation/screens/DiagnosticsScreen.tsx');
  let tree; await act(async () => { tree = create(h(DiagnosticsScreen, { now: () => new Date(2026, 11, 10, 15, 0) })); });
  const texts = () => tree.root.findAllByType('Text').map(node => [].concat(node.props.children).join('')).join('\n');
  const press = async label => act(async () => tree.root.findAll(n => n.type === 'Button' && n.props.label === label)[0].props.onPress());
  for (const expected of ['Navegador', '2ac57cd', 'Chrome 131', 'sem conexão', '…a1b2', 'Gratuito', 'com pendências', 'nunca neste aparelho', 'Usado pelo Aldus', '10 MB', 'ainda não pedidas'])
    assert.ok(texts().includes(expected), expected);
  assert.ok(!texts().includes('exemplo.com'), 'a tela não mostra o e-mail');
  await press('Copiar relatório');
  assert.equal(copied.length, 1); assert.ok(copied[0].startsWith('Diagnóstico do Aldus') && copied[0].includes('- Operações pendentes: 3') && !copied[0].includes('exemplo.com'));
  assert.ok(texts().includes('Relatório copiado.'));
  copyFails = true; await press('Copiar relatório');
  assert.ok(texts().includes('Não foi possível copiar aqui. Use Compartilhar ou selecione o texto abaixo.') && !texts().includes('Baixe o arquivo') && !texts().includes('Relatório copiado.'));
  await act(async () => tree.unmount());
  console.log('PASS diagnostics: versão, aparelho, conta mascarada (…a1b2), sincronização, espaço, notificações e recursos; "indisponível" sem medição (nunca zero); e-mail, token, id e chave removidos mesmo dentro de um erro; a tela copia o mesmo relatório e explica a falha da cópia.');
})().catch(error => { console.error(error); process.exit(1); });
