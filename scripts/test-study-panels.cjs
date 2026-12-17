// Painel de marcações (auditoria 08/12/2026). Componentes reais (painel, aba de grifos e controles); repositórios, compartilhamento e tema
// controlados, como no Android. Cópia de segurança vai como arquivo (M16); texto digitado não some sem aviso (M15). Sem aparelho.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const palette = { text: '#222', secondaryText: '#555', separator: '#ddd', panel: '#fff', input: '#fff', overlay: '#0008', accent: '#854' };
const shared = [], highlights = [], bookmarks = [];
const deps = {
  highlightRepository: { listByBookId: async () => highlights.slice(), save: async item => { highlights.push(item); }, remove: async () => undefined, importPreservingExisting: async () => ({ imported: 0, skipped: 0 }) },
  bookmarkRepository: { listByBookId: async () => bookmarks.slice(), save: async item => { bookmarks.push(item); }, remove: async () => undefined, importPreservingExisting: async () => ({ imported: 0, skipped: 0 }) },
};
const load = require('./community-test-loader.cjs')({
  react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
  // O Share do React Native falha com textos grandes no Android ("Failed to open share dialog"): o painel não pode depender dele.
  'react-native': { Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', StyleSheet: { create: x => x }, Platform: { OS: 'android' },
    Share: { share: async () => { throw Error('Failed to open share dialog'); } } },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Icon' },
  '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette }) },
  '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: 'u' }, canUse: () => true }) },
  '@/src/presentation/services/dependencies': { appDependencies: deps },
  '@/src/presentation/services/exportFile': { shareTextFile: async (name, mimeType, text) => { shared.push({ name, mimeType, text }); } },
  '@/src/presentation/components/HighlightExportModal': { HighlightExportModal: 'HighlightExportModal' },
  '@/src/presentation/components/flashcards/PassageFlashcardComposer': { PassageFlashcardComposer: 'PassageFlashcardComposer' },
});
const { StudyBookmarksPanel } = load('src/presentation/components/StudyBookmarksPanel.tsx');
const book = { id: 'b', title: 'Dom Casmurro', author: 'Machado de Assis', fileName: 'dom.epub' };
const anchor = { version: 1, kind: 'epub-text', chapterId: 'c1', start: 0, end: 12, quote: 'Uma noite destas', prefix: '', suffix: '', path: [0] };
const location = JSON.stringify({ format: 'kindle-study-highlight', version: 1, anchor, chapterTitle: 'Capítulo I', note: 'n'.repeat(1500) });
for (let i = 0; i < 300; i++) highlights.push({ id: `h${i}`, bookId: 'b', chapterId: 'c1', startCfi: location, endCfi: location, highlightedText: 'Uma noite destas', colorLabel: 'yellow', createdAt: i });

