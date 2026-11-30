// "Definir" and "Traduzir" (30/11/2026): how the action is built (clean text, limits, addresses with only the selected text), the local
// language guess, the PDF word finder on controlled pdf.js text, and the real LookupActions component with controlled browser, network
// and on-device translator. No real site, ML Kit, WebView or phone. The browser flow is in test:reader:lookup:web.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const makeLoader = require('./community-test-loader.cjs');
const L = makeLoader()('src/domain/reader/textLookup.ts');
const { PDF_WORD_SOURCE, pdfWordMessage } = makeLoader()('src/domain/reader/pdfWord.ts');

function rules() {
  assert.deepEqual(L.LOOKUP_LANGUAGES.map(x => x.value), ['pt', 'en', 'es']); assert.equal(L.DEFAULT_TRANSLATE_TO, 'pt');
  assert.ok(L.isLookupLanguage('es') && !L.isLookupLanguage('fr') && !L.isLookupLanguage(undefined));
  assert.deepEqual(L.definitionText(' “sau­dade”, '), { ok: true, text: 'saudade' }, 'punctuation and soft hyphen removed');
  assert.deepEqual(L.definitionText('guarda-chuva'), { ok: true, text: 'guarda-chuva' });
  assert.deepEqual(L.definitionText('pé de\nmoleque'), { ok: true, text: 'pé de moleque' });
  for (const bad of ['', '…!', 'uma frase com mais palavras', 'x'.repeat(81)]) assert.equal(L.definitionText(bad).ok, false, bad);
  assert.deepEqual(L.translationText('  Where are\n you? '), { ok: true, text: 'Where are you?' }, 'punctuation kept');
  assert.equal(L.translationText('a'.repeat(300)).ok, true); assert.equal(L.translationText('a'.repeat(301)).ok, false); assert.equal(L.translationText('—').ok, false);
  // Special characters cannot add parameters or leave the host.
  const tricky = 'a&tl=xx#?/ é';
  const define = new URL(L.definitionUrl(tricky)), translate = new URL(L.translationUrl(tricky, 'es'));
  assert.equal(define.origin, 'https://pt.wiktionary.org'); assert.equal(define.searchParams.get('search'), tricky); assert.equal(define.searchParams.get('go'), 'Ir');
  assert.equal(translate.origin, 'https://translate.google.com'); assert.equal(translate.searchParams.get('text'), tricky);
  assert.deepEqual([translate.searchParams.get('sl'), translate.searchParams.getAll('tl')], ['auto', ['es']]); assert.equal(translate.hash, '');
  assert.equal(L.guessLanguage('Ao verme que primeiro roeu as frias carnes do meu cadáver dedico com saudosa lembrança'), 'pt');
  assert.equal(L.guessLanguage('It was the best of times, it was the worst of times'), 'en');
  assert.equal(L.guessLanguage('En un lugar de la Mancha, de cuyo nombre no quiero acordarme, vivía el hidalgo'), 'es');
  for (const unsure of ['', 'casa', 'Aldus 1501', 'the']) assert.equal(L.guessLanguage(unsure), null, unsure);
  assert.equal(L.sourceLanguage('casa', 'pt'), 'en'); assert.equal(L.sourceLanguage('casa', 'es'), 'pt'); assert.equal(L.sourceLanguage('It was the best of times', 'es'), 'en');
}

