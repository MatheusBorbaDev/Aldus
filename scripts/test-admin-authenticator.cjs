// Código do autenticador do Admin (01/12/2026): regras e tela reais, com o Supabase simulado. Nenhuma chave é verdadeira.
// O navegador, com banco local, fica em `npm run test:admin:web`. Não prova conta, sessão nem aplicativo autenticador reais.
const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
const makeLoader = require('./community-test-loader.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
const palette = { text: '#111', secondaryText: '#555', surface: '#fff', surfaceSecondary: '#eee', border: '#ccc', accent: '#a54', accentSoft: '#fee', onAccent: '#fff', danger: '#b00', success: '#060', background: '#fff', input: '#fff' };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#fff"/></svg>', KEY = 'CHAVEFICTICIA234567ABCD';

let os = 'web', width = 1440, calls = [], factors = [], replies = {}, openLink = async () => {}, view, verified = 0;
const answer = (name, fallback) => (...args) => { calls.push([name, ...args]); const reply = replies[name]; return Promise.resolve(reply ? reply(...args) : fallback(...args)); };
const mfa = {
  listFactors: answer('list', () => ({ data: { all: factors }, error: null })),
  unenroll: answer('unenroll', ({ factorId }) => { factors = factors.filter(factor => factor.id !== factorId); return { data: {}, error: null }; }),
  enroll: answer('enroll', () => ({ data: { id: 'novo', totp: { secret: KEY, uri: 'otpauth://totp/Aldus:x?secret=' + KEY, qr_code: 'data:image/svg+xml;utf-8,' + SVG } }, error: null })),
  challengeAndVerify: answer('verify', () => ({ data: {}, error: null })),
};
const supabaseModule = { supabase: { auth: { mfa } } };
const overrides = { react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Image: 'Image', Platform: { get OS() { return os; } }, StyleSheet: { create: styles => styles }, Linking: { openURL: link => { calls.push(['link', link]); return openLink(link); } }, useWindowDimensions: () => ({ width, height: 800 }) },
  '@expo/vector-icons': { Ionicons: () => null }, '@expo/vector-icons/Ionicons': () => null,
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) }, '@/src/data/remote/supabase': supabaseModule };
const load = makeLoader(new Proxy(overrides, { getOwnPropertyDescriptor: (target, name) => Object.getOwnPropertyDescriptor(target, name) ?? (/AdminRepository|libraryId|formatBytes|Dialog|Modal/.test(String(name)) ? { configurable: true, enumerable: true, value: {} } : undefined), get: (target, name) => (Object.hasOwn(target, name) ? target[name] : new Proxy({}, { get: () => () => null })) }));
const D = load('src/admin/domain/authenticator.ts'), { AdminMfa } = load('src/admin/presentation/AdminMfa.tsx');

const flush = () => act(async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); });
const text = () => view.root.findAllByType('Text').map(node => node.children.filter(child => typeof child === 'string').join('')).join('\n');
const button = label => view.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === label);
const press = async label => { const found = button(label); assert.ok(found, `${label}\n${text()}`); assert.ok(!found.props.disabled, 'desativado: ' + label); await act(async () => { found.props.onPress(); }); await flush(); };
const field = () => view.root.findByType('TextInput').props, type = value => act(async () => { field().onChangeText(value); });
const start = async ({ list = [], recent = false, reply = {}, platform = 'web', size = 1440 } = {}) => { if (view) await act(async () => view.unmount()); calls = []; factors = list; replies = reply; os = platform; width = size; verified = 0; openLink = async () => {}; await act(async () => { view = create(React.createElement(AdminMfa, { recent, onVerified: () => { verified++; } })); }); await flush(); };
const names = () => calls.map(([name]) => name).join();
const active = { id: 'ativo', factor_type: 'totp', status: 'verified', friendly_name: 'Aldus Admin antigo' }, half = id => ({ id, factor_type: 'totp', status: 'unverified', friendly_name: 'Aldus Admin ' + id });

