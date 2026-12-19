// Tela de senha do PDF no tema do app (18/12/2026): com o tema escuro, a tela e o cartão usam as cores da paleta real do app (nada do
// creme e branco fixos, que abriam um clarão por cima do livro); a senha recusada usa a cor de perigo do tema; fora do provedor de tema
// (testes e telas soltas), ficam as cores claras próprias. Os avisos de erro dos visualizadores de PDF (site e Android) usam o mesmo tema.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
let palette = null;
const flat = style => [style].flat(Infinity).filter(Boolean).reduce((all, part) => ({ ...all, ...part }), {});
const overrides = {
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  'react-native': { View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', StyleSheet: { create: x => x, absoluteFill: {} } },
  '@/src/presentation/contexts/AppThemeContext': { useOptionalAppPalette: () => palette },
};
const load = require('./community-test-loader.cjs')(overrides);
const { PdfPasswordPrompt } = load('src/presentation/components/PdfPasswordPrompt.tsx');
const { appPalettes, DEFAULT_APP_PALETTE } = load('src/theme/tokens.ts');
const FIXED = ['#F4F1EA', '#FFFFFF', '#D8D2C4', '#2B2B2B', '#4A4A4A'];

(async () => {
  const render = async request => { let tree; await act(async () => { tree = create(h(PdfPasswordPrompt, { request, onCancel: () => undefined })); }); return tree; };
  const colorsOf = tree => tree.root.findAll(node => typeof node.type === 'string').flatMap(node => {
    const s = flat(node.props.style); return [s.backgroundColor, s.color, s.borderColor].filter(Boolean);
  });
  const cover = tree => flat(tree.root.findAll(node => node.type === 'View')[0].props.style);
  const field = tree => flat(tree.root.findByType('TextInput').parent.props.style);

  for (const name of Object.keys(appPalettes)) {
    palette = appPalettes[name].dark;
    const tree = await render({ incorrect: false, answer: () => undefined });
    assert.equal(cover(tree).backgroundColor, palette.background, `${name}: fundo da tela no tema escuro`);
    const used = colorsOf(tree);
    for (const fixed of FIXED) assert.ok(!used.includes(fixed), `${name}: nenhuma cor clara fixa no escuro (${fixed})`);
    assert.equal(flat(tree.root.findByType('TextInput').props.style).color, palette.text, `${name}: a senha digitada aparece na cor do texto`);
    const refused = await render({ incorrect: true, answer: () => undefined });
    assert.equal(field(refused).borderColor, palette.danger, `${name}: senha recusada na cor de perigo do tema`);
    assert.equal(refused.root.findAll(node => node.props.accessibilityRole === 'alert').length > 0, true);
  }

  palette = null;
  const plain = await render({ incorrect: true, answer: () => undefined });
  assert.equal(cover(plain).backgroundColor, '#F4F1EA', 'fora do provedor: as cores claras próprias');
  assert.equal(field(plain).borderColor, '#B42318');

  // A senha digitada ainda abre o arquivo, com qualquer tema.
  palette = appPalettes[DEFAULT_APP_PALETTE].dark; const answers = [];
  const typed = await render({ incorrect: false, answer: value => answers.push(value) });
  await act(async () => typed.root.findByType('TextInput').props.onChangeText('segredo'));
  await act(async () => typed.root.findAll(node => node.type === 'Pressable').find(node => node.props.onPress && !node.props.accessibilityLabel && node.props.accessibilityState).props.onPress());
  assert.deepEqual(answers, ['segredo']);

  // Os avisos de erro e o carregamento dos dois visualizadores usam o mesmo tema.
  for (const file of ['src/presentation/components/PdfPageViewer.web.tsx', 'src/presentation/components/PdfPageViewer.native.tsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /const notice = useOptionalAppPalette\(\);/, file);
    assert.match(source, /styles\.failure, notice && \{ backgroundColor: notice\.background \}/, file);
    assert.match(source, /color=\{notice\?\.accent \?\? "#315D56"\}/, file);
  }
  console.log(`PASS pdf notice theme: a tela de senha do PDF usa as ${Object.keys(appPalettes).length} paletas reais do app no escuro (fundo, cartão, texto, campo; senha recusada na cor de perigo), sem as cores claras fixas; sem tema, as cores claras próprias; a senha ainda abre o arquivo; avisos de erro do site e do Android no tema.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