async function pdfWord() {
  assert.ok(!/`/.test(PDF_WORD_SOURCE), 'embeds in the Android viewer template');
  // Every character is 10 wide: the ratio maps straight to an index.
  global.document = { createElement: () => ({ getContext: () => ({ font: '', measureText: s => ({ width: s.length * 10 }) }) }) };
  const find = new Function(`${PDF_WORD_SOURCE}; return pdfWordAt;`)();
  const item = (str, x, y, extra = {}) => ({ str, transform: [12, 0, 0, 12, x, y], width: str.length * 10, height: 12, fontName: 'f', hasEOL: false, ...extra });
  const page = (items, rotate = 0) => ({ rotate, getViewport: ({ rotation }) => { page.rotation = rotation; return { width: 400, height: 600, convertToPdfPoint: (x, y) => [x, 600 - y] }; },
    getTextContent: async () => ({ items, styles: { f: { fontFamily: 'serif' } } }) });
  const at = (p, x, y, rotation = 0) => find(p, rotation, x / 400, (600 - y) / 600);
  const text = page([{ type: 'beginMarkedContent' }, item('Ao verme que', 20, 500, { hasEOL: true }), item('primeiro ro-', 20, 480, { hasEOL: true }), item('eu as carnes.', 20, 460)]);
  assert.deepEqual(await at(text, 65, 504), { word: 'verme', context: 'Ao verme que\nprimeiro ro-\neu as carnes.', empty: false });
  assert.equal((await at(text, 25, 484)).word, 'primeiro', 'the line under the finger, not its neighbour');
  assert.equal((await at(text, 115, 484)).word, 'roeu', 'hyphenated word from its first half'); assert.equal((await at(text, 25, 464)).word, 'roeu', 'and from its second half');
  assert.equal((await at(text, 148, 464)).word, 'carnes', 'final period falls on the word');
  assert.deepEqual(await at(text, 300, 300), { word: null, context: '', empty: false }, 'blank area');
  assert.deepEqual(await at(page([]), 100, 100), { word: null, context: '', empty: true }, 'scanned page');
  const vertical = page([{ ...item('lado', 100, 100), transform: [0, 12, -12, 0, 100, 100] }]);
  assert.equal((await at(vertical, 96, 115)).word, 'lado', 'rotated text');
  await at(page([], 90), 1, 1, 270); assert.equal(page.rotation, 0, 'page rotation and reader rotation add up');
  const long = page([item('palavra '.repeat(40), 0, 500)]);
  assert.ok((await at(long, 200, 504)).context.length <= 140, 'only the neighbourhood, never the page');
  assert.match(pdfWordMessage({ word: null, context: '', empty: true }), /Leitura Livre/); assert.match(pdfWordMessage({ word: null, context: '', empty: false }), /Pressione/); assert.match(pdfWordMessage(null), /Tente de novo/);
  delete global.document;
}

const palette = { background: '#fff', text: '#222', secondaryText: '#555', separator: '#ddd', accent: '#854', onAccent: '#fff', panel: '#eee' };
async function component(translator) {
  const state = { online: true, opened: [], open: null };
  const load = makeLoader({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', StyleSheet: { create: x => x } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/services/textLookup': { deviceTranslator: translator, isOnline: async () => state.online,
      openLookupPage: async url => { if (state.open) return state.open(); if (!state.online) return 'offline'; state.opened.push(url); return 'opened'; } },
  });
  const { LookupActions } = load('src/presentation/components/reader/LookupActions.tsx');
  let tree; const render = async extra => { const el = React.createElement(LookupActions, { text: 'house', context: 'It was the house of the king', target: 'pt', busy: false, palette, ...extra });
    await act(async () => { if (tree) tree.update(el); else tree = create(el); }); };
  await render();
  const buttons = () => tree.root.findAllByType('Pressable');
  const button = part => buttons().find(b => b.props.accessibilityLabel.startsWith(part));
  return { state, render, buttons, button, press: async part => { const b = button(part); assert.ok(b, `button ${part}`); await act(async () => { b.props.onPress(); }); },
    text: () => tree.root.findAllByType('Text').map(t => [].concat(t.props.children).join('')).join('\n'), close: () => act(async () => tree.unmount()) };
}

async function web() {
  const ui = await component(null);
  assert.deepEqual(ui.buttons().map(b => b.props.accessibilityLabel), ['Definir no Wikcionário (abre o navegador)', 'Traduzir no Google Tradutor (abre outra aba)']);
  assert.match(ui.text(), /envia só este texto/);
  for (const b of ui.buttons()) assert.ok(Object.assign({}, ...[b.props.style].flat()).minHeight >= 44);
  await ui.press('Definir'); await ui.press('Traduzir');
  assert.deepEqual(ui.state.opened, [L.definitionUrl('house'), L.translationUrl('house', 'pt')]);
  assert.ok(ui.state.opened.every(url => !decodeURIComponent(url).includes('king')), 'the surrounding text never leaves');
  await ui.render({ text: 'casa', context: 'Não havia uma casa na rua', target: 'pt' });
  await ui.press('Traduzir'); assert.equal(ui.state.opened.length, 2); assert.match(ui.text(), /parece estar em português/);
  assert.equal(ui.button('De '), undefined); await ui.press('Para Espanhol'); assert.equal(ui.state.opened.at(-1), L.translationUrl('casa', 'es'));
  await ui.press('Traduzir'); await ui.press('Para Português'); assert.equal(ui.state.opened.at(-1), L.translationUrl('casa', 'pt'), 'a wrong guess does not block');
  const before = ui.state.opened.length;
  await ui.render({ text: 'uma frase com mais palavras' }); await ui.press('Definir'); assert.match(ui.text(), /até 4 palavras/);
  await ui.render({ text: 'x'.repeat(301) }); assert.doesNotMatch(ui.text(), /até 4 palavras/, 'new text clears the message'); await ui.press('Traduzir'); assert.match(ui.text(), /até 300 caracteres/);
  ui.state.online = false; await ui.render({ text: 'house' });
  for (const name of ['Definir', 'Traduzir']) { await ui.press(name); assert.match(ui.text(), /Sem internet/); }
  ui.state.open = () => Promise.reject(Error('no browser')); await ui.press('Definir'); assert.match(ui.text(), /Não foi possível abrir o navegador/);
  assert.equal(ui.state.opened.length, before);
  await ui.render({ busy: true }); assert.ok(ui.buttons().every(b => b.props.disabled)); await ui.close();
}

async function android() {
  const calls = [], ready = new Set(); let pending = null, fail = null;
  const ui = await component({
    isReady: async (s, t) => ready.has(s + t), download: async (s, t) => { calls.push(['download', s, t]); if (fail) throw fail; ready.add(s + t); return true; },
    translate: (text, s, t) => { calls.push(['translate', text, s, t]); return pending ?? Promise.resolve(`${text}:${s}>${t}`); } });
  assert.match(ui.text(), /A tradução é feita no aparelho/);
  await ui.press('Traduzir'); assert.deepEqual(calls, [], 'nothing is downloaded before the reader agrees'); assert.match(ui.text(), /30 MB/);
  ui.state.online = false; await ui.press('Baixar idioma'); assert.match(ui.text(), /ainda não foi baixado/); assert.deepEqual(calls, []);
  ui.state.online = true; await ui.press('Traduzir'); fail = Error('disk'); await ui.press('Baixar idioma'); assert.match(ui.text(), /espaço livre/);
  fail = null; calls.length = 0; await ui.press('Traduzir'); await ui.press('Baixar idioma');
  assert.deepEqual(calls, [['download', 'en', 'pt'], ['translate', 'house', 'en', 'pt']]); assert.match(ui.text(), /house:en>pt/);
  ui.state.online = false; await ui.press('Traduzir'); assert.match(ui.text(), /house:en>pt/, 'works offline once downloaded');
  ready.add('espt'); await ui.press('De Espanhol'); assert.match(ui.text(), /house:es>pt/); assert.equal(ui.button('De Espanhol').props.accessibilityState.selected, true);
  ready.add('eses'); await ui.press('Para Espanhol'); assert.match(ui.text(), /parece estar em espanhol/);
  assert.deepEqual(ui.state.opened, [], 'translation never opens a page'); await ui.render({ text: 'casa' }); assert.doesNotMatch(ui.text(), /espanhol/);
  // A late answer for the previous text is ignored.
  let finish; pending = new Promise(resolve => { finish = resolve; }); ready.add('enpt');
  await ui.press('Traduzir'); assert.match(ui.text(), /Traduzindo/); await ui.render({ text: 'door' }); await act(async () => finish('RESPOSTA ANTIGA')); assert.doesNotMatch(ui.text(), /RESPOSTA ANTIGA/);
  pending = Promise.reject(Error('ml')); await ui.press('Traduzir'); assert.match(ui.text(), /Não foi possível traduzir agora/);
  await ui.close();
}

async function popup() {
  const load = makeLoader({ react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: x => x, hairlineWidth: 1 } }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/components/StudyPanelControls': { studyColorNames: { yellow: 'Amarelo' }, studyColorSwatches: { yellow: '#ff0' } } });
  const { HighlightSelectionPopup } = load('src/presentation/components/reader/HighlightSelectionPopup.tsx');
  const noop = () => {}; let tree;
  const render = async extra => { const el = React.createElement(HighlightSelectionPopup, { quote: 'casa', error: null, busy: false, palette, bottom: 0, onColor: noop, onAdjust: noop, onNote: noop, onShare: noop, onCancel: noop, lookup: React.createElement('Lookup'), ...extra });
    await act(async () => { if (tree) tree.update(el); else tree = create(el); }); return tree.root.findAllByType('Pressable').map(b => b.props.accessibilityLabel); };
  assert.deepEqual(await render(), ['Cancelar', 'Grifar em amarelo', 'Adicionar nota', 'Compartilhar', 'Ajustar trecho']); assert.equal(tree.root.findAllByType('Lookup').length, 1, 'next to highlight, note and card');
  assert.deepEqual(await render({ markable: false }), ['Cancelar'], 'PDF Original: no highlight, note or card'); assert.equal(tree.root.findAllByType('Lookup').length, 1);
  await render({ quote: null, error: 'x' }); assert.equal(tree.root.findAllByType('Lookup').length, 0, 'nothing to look up without text');
  await act(async () => tree.unmount());
}

(async () => {
  rules(); await pdfWord(); await web(); await android(); await popup();
  console.log('PASS text lookup: clean text and limits, safe addresses with only the selected text, local language guess, PDF word finder (lines, hyphen, rotation, scanned page), web links, on-device translation with consent before download, offline and failure messages, late answers ignored, popup entry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
