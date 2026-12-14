// Escolas, telas das turmas (03/12/2026): entrar com código, idade e consentimento; criar turma; livros (baixar e ligar); painel do professor
// só com números; estudo do deck; campeonato por período e ao vivo (consulta a cada 2 s, controle do professor). Repositório simulado.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

(async () => {
  const plain = require('./community-test-loader.cjs')({});
  const domain = plain('src/domain/schools/classes.ts');
  // Regras do domínio.
  assert.equal(domain.joinProblem('ABCD2345', '13-17', true, true), null);
  assert.match(domain.joinProblem('ABC', '18+', false, true), /8 letras/); assert.match(domain.joinProblem('ABCD2345', null, false, true), /idade/);
  assert.match(domain.joinProblem('ABCD2345', '13-17', false, true), /responsável/); assert.match(domain.joinProblem('ABCD2345', '18+', false, false), /aceite/);
  assert.match(domain.joinProblem('ABCD234O', '18+', false, true), /8 letras/, 'sem O e I (confundem com 0 e 1)');
  const fmt = s => `${Math.round(s / 60)} min`;
  assert.equal(domain.bookReportText({ linked: false, progress: null, seconds: null, highlights: null }, fmt), 'ainda não pôs o livro na biblioteca');
  assert.equal(domain.bookReportText({ linked: true, progress: 0.42, seconds: 900, highlights: 2 }, fmt), '42% · 15 min · 2 grifos');
  assert.equal(domain.bookReportText({ linked: true, progress: null, seconds: null, highlights: 0 }, fmt), 'posição sem medida · sem leitura medida · nenhum grifo', 'nada estimado');
  assert.match(domain.deckProblem('Dom', []), /1 a 100/); assert.match(domain.deckProblem('D', [{ statement: 'abc', isTrue: true, explanation: '' }]), /título/);
  assert.equal(domain.parseClassReport([{ userId: 'u', name: 'Ana', joinedAt: 'x', books: [{ classBookId: 'b', linked: true, progress: 1.5, seconds: 1, highlights: 0 }], decks: [], championships: [] }]), null, 'progresso acima de 100% é recusado');
  assert.equal(domain.parseChampionshipState({ id: 'c', mode: 'period', status: 'open', deckTitle: 'D', total: 2, role: 'student', mine: {}, questions: [1] }), null);

  // Telas com o repositório simulado.
  const calls = []; let classes = [], detail = null, report = [], championship = null, teacherStatus = 'approved';
  const repo = { schoolClasses: {
    mine: async () => classes, create: async name => { calls.push(['create', name]); return { id: 'c1', inviteCode: 'ABCD2345' }; },
    join: async (code, age, guardian) => { calls.push(['join', code, age, guardian]); return 'c1'; },
    detail: async () => detail, report: async () => report,
    linkBook: async (book, lib) => { calls.push(['link', book, lib]); }, removeMember: async (c, u) => { calls.push(['removeMember', u]); },
    remove: async c => { calls.push(['remove', c]); }, leave: async c => { calls.push(['leave', c]); },
    reportBook: async (...args) => { calls.push(['reportBook', ...args]); if (reportFails) throw new Error('Sem conexão.'); },
    removeBook: async (book, path) => { calls.push(['removeBook', book, path]); }, removeDeck: async deck => { calls.push(['removeDeck', deck]); },
    submitResult: async (deck, correct, total) => { calls.push(['result', deck, correct, total]); },
    addDeck: async (c, title, cards) => { calls.push(['deck', title, cards]); return 'd2'; },
    addBook: async (c, input) => { calls.push(['addBook', c, input]); return 'b2'; },
    championship: async () => { calls.push(['state']); return championship; },
    answer: async (id, index, value) => { calls.push(['answer', index, value]); return { correct: value === true, explanation: 'Capítulo XXXII.' }; },
    liveControl: async (id, action) => { calls.push(['control', action]); },
  } };
  const routes = []; let reportFails = false, params = {}, picked = { canceled: true };
  const load = (enabled = true, fileReports = false) => require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput' },
    'expo-router': { router: { push: r => routes.push(r), replace: r => routes.push(r) }, useLocalSearchParams: () => params },
    'expo-document-picker': { getDocumentAsync: async () => picked },
    '@/src/presentation/components/AuthGuard': { AuthGuard: ({ children }) => children },
    '@/src/presentation/components/SettingsLayout': { SettingsLayout: ({ title, children }) => React.createElement('View', null, React.createElement('Text', null, title), children) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: { text: '#111', secondaryText: '#555', border: '#ccc', surface: '#fff', accent: '#a00', accentSoft: '#fee', onAccent: '#fff', danger: '#b00' } }) },
    '@/src/data/schools/SchoolClassRepository': repo,
    '@/src/data/schools/SchoolTeacherRepository': { schoolTeachers: { mine: async () => ({ status: teacherStatus }) } },
    '@/src/presentation/services/dependencies': { appDependencies: { bookRepository: { listActive: async () => [{ id: 'lib-1', title: 'Dom Casmurro (meu)', isDeleted: false }] } } },
    '@/src/presentation/services/classBookImport': { importClassBook: async (path, title) => { calls.push(['import', path, title]); return { id: 'lib-new' }; } },
    '@/src/presentation/services/bookDisplay': { readableBookTitle: b => b.title },
    '@/src/domain/schools/schoolsFeature': { SCHOOL_CLASSES_ENABLED: enabled, SCHOOLS_ENABLED: true, SCHOOL_FILE_REPORTS_ENABLED: fileReports },
  });
  let tree; const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const render = async element => { if (tree) await act(async () => tree.unmount()); await act(async () => { tree = create(element); }); await flush(); };
  const text = () => tree.root.findAll(n => n.type === 'Text').map(n => [n.props.children].flat().join('')).join('\n');
  const by = label => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.type === 'string')[0];
  const press = async label => { const node = by(label); assert.ok(node, 'sem ' + label); await act(async () => { await node.props.onPress(); }); await flush(); };

  // Chave desligada: nada é pedido ao servidor.
  await render(React.createElement(load(false)('app/schools/index.tsx').default)); assert.match(text(), /estão chegando/); assert.equal(calls.length, 0);

  // Entrar numa turma: o botão só libera com código, idade, responsável (se menor) e consentimento.
  const Classes = load()('app/schools/index.tsx').ClassesScreen;
  await render(React.createElement(Classes)); assert.match(text(), /Criar turma/, 'professor aprovado cria');
  await act(async () => by('Código da turma').props.onChangeText('abcd-2345'));
  assert.equal(by('Código da turma').props.value, 'ABCD2345');
  await press('De 13 a 17 anos'); assert.equal(by('Entrar na turma').props.accessibilityState.disabled, true);
  await press('Meu responsável sabe que estou entrando nesta turma.'); assert.equal(by('Entrar na turma').props.accessibilityState.disabled, true, 'falta o consentimento');
  assert.match(text(), /nunca o trecho nem as notas/);
  await press('Entendi e aceito.'); await press('Entrar na turma');
  assert.deepEqual(calls.at(-1), ['join', 'ABCD2345', '13-17', true]); assert.equal(routes.at(-1), '/schools/class/c1');
  teacherStatus = 'pending'; await render(React.createElement(Classes)); assert.ok(!/Criar turma/.test(text()), 'sem aprovação, sem criar');

  // Turma do professor: painel só com números.
  const ClassScreen = load()('app/schools/class/[id].tsx').ClassScreen;
  const cards = [{ statement: 'Capitu tem olhos de ressaca.', isTrue: true, explanation: 'Capítulo XXXII.' }, { statement: 'Bentinho vira padre.', isTrue: false, explanation: '' }];
  detail = { id: 'c1', name: '8º ano A', role: 'teacher', teacher: 'Prof.', inviteCode: 'ABCD2345', books: [{ id: 'b1', title: 'Dom Casmurro', author: 'Machado', source: 'acervo', filePath: null, linkedBookId: null },
      { id: 'b3', title: 'Caderno de leitura', author: '', source: 'upload', filePath: 'c1/caderno.pdf', linkedBookId: null }],
    decks: [{ id: 'd1', title: 'Dom Casmurro', size: 2, cards }], championships: [{ id: 'ch1', deckId: 'd1', mode: 'live', status: 'open', endsAt: null }] };
  report = [{ userId: 'u1', name: 'Ana', joinedAt: 'x', books: [{ classBookId: 'b1', linked: true, progress: 0.42, seconds: 900, highlights: 2 }], decks: [{ deckId: 'd1', best: 2, total: 2, attempts: 1 }], championships: [{ championshipId: 'ch1', correct: 1, answered: 2 }] }];
  await render(React.createElement(ClassScreen, { id: 'c1' }));
  assert.match(text(), /Código para os alunos entrarem: ABCD2345/); assert.match(text(), /Dom Casmurro: 42% · 15 min · 2 grifos/); assert.match(text(), /melhor 2 de 2 \(1 vez\)/);
  assert.match(text(), /Campeonato: 1 de 2 certas/); assert.match(text(), /Nunca o trecho grifado nem as notas/);
  // Apagar pede confirmação (auditoria 08/12, G5): o primeiro toque só mostra o aviso do que sai; "Cancelar" não apaga nada.
  const erased = () => calls.filter(c => ['remove', 'leave', 'removeBook', 'removeDeck', 'removeMember'].includes(c[0]));
  await press('Tirar Ana da turma'); assert.equal(erased().length, 0, 'o primeiro toque não apaga');
  assert.match(text(), /Os resultados, as respostas e o acompanhamento de leitura de Ana nesta turma são apagados/);
  await press('Cancelar'); assert.equal(erased().length, 0, 'cancelar não apaga'); assert.ok(!by('Sim, tirar Ana da turma'), 'cancelar fecha o aviso');
  await press('Tirar Ana da turma'); await press('Sim, tirar Ana da turma'); assert.deepEqual(calls.at(-1), ['removeMember', 'u1']);
  // Arquivo do professor no Android (auditoria 08/12, G4): vai o endereço do arquivo no aparelho, sem montar Blob.
  picked = { canceled: false, assets: [{ name: 'Apostila.pdf', uri: 'file:///data/cache/Apostila.pdf' }] };
  await press('Enviar arquivo (EPUB ou PDF, opcional)'); picked = { canceled: true };
  await act(async () => by('Título do livro').props.onChangeText('Apostila'));
  await press('Tenho o direito de distribuir este arquivo para a turma (por exemplo, é de domínio público, é meu ou tenho licença).'); await press('Adicionar livro');
  assert.deepEqual(calls.at(-1), ['addBook', 'c1', { title: 'Apostila', author: '', file: { uri: 'file:///data/cache/Apostila.pdf', body: null, extension: 'pdf' }, declaredRights: true }]);
  // Deck novo: afirmação + verdadeira/falsa.
  await act(async () => by('Título do deck').props.onChangeText('Quincas Borba')); await act(async () => by('Afirmação').props.onChangeText('Rubião herda a fortuna.'));
  await press('Verdadeira'); await press('Pôr a afirmação no deck'); await press('Criar deck');
  assert.deepEqual(calls.at(-1), ['deck', 'Quincas Borba', [{ statement: 'Rubião herda a fortuna.', isTrue: true, explanation: '' }]]);
  // Livro, deck e turma: cada um só sai depois do "Sim", com o aviso do que vai junto.
  await press('Tirar Dom Casmurro da turma'); assert.equal(erased().length, 1, 'o primeiro toque não tira o livro');
  assert.match(text(), /Quem já tem o livro na biblioteca continua com ele/); assert.ok(!/O arquivo enviado é apagado/.test(text()), 'livro do acervo não tem arquivo');
  await press('Sim, tirar Dom Casmurro da turma'); assert.deepEqual(calls.at(-1), ['removeBook', 'b1', null]);
  await press('Tirar Caderno de leitura da turma'); assert.match(text(), /O arquivo enviado é apagado/); assert.equal(erased().length, 2);
  await press('Sim, tirar Caderno de leitura da turma'); assert.deepEqual(calls.at(-1), ['removeBook', 'b3', 'c1/caderno.pdf'], 'o arquivo também sai');
  await press('Excluir o deck Dom Casmurro'); assert.equal(erased().length, 3, 'o primeiro toque não exclui o deck');
  assert.match(text(), /resultados dos alunos e os campeonatos com este deck/); await press('Sim, excluir o deck Dom Casmurro'); assert.deepEqual(calls.at(-1), ['removeDeck', 'd1']);
  await press('Excluir a turma'); assert.equal(erased().length, 4, 'o primeiro toque não exclui a turma'); assert.match(text(), /Excluir a turma para todos\?.*Não dá para desfazer/);
  await press('Cancelar'); assert.equal(erased().length, 4); assert.ok(!routes.includes('/schools'), 'cancelar fica na turma');
  await press('Excluir a turma'); await press('Sim, excluir a turma'); assert.deepEqual(calls.at(-1), ['remove', 'c1']); assert.equal(routes.at(-1), '/schools');

  // Turma do aluno: ligar um livro da biblioteca; estudar o deck; deck travado durante campeonato.
  detail = { ...detail, role: 'student', inviteCode: null, books: [{ id: 'b1', title: 'Dom Casmurro', author: 'Machado', source: 'upload', filePath: 'c1/x.pdf', linkedBookId: null }] };
  await render(React.createElement(ClassScreen, { id: 'c1' }));
  assert.ok(!/Alunos \(/.test(text()), 'aluno não vê o painel'); assert.ok(!/Código para os alunos/.test(text()));
  await press('Baixar Dom Casmurro para a biblioteca'); assert.deepEqual(calls.slice(-2), [['import', 'c1/x.pdf', 'Dom Casmurro'], ['link', 'b1', 'lib-new']]);
  await press('Escolher na biblioteca para Dom Casmurro'); await press('Dom Casmurro (meu)'); assert.deepEqual(calls.at(-1), ['link', 'b1', 'lib-1']);
  await press('Estudar Dom Casmurro'); await press('Verdadeira'); assert.match(text(), /Certo!/); assert.match(text(), /Capítulo XXXII/);
  await press('Próxima'); await press('Verdadeira'); assert.match(text(), /a afirmação é falsa/); await press('Terminar');
  assert.deepEqual(calls.find(c => c[0] === 'result'), ['result', 'd1', 1, 2]);
  // Trocar de deck no meio do estudo recomeça a contagem (auditoria 08/12, M32): o resultado do outro deck não leva os acertos do primeiro.
  detail = { ...detail, decks: [{ id: 'd1', title: 'Dom Casmurro', size: 2, cards }, { id: 'd3', title: 'Quincas Borba', size: 1, cards: [{ statement: 'Rubião herda a fortuna.', isTrue: true, explanation: '' }] }] };
  await render(React.createElement(ClassScreen, { id: 'c1' }));
  await press('Estudar Dom Casmurro'); await press('Verdadeira'); await press('Próxima');
  await press('Estudar Quincas Borba'); assert.match(text(), /Quincas Borba · 1 de 1/, 'o outro deck começa do início');
  await press('Falsa'); await press('Terminar'); assert.deepEqual(calls.at(-1), ['result', 'd3', 0, 1], 'sem os acertos do deck anterior');
  detail = { ...detail, decks: [{ id: 'd1', title: 'Dom Casmurro', size: 2, cards: null }] }; await render(React.createElement(ClassScreen, { id: 'c1' }));
  assert.match(text(), /volta depois que o campeonato terminar/);
  routes.length = 0; await press('Sair da turma'); assert.ok(!calls.some(c => c[0] === 'leave'), 'o primeiro toque não sai'); assert.match(text(), /Os livros continuam na sua biblioteca/);
  await press('Cancelar'); assert.ok(!calls.some(c => c[0] === 'leave')); assert.equal(routes.length, 0, 'cancelar fica na turma');
  await press('Sair da turma'); await press('Sim, sair da turma'); assert.deepEqual(calls.at(-1), ['leave', 'c1']); assert.equal(routes.at(-1), '/schools');

  // Campeonato por período: responde cada pergunta uma vez; ranking só no fim.
  const Champ = load()('app/schools/championship/[id].tsx');
  championship = { id: 'ch2', mode: 'period', status: 'open', endsAt: new Date(Date.now() + 3600e3).toISOString(), deckTitle: 'Dom Casmurro', total: 2, currentIndex: null, role: 'student', mine: {}, questions: cards.map(c => c.statement), ranking: null };
  await render(React.createElement(Champ.ChampionshipScreen, { id: 'ch2' })); assert.match(text(), /Responda quando puder/); assert.ok(!/Resultado/.test(text()));
  championship = { ...championship, mine: { 0: { answer: true, correct: true } } };
  await press('Verdadeira, pergunta 1'); assert.deepEqual(calls.filter(c => c[0] === 'answer').at(-1), ['answer', 0, true]); assert.match(text(), /Respondida: verdadeira — certo/);
  assert.ok(!by('Verdadeira, pergunta 1'), 'não responde de novo');

  // Ao vivo: consulta a cada 2 s enquanto não termina; professor começa e passa as perguntas; ranking parcial.
  assert.equal(Champ.LIVE_POLL_MS, 2000);
  championship = { id: 'ch1', mode: 'live', status: 'open', endsAt: null, deckTitle: 'Dom Casmurro', total: 2, currentIndex: null, role: 'teacher', mine: {}, questions: [], ranking: [] };
  const realSetInterval = global.setInterval; let ticks = null; global.setInterval = (fn, ms) => { ticks = { fn, ms }; return 1; };
  await render(React.createElement(Champ.ChampionshipScreen, { id: 'ch1' })); assert.equal(ticks?.ms, 2000, 'ao vivo consulta a cada 2 s');
  const before = calls.filter(c => c[0] === 'state').length; await act(async () => { await ticks.fn(); }); await flush(); assert.equal(calls.filter(c => c[0] === 'state').length, before + 1);
  await press('Começar'); assert.deepEqual(calls.filter(c => c[0] === 'control').at(-1), ['control', 'start']);
  championship = { ...championship, status: 'live', currentIndex: 1, questions: [cards[1].statement], ranking: [{ name: 'Ana', mine: false, correct: 1, answered: 1 }] };
  await render(React.createElement(Champ.ChampionshipScreen, { id: 'ch1' }));
  assert.match(text(), /Ao vivo: pergunta 2 de 2/); assert.match(text(), /Ranking parcial/); assert.match(text(), /1º Ana — 1 de 1/);
  await press('Encerrar (última pergunta)'); assert.deepEqual(calls.filter(c => c[0] === 'control').at(-1), ['control', 'next']);
  global.setInterval = realSetInterval;
  // Denunciar um arquivo da turma (14/12): desligado não aparece; ligado, só arquivo enviado e só para o aluno; falhar não apaga o que foi escrito.
  const files = [{ id: 'b1', title: 'Apostila', author: '', source: 'upload', filePath: 'c1/x.pdf', linkedBookId: null, hidden: false }, { id: 'b2', title: 'Dom Casmurro', author: '', source: 'acervo', filePath: null, linkedBookId: null, hidden: false }];
  detail = { ...detail, role: 'student', books: files, decks: [], championships: [] };
  await render(React.createElement(load()('app/schools/class/[id].tsx').ClassScreen, { id: 'c1' })); assert.ok(!by('Denunciar o arquivo Apostila'), 'desligado até a migração ser aplicada');
  const Reports = load(true, true)('app/schools/class/[id].tsx').ClassScreen;
  await render(React.createElement(Reports, { id: 'c1' })); assert.ok(!by('Denunciar o arquivo Dom Casmurro'), 'livro do acervo não se denuncia');
  await press('Denunciar o arquivo Apostila'); assert.equal(by('Enviar denúncia').props.disabled, true, 'sem motivo não envia'); assert.match(text(), /O professor não fica sabendo quem denunciou/);
  await press('Ilegal ou enviado sem direito'); await act(async () => by('Detalhes (opcional)').props.onChangeText('Está à venda.'));
  reportFails = true; await press('Enviar denúncia'); assert.match(text(), /Sem conexão/); assert.equal(by('Detalhes (opcional)').props.value, 'Está à venda.', 'a falha não apaga o texto');
  reportFails = false; await press('Enviar denúncia'); assert.deepEqual(calls.at(-1), ['reportBook', 'b1', 'illegal_content', 'Está à venda.']); assert.match(text(), /Denúncia enviada/); assert.ok(!by('Enviar denúncia'), 'o formulário fecha');
  await press('Denunciar o arquivo Apostila'); await press('Cancelar denúncia'); assert.ok(!by('Enviar denúncia'));
  detail = { ...detail, books: [{ ...files[0], filePath: null, hidden: true }] };
  await render(React.createElement(Reports, { id: 'c1' })); assert.match(text(), /retirado pela moderação do Aldus/); assert.ok(!by('Denunciar o arquivo Apostila') && !by('Baixar Apostila para a biblioteca'), 'arquivo retirado não se baixa nem se denuncia de novo');
  detail = { ...detail, role: 'teacher', inviteCode: 'ABCD2345', books: files }; report = [];
  await render(React.createElement(Reports, { id: 'c1' })); assert.ok(!by('Denunciar o arquivo Apostila'), 'o professor não denuncia');
  const parsedBooks = domain.parseClassDetail({ id: 'c', name: 'n', role: 'student', teacher: 't', decks: [], championships: [], books: [{ id: 'a', title: 'A', source: 'upload' }, { id: 'b', title: 'B', source: 'upload', hidden: true }] }).books;
  assert.deepEqual(parsedBooks.map(b => b.hidden), [false, true], 'o servidor de hoje, sem o campo, continua valendo');
  // Para escolas: o texto aprovado e o caminho para ser professor.
  const About = load()('app/schools/about.tsx');
  await render(React.createElement(About.default)); assert.match(text(), /Para escolas públicas, é de graça/); assert.match(text(), /nunca vê o que cada um grifou ou anotou, só quantas vezes/);
  await press('Quero ser professor no Aldus'); assert.equal(routes.at(-1), '/schools/teacher');
  await act(async () => tree.unmount());
  console.log('PASS school classes (telas): apagar turma, livro, deck ou aluno e sair da turma só depois do aviso e do "Sim" (G5); entrar com código, 13+, responsável e consentimento; criar só com aprovação; painel do professor só com números; aluno baixa e liga livro, estuda deck (resultado vai ao professor), deck travado no campeonato; trocar de deck recomeça a contagem (M32); período com uma resposta por pergunta; ao vivo consulta a cada 2 s e o professor controla; chave desligada não chama o servidor.');
})().catch(error => { console.error(error); process.exitCode = 1; });
