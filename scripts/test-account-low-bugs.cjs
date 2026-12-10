// Baixos da conta e do restante da auditoria de 08/12/2026 (B35 em diante), um bloco por item. Telas reais com Supabase simulado.
// B31 fica em `open-with`, B32 em `account-delete-ui`, B33 em `auth-flows`, B34 em `saas-ui`, B37 em `flashcard-kinds`/`flashcard-sessions`,
// B40 em `battle-account` e B44 em `school-teachers`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const passed = [];

(async () => {
  // B35: alterar senha e editar perfil dizem que deu certo e a volta funciona também sem histórico (site aberto direto).
  {
    const routes = []; let canGoBack = false, updateUser = async () => ({ error: null }), profileUpdate = async () => ({ error: null });
    const form = props => h('Form', props, props.children);
    const loader = require('./community-test-loader.cjs')({
      react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
      'expo-router': { router: { back: () => routes.push('back'), replace: to => routes.push('replace:' + to), canGoBack: () => canGoBack } },
      '@/src/presentation/components/AuthForm': { AuthForm: form, AuthInput: props => h('Input', props), AuthError: props => h('Error', props), AuthButton: props => h('Button', props) },
      '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children },
      '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: 'u' }, profile: { display_name: 'Ana', username: 'ana_leitora' }, refreshProfile: async () => undefined }) },
      '@/src/data/remote/supabase': { requireSupabase: () => ({ auth: { updateUser: (...args) => updateUser(...args) },
        from: () => ({ update: () => ({ eq: () => ({ select: () => ({ single: () => profileUpdate() }) }) }) }) }) },
    });
    const render = async Screen => { let tree; await act(async () => { tree = create(h(Screen)); }); return tree; };
    const title = tree => tree.root.findByType('Form').props.title;
    const press = async (tree, label) => act(async () => tree.root.findAll(n => n.type === 'Button' && n.props.title === label)[0].props.onPress());
    const type = async (tree, label, value) => act(async () => tree.root.findAll(n => n.type === 'Input' && n.props.label === label)[0].props.onChangeText(value));

    const ChangePassword = loader('app/account/change-password.tsx').default;
    let tree = await render(ChangePassword);
    await type(tree, 'Nova senha', 'senha-ficticia-1'); await type(tree, 'Confirmar nova senha', 'senha-ficticia-1'); await press(tree, 'Salvar senha');
    assert.equal(title(tree), 'Senha alterada', 'confirma em vez de sair calado'); assert.deepEqual(routes, [], 'não sai sozinho');
    await press(tree, 'Voltar à conta'); assert.deepEqual(routes, ['replace:/account'], 'sem histórico, vai para a Conta');
    canGoBack = true; await act(async () => tree.unmount()); tree = await render(ChangePassword);
    updateUser = async () => { throw new TypeError('Failed to fetch'); };
    await type(tree, 'Nova senha', 'senha-ficticia-1'); await type(tree, 'Confirmar nova senha', 'senha-ficticia-1'); await press(tree, 'Salvar senha');
    assert.equal(title(tree), 'Alterar senha'); assert.match(tree.root.findByType('Error').props.message, /^Sem conexão/);
    assert.equal(tree.root.findAll(n => n.type === 'Button')[0].props.disabled, false, 'sem rede, o botão não fica preso em "Aguarde…"');
    await act(async () => tree.unmount());

    const EditProfile = loader('app/account/edit-profile.tsx').default; routes.length = 0;
    tree = await render(EditProfile); await press(tree, 'Salvar perfil');
    assert.equal(title(tree), 'Perfil salvo'); await press(tree, 'Voltar à conta'); assert.deepEqual(routes, ['back'], 'com histórico, volta');
    await act(async () => tree.unmount());
    profileUpdate = async () => ({ error: { code: '23505' } }); tree = await render(EditProfile); await press(tree, 'Salvar perfil');
    assert.equal(title(tree), 'Editar perfil'); assert.equal(tree.root.findByType('Error').props.message, 'Este nome de usuário já está em uso.');
    await act(async () => tree.unmount());
    assert.equal(read('src/presentation/services/leaveScreen.ts').includes('router.canGoBack()'), true);
    passed.push('B35 alterar senha e editar perfil confirmam e voltam também sem histórico');
  }
  // B36: "Conta indisponível": as ações são botões, e sair que falha é dito.
  {
    let signOut = async () => { throw new Error('Não foi possível sair. Tente novamente.'); }, refreshes = 0;
    const loader = require('./community-test-loader.cjs')({
      react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
      'expo-router': { Redirect: props => h('Redirect', props) }, 'react-native': { ActivityIndicator: 'Spinner', View: 'View', Pressable: 'Pressable', Text: 'Text' },
      '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ loading: false, session: { user: { id: 'u' } }, profile: null, error: null, refreshProfile: async () => { refreshes++; }, signOut: () => signOut() }) },
      '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { background: '#111', accent: '#e59a76', text: '#fff', secondaryText: '#aaa' } }) },
      '@/src/presentation/components/BlockedAccount': { BlockedAccount: () => h('Blocked') }, '@/src/presentation/services/afterLogin': { afterLoginRoute: () => null },
    });
    const { AccountEntry } = loader('src/presentation/components/AccountEntry.tsx');
    let tree; await act(async () => { tree = create(h(AccountEntry)); });
    const text = () => tree.root.findAllByType('Text').map(n => [n.props.children].flat().join('')).join('\n');
    const buttons = tree.root.findAll(n => n.type === 'Pressable');
    assert.deepEqual(buttons.map(n => n.props.accessibilityRole), ['button', 'button'], 'anunciados como botões');
    assert.ok(tree.root.findAll(n => n.type === 'Text' && n.props.accessibilityRole === 'header').length === 1);
    await act(async () => buttons[1].props.onPress()); assert.match(text(), /Não foi possível sair agora/, 'sair que falha é dito');
    assert.equal(tree.root.findAll(n => n.type === 'Text' && n.props.accessibilityRole === 'alert').length, 1);
    signOut = async () => undefined; await act(async () => tree.root.findAll(n => n.type === 'Pressable')[1].props.onPress()); assert.doesNotMatch(text(), /Não foi possível sair/);
    await act(async () => tree.root.findAll(n => n.type === 'Pressable')[0].props.onPress()); assert.equal(refreshes, 1);
    await act(async () => tree.unmount());
    passed.push('B36 "Conta indisponível" com botões anunciados e falha ao sair dita');
  }
  // B43: recusa do servidor das turmas não vira "não foi possível falar com o servidor"; só a falha de rede vira.
  {
    const { schoolFailure } = require('./community-test-loader.cjs')({ 'react-native': { Platform: { OS: 'android' } }, 'expo-file-system/legacy': {}, '@/src/data/remote/supabase': { supabase: null } })('src/data/schools/SchoolClassRepository.ts');
    assert.equal(schoolFailure('school: invite not found', 'P0001'), 'Nenhuma turma com esse código.');
    assert.equal(schoolFailure('school: not found', 'P0001'), 'Esta turma ou este item não existe mais. Atualize a tela.');
    assert.equal(schoolFailure('school: invalid answer', 'P0001'), 'Resposta inválida. Escolha uma das opções.');
    assert.equal(schoolFailure('school: something new', 'P0001'), 'O servidor recusou este pedido. Atualize a tela e tente de novo.');
    assert.equal(schoolFailure('permission denied for function x', '42501'), 'O servidor recusou este pedido. Atualize a tela e tente de novo.');
    assert.equal(schoolFailure('TypeError: Failed to fetch', ''), 'Não foi possível falar com o servidor. Tente de novo.', 'sem código: rede');
    assert.match(read('src/data/schools/SchoolClassRepository.ts'), /throw new Error\(schoolFailure\(error\.message, error\.code\)\)/);
    passed.push('B43 recusas das turmas ditas como recusas, não como falta de conexão');
  }
  // B45: texto sobre a cor de destaque usa `onAccent` do tema. Branco fixo sobre o destaque claro do modo escuro ficava ilegível.
  {
    const { appPalettes } = require('./community-test-loader.cjs')({})('src/theme/tokens.ts');
    const luminance = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const [name, modes] of Object.entries(appPalettes)) for (const [mode, palette] of Object.entries(modes)) {
      assert.ok(contrast(palette.accent, palette.onAccent) >= 4.5, `${name}/${mode}: onAccent legível sobre o destaque`);
    }
    assert.ok(Object.values(appPalettes).some(modes => contrast(modes.dark.accent, '#FFFFFF') < 4.5), 'o branco fixo era ilegível em algum destaque escuro');
    for (const file of ['app/support.tsx', 'src/presentation/components/SourceManagerModal.tsx']) {
      const source = read(file);
      assert.doesNotMatch(source, /color: *['"]#fff['"]/i, `${file}: sem branco fixo`); assert.match(source, /palette\.onAccent/);
    }
    passed.push('B45 texto sobre o destaque com a cor do tema, legível no modo escuro');
  }
  // B46: endereço que não existe mostra uma tela em português, com a volta ao início (não "Unmatched Route" do expo-router).
  {
    const routes = [];
    const loader = require('./community-test-loader.cjs')({
      react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
      'expo-router': { router: { replace: to => routes.push(to) }, Stack: { Screen: props => h('StackScreen', props) } },
      'react-native': { View: 'View', StyleSheet: { create: x => x } },
      '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { background: '#111' } }) },
      '@/src/ui': { EmptyState: props => h('Empty', props, props.children), Button: props => h('Button', props) },
    });
    const NotFound = loader('app/+not-found.tsx').default;
    let tree; await act(async () => { tree = create(h(NotFound)); });
    assert.equal(tree.root.findByType('Empty').props.title, 'Página não encontrada'); assert.equal(tree.root.findByType('StackScreen').props.options.title, 'Página não encontrada');
    await act(async () => tree.root.findByType('Button').props.onPress()); assert.deepEqual(routes, ['/']);
    await act(async () => tree.unmount());
    passed.push('B46 rota inexistente em português, com volta ao início');
  }
  // B47: no site, nada de modo anti-enjoo (precisa dos sensores do celular) nem da mensagem técnica "expo-sensors".
  {
    const control = os => require('./community-test-loader.cjs')({
      react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
      'react-native': { Platform: { OS: os }, Switch: 'Switch', Text: 'Text', View: 'View' },
      '../stores/motionCuesStore': { useMotionCuesStore: () => ({ enabled: false, hydrated: true, status: 'unavailable', message: '', setEnabled() {}, setStatus() {} }) },
      '../motion/sensor': { motionAvailable: async () => false, motionSensor: async () => ({ isAvailableAsync: async () => false }) },
    })('src/presentation/components/MotionCuesControl.tsx');
    const web = control('web'); assert.equal(web.MOTION_CUES_SUPPORTED, false);
    let tree; await act(async () => { tree = create(h(web.MotionCuesControl, { color: '#000' })); }); assert.equal(tree.toJSON(), null, 'site: sem a chave'); await act(async () => tree.unmount());
    const android = control('android'); assert.equal(android.MOTION_CUES_SUPPORTED, true);
    await act(async () => { tree = create(h(android.MotionCuesControl, { color: '#000' })); }); assert.equal(tree.root.findAllByType('Switch').length, 1, 'Android: a chave continua'); await act(async () => tree.unmount());
    assert.doesNotMatch(read('src/presentation/components/MotionCuesControl.tsx'), /expo-sensors\./);
    assert.match(read('src/presentation/screens/SettingsScreen.tsx'), /\{MOTION_CUES_SUPPORTED \? <SettingsLink title="Conforto durante a leitura"/);
    assert.match(read('app/preferences.tsx'), /MOTION_CUES_SUPPORTED \? <MotionCuesControl color=\{palette\.text\} \/>\s*: <Text/);
    passed.push('B47 o site não oferece o modo anti-enjoo nem mostra "expo-sensors"');
  }
  console.log(`PASS account low bugs: ${passed.join('; ')}.`);
})().catch(error => { console.error(error); process.exit(1); });