(async () => {
  let tree, closed = 0, selected = 0;
  const props = extra => ({ book, capture: null, chapterTitle: 'Capítulo I', loading: false, feedback: null, onCapture: () => {}, onNavigate: () => {}, onClose: () => { closed++; },
    highlights: highlights.slice(), onHighlightsSaved: async () => {}, onSelectText: () => { selected++; }, ...extra });
  await act(async () => { tree = create(React.createElement(StudyBookmarksPanel, props())); });
  const pressable = label => tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityLabel === label)[0];
  // O toque não devolve a promessa da exportação: espera o que ele começou terminar.
  const press = async label => { const target = pressable(label); assert.ok(target, `botão ${label}`); await act(async () => { await target.props.onPress(); await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const text = () => tree.root.findAll(node => node.type === 'Text').map(node => [].concat(node.props.children).join('')).join('\n');

  // Cópia de segurança dos grifos no Android (M16): vai como arquivo, sem passar pelo limite do texto compartilhado; nada em inglês.
  await press('Cópia de segurança dos grifos'); await press('Cópia de segurança');
  assert.equal(shared.length, 1, 'compartilhada como arquivo'); assert.deepEqual([shared[0].name, shared[0].mimeType], ['grifos.json', 'application/json']);
  assert.ok(shared[0].text.length > 400_000 && JSON.parse(shared[0].text).highlights.length === 300, 'com todos os grifos');
  assert.ok(!/Failed to open share dialog/.test(text()), 'nenhum erro em inglês');
  // E a dos marcadores, nos três formatos.
  await press('Marcadores'); await press('Exportar e restaurar marcadores');
  for (const [label, name, mimeType] of [['Salvar como texto', 'marcadores.txt', 'text/plain'], ['Salvar como Markdown', 'marcadores.md', 'text/markdown'], ['Cópia de segurança', 'marcadores.json', 'application/json']]) {
    await press(label); assert.deepEqual([shared.at(-1).name, shared.at(-1).mimeType], [name, mimeType]);
  }
  assert.equal(shared.length, 4); assert.ok(!/Failed to open share dialog/.test(text()));
  await act(async () => tree.unmount());
  // Nota digitada e não salva (M15): fechar (X, "Voltar à leitura", voltar do Android), trocar de aba e "Selecionar outro trecho"
  // perguntam antes de descartar; "Continuar escrevendo" mantém o texto. Sem texto, nada é perguntado.
  const open = async extra => { closed = 0; selected = 0; await act(async () => { tree = create(React.createElement(StudyBookmarksPanel, props(extra))); }); };
  const input = label => tree.root.findAll(node => node.type === 'TextInput' && node.props.accessibilityLabel === label)[0];
  const asked = () => /Descartar o texto que você digitou\?/.test(text()), back = () => act(async () => tree.root.findByType('Modal').props.onRequestClose());
  await open({ capture: anchor, selectionCaptured: true }); await act(async () => input('Nota do grifo').props.onChangeText('Bentinho mente?'));
  for (const leave of [() => press('Fechar marcações'), () => press('Voltar à leitura'), back, () => press('Selecionar outro trecho'), () => press('Marcadores')]) {
    await leave(); assert.ok(asked(), 'pergunta antes de descartar'); assert.deepEqual([closed, selected], [0, 0], 'nada sai antes da resposta');
    await press('Continuar escrevendo'); assert.ok(!asked()); assert.equal(input('Nota do grifo').props.value, 'Bentinho mente?', 'o texto continua');
  }
  await press('Selecionar outro trecho'); await press('Descartar'); assert.equal(selected, 1, 'descartar segue para a seleção'); await act(async () => tree.unmount());
  await open({ capture: anchor, selectionCaptured: true }); await act(async () => input('Nota do grifo').props.onChangeText('Capitu'));
  await press('Fechar marcações'); await press('Descartar'); assert.equal(closed, 1, 'descartar fecha'); await act(async () => tree.unmount());
  // Sem texto, fecha na hora. O rascunho do marcador também pergunta ao fechar, e trocar para Grifos não o perde.
  await open({}); await press('Fechar marcações'); assert.equal(closed, 1); assert.ok(!asked());
  await press('Marcadores'); await act(async () => input('Nota do marcador').props.onChangeText('Página do enterro'));
  await press('Grifos'); assert.ok(!asked(), 'o rascunho do marcador fica no painel'); await press('Marcadores'); assert.equal(input('Nota do marcador').props.value, 'Página do enterro');
  await press('Voltar à leitura'); assert.ok(asked()); assert.equal(closed, 1); await press('Descartar'); assert.equal(closed, 2);
  await act(async () => tree.unmount());
  // Cartão de figura (15/12/2026): só quando o leitor oferece (PDF Original). Com marcador digitado, pergunta antes de sair.
  let figures = 0; const figure = { onFigureCard: () => { figures++; } };
  await open({}); await press('Marcadores'); assert.ok(!pressable('Criar com esta página'), 'fora do PDF Original, não aparece'); await act(async () => tree.unmount());
  await open(figure); await press('Marcadores'); assert.match(text(), /Um cartão que esconde partes de uma figura do PDF, como um diagrama ou um mapa/);
  await act(async () => input('Nota do marcador').props.onChangeText('Mapa do Brasil'));
  await press('Criar com esta página'); assert.ok(asked(), 'pergunta antes de perder o marcador'); assert.equal(figures, 0);
  await press('Continuar escrevendo'); assert.equal(input('Nota do marcador').props.value, 'Mapa do Brasil');
  await press('Criar com esta página'); await press('Descartar'); assert.equal(figures, 1); await act(async () => tree.unmount());
  await open(figure); await press('Marcadores'); await press('Criar com esta página'); assert.equal(figures, 2, 'sem texto, abre na hora'); assert.ok(!asked()); await act(async () => tree.unmount());
  console.log('PASS study panels: cópia de segurança de grifos e marcadores no Android vai como arquivo, com 300 grifos (M16); nota e marcador digitados perguntam antes de descartar ao fechar, trocar de aba ou selecionar outro trecho (M15); o cartão de figura só aparece no PDF Original e também pergunta antes de descartar.');
})().catch(error => { console.error(error); process.exitCode = 1; });