(async () => {
  // Regras: só números e espaços viram código. Um texto com letras é a chave, e dela não sai nenhum número.
  for (const [value, code] of [['123456', '123456'], ['123 456', '123456'], [' 12-34 ', '1234'], ['1234567890', '123456'], ['', '']]) assert.deepEqual(D.readCode(value), { code, isKey: false }, value);
  for (const value of [KEY, 'abc', '12345a', 'chave 2 3 4 5 6 7']) assert.deepEqual(D.readCode(value), { code: '', isKey: true }, value);
  assert.deepEqual(['123456', '12345', '1234567', '12345a', ''].map(D.isCode), [true, false, false, false, false]); assert.equal(D.groupKey('ABCD EFGH2345X'), 'ABCD EFGH 2345 X'); assert.equal(D.groupKey('ABCD'), 'ABCD');
  // Só configurações do Admin pela metade podem ser apagadas.
  const other = [active, half('a'), { ...half('b'), factor_type: 'phone' }, { ...half('c'), friendly_name: 'Outro app' }, { ...half('d'), friendly_name: undefined }];
  assert.deepEqual(D.unfinishedFactors(other), ['a']); assert.equal(D.activeFactor(other), 'ativo'); assert.equal(D.activeFactor([half('a'), { ...active, factor_type: 'phone' }]), '');
  // QR code: o "#" é codificado, e só um SVG é aceito. O botão só abre endereços de autenticador.
  for (const value of [SVG, 'data:image/svg+xml;utf-8,' + SVG, '<?xml version="1.0"?>\n' + SVG]) { const image = D.qrImage(value); assert.ok(image.startsWith('data:image/svg+xml;charset=utf-8,') && !image.slice(20).includes('#')); assert.ok(decodeURIComponent(image).includes('fill="#fff"')); }
  for (const value of ['', null, undefined, 'https://exemplo.invalid/qr.svg', 'data:image/png;base64,AAAA', '<html><svg></svg></html>', '<svgx>']) assert.equal(D.qrImage(value), null, String(value));
  assert.deepEqual(['otpauth://totp/Aldus', 'OTPAUTH://TOTP/x', 'https://totp/', 'javascript:alert(1)', 'otpauth://hotp/x', null].map(D.isAuthenticatorLink), [true, true, false, false, false, false]);
  assert.match(D.verifyMessage({ code: 'mfa_verification_failed', status: 422 }), /errado ou vencido.*data e a hora/s); assert.match(D.verifyMessage({ code: 'mfa_challenge_expired' }), /errado ou vencido/); assert.match(D.verifyMessage({ status: 422 }), /errado ou vencido/); assert.match(D.verifyMessage({ status: 422, code: 'outro_motivo' }), /Nada foi liberado/); assert.match(D.verifyMessage({ status: 429 }), /Muitas tentativas/); assert.match(D.verifyMessage({ code: 'over_request_rate_limit' }), /Muitas/); for (const error of [null, undefined, { status: 500 }, {}]) assert.match(D.verifyMessage(error), /Nada foi liberado/);

  // Primeira vez no PC: QR code com fundo branco, chave escondida e campo só de números. Nada é criado antes do toque.
  await start(); assert.equal(names(), 'list'); assert.equal(view.root.findAllByType('TextInput').length, 0); await press('Configurar autenticador');
  assert.equal(names(), 'list,list,enroll'); assert.equal(calls.at(-1)[1].issuer, 'Aldus'); assert.ok(calls.at(-1)[1].friendlyName.startsWith('Aldus Admin '));
  const picture = view.root.findByType('Image'); assert.ok(picture.props.source.uri.startsWith('data:image/svg+xml;charset=utf-8,')); assert.equal(picture.props.accessibilityLabel, 'QR code para configurar o autenticador'); assert.equal(picture.parent.props.style.backgroundColor, '#FFFFFF');
  assert.ok(!text().replace(/\s/g, '').includes(KEY), 'a chave começa escondida'); assert.equal(button('Abrir no autenticador'), undefined, 'no PC, o QR code basta');
  assert.deepEqual([field().inputMode, field().autoComplete, field().secureTextEntry], ['numeric', 'one-time-code', false]);
  await press('Não consigo ler: ver a chave'); assert.ok(text().includes(D.groupKey(KEY))); assert.match(text(), /Não mande captura/); await press('Esconder a chave'); assert.ok(!text().includes(D.groupKey(KEY)));

  // O erro da captura: colar a chave no campo. A tela explica, e o botão continua desativado.
  await type(KEY); assert.equal(field().value, ''); assert.match(text(), /Isso parece ser a chave/); assert.ok(button('Confirmar código').props.disabled); await act(async () => field().onSubmitEditing()); await flush(); assert.ok(!names().includes('verify'));
  await type('123 4567'); assert.equal(field().value, '123456'); assert.ok(!/parece ser a chave/.test(text()));
  // Código errado: mensagem clara, campo vazio e nada liberado. Depois, o certo libera, e a chave some da tela.
  replies.verify = () => ({ data: null, error: { code: 'mfa_verification_failed', status: 422 } }); await press('Confirmar código'); assert.deepEqual(calls.at(-1), ['verify', { factorId: 'novo', code: '123456' }]); assert.match(text(), /errado ou vencido/); assert.deepEqual([field().value, verified], ['', 0]); assert.equal(view.root.findAllByType('Image').length, 1, 'o QR code continua');
  await type('1'); assert.ok(!/errado ou vencido/.test(text())); replies = {}; await type('654321'); await act(async () => { field().onSubmitEditing(); }); await flush(); assert.equal(verified, 1, 'Enter também confirma'); assert.equal(view.root.findAllByType('Image').length, 0); assert.match(text(), /digite o código de 6 números do Aldus/);
  replies.verify = () => { throw Error('sem internet'); }; await type('111111'); await press('Confirmar código'); assert.match(text(), /Nada foi liberado/); assert.equal(verified, 1);

  // Configuração pela metade: recomeçar apaga só ela, antes de criar a nova. Sem conseguir apagar, nenhuma chave nova é criada.
  await start({ list: [half('velha1'), half('velha2'), { ...half('outra'), friendly_name: 'Outro app' }] }); assert.match(text(), /não foi concluída/); assert.ok(!calls.some(([name]) => name === 'unenroll'), 'nada é apagado antes do toque'); await press('Começar de novo');
  assert.deepEqual(calls.slice(2).map(([name, args]) => [name, args.factorId]), [['unenroll', 'velha1'], ['unenroll', 'velha2'], ['enroll', undefined]]);
  factors = [...factors, half('novo')]; await press('Gerar outra chave'); assert.deepEqual(calls.slice(-2).map(([name, args]) => [name, args.factorId]), [['unenroll', 'novo'], ['enroll', undefined]], 'a chave anterior deixa de valer');
  await start({ list: [half('velha')], reply: { unenroll: () => ({ data: null, error: { status: 500 } }) } }); await press('Começar de novo'); assert.ok(!calls.some(([name]) => name === 'enroll')); assert.match(text(), /Não foi possível criar o QR code/);
  // Um autenticador que apareceu nesse meio-tempo (em outra aba) não é trocado.
  await start({ list: [half('velha')] }); factors = [active, half('velha')]; await press('Começar de novo'); assert.equal(names(), 'list,list'); assert.match(text(), /digite o código de 6 números do Aldus/);

  // Autenticador que já funciona: só pede o código, sem opção de apagar ou trocar.
  await start({ list: [half('velha'), active] }); for (const label of ['Configurar autenticador', 'Começar de novo', 'Gerar outra chave']) assert.equal(button(label), undefined, label);
  assert.match(text(), /painel do Supabase/); await type('222222'); await press('Confirmar código'); assert.deepEqual(calls.at(-1), ['verify', { factorId: 'ativo', code: '222222' }]); assert.ok(!names().includes('unenroll') && !names().includes('enroll'));
  // Lista indisponível: nada é criado às cegas, e dá para tentar de novo.
  for (const list of [() => ({ data: null, error: { status: 500 } }), () => Promise.reject(Error('sem internet'))]) { await start({ reply: { list } }); assert.match(text(), /Não foi possível conferir/); assert.equal(button('Configurar autenticador'), undefined); replies = {}; await press('Tentar de novo'); assert.ok(button('Configurar autenticador')); }
  // Dois toques seguidos criam uma chave só.
  await start(); await act(async () => { const { onPress } = button('Configurar autenticador').props; onPress(); onPress(); }); await flush(); assert.equal(calls.filter(([name]) => name === 'enroll').length, 1);
  // Sair no meio: a resposta atrasada não mexe na tela nem confirma nada.
  let release; await start({ list: [active], reply: { verify: () => new Promise(resolve => { release = resolve; }) } }); await type('333333'); await press('Confirmar código'); await act(async () => view.unmount()); view = null; release({ data: {}, error: null }); await Promise.resolve(); await Promise.resolve(); assert.equal(verified, 0);

  // Celular: o botão abre o aplicativo. No Android, o QR code dá lugar à chave. Se nada abrir, a chave aparece.
  await start({ size: 390 }); await press('Configurar autenticador'); assert.equal(view.root.findAllByType('Image').length, 1); openLink = async () => { throw Error('nenhum app'); }; await press('Abrir no autenticador'); assert.ok(calls.at(-1)[1].startsWith('otpauth://totp/Aldus')); assert.match(text(), /Nenhum aplicativo autenticador abriu/); assert.ok(text().includes(D.groupKey(KEY)));
  await start({ platform: 'android', size: 390 }); await press('Configurar autenticador'); assert.equal(view.root.findAllByType('Image').length, 0); assert.ok(text().includes(D.groupKey(KEY)) && button('Abrir no autenticador'));
  await start({ reply: { enroll: () => ({ data: { id: 'novo', totp: { secret: KEY, uri: 'https://exemplo.invalid', qr_code: 'texto' } }, error: null }) }, size: 390 }); await press('Configurar autenticador'); assert.equal(view.root.findAllByType('Image').length, 0); assert.ok(text().includes(D.groupKey(KEY)), 'sem QR code válido, a chave aparece'); assert.equal(button('Abrir no autenticador'), undefined, 'endereço estranho não é aberto');
  // Código recente: só a confirmação, e nenhum nome técnico.
  await start({ list: [active], recent: true }); assert.match(text(), /Código confirmado pelo servidor/); assert.equal(view.root.findAllByType('TextInput').length, 0);
  for (const list of [[], [half('x')], [active]]) { await start({ list }); assert.ok(!/TOTP|MFA|segundo fator/i.test(text()), text()); }

  // A exigência do servidor não mudou: esta tela não altera migrations nem funções, e nada guarda ou registra a chave.
  const sources = ['src/admin/presentation/AdminMfa.tsx', 'src/admin/domain/authenticator.ts'].map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(sources, /console\.|AsyncStorage|localStorage|sessionStorage|fetch\(|https?:\/\/(?!www\.w3)/); assert.match(fs.readFileSync('src/admin/presentation/AdminScreen.tsx', 'utf8'), /<AdminMfa key=\{session\.userId\} /);
  const sql = fs.readFileSync('supabase/migrations/20261015194604_aldus_admin.sql', 'utf8'); for (const rule of ["auth.jwt()->>'aal'='aal2'", "f.status='verified' and f.factor_type='totp'", "interval '10 minutes'"]) assert.ok(sql.includes(rule), rule);
  await act(async () => view.unmount());
  console.log('PASS Admin authenticator: QR code encoded and shown only as an image, key hidden and never mistaken for the code, unfinished setups removed before a new key, working authenticator never replaced, clear errors, one action at a time, phone and Android paths, nothing stored or logged; server rule unchanged.');
})().catch(error => { console.error(error); process.exitCode = 1; });
