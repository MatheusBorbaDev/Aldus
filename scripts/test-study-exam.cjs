// Simulado (Estudo 2.0, fase 9) e agendamento FSRS (fase 7): domínio, repositório e telas reais, com armazenamento falso.
const assert = require('node:assert/strict');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement, no = () => {}, plain = value => JSON.parse(JSON.stringify(value)), DAY = 86_400_000;
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002', C = '00000000-0000-4000-8000-000000000003';
const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${text ?? ''} ${a} != ${b}`);

(async () => {
  const storage = new Map(), routes = []; let params = {}, failWrite = false, userId = A;
  const load = require('./community-test-loader.cjs')({
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', ScrollView: 'ScrollView', KeyboardAvoidingView: 'View', ActivityIndicator: 'Spinner', StatusBar: 'StatusBar', Linking: {},
      Platform: { OS: 'android', select: o => o.android ?? o.default }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
      StyleSheet: { create: x => x, flatten: x => Object.assign({}, ...[x].flat(9).filter(Boolean)), hairlineWidth: 1, absoluteFill: {} },
      AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Keyboard: { addListener: () => ({ remove: no }) }, AppState: { addEventListener: () => ({ remove: no }) } },
    'expo-router': { useLocalSearchParams: () => params, useFocusEffect: callback => React.useEffect(() => callback(), [callback]), router: { back: no, canGoBack: () => false, push: to => routes.push(to), replace: to => routes.push(to) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/src/presentation/contexts/AuthContext': { useAuth: () => ({ user: { id: userId }, canUse: () => true }) },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: new Proxy({}, { get: () => '#123456' }) }) },
    './FlashcardVisual': { FlashcardVisual: () => null }, '@/src/presentation/components/flashcards/FlashcardVisual': { FlashcardVisual: () => null },
    '@/src/presentation/components/flashcards/FlashcardSessionView': { FlashcardSessionView: 'Session' },
    './flashcardStorage': { flashcardStorage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { if (failWrite) throw new Error('disco'); storage.set(key, value); } } },
  });
  const fsrs = load('src/domain/study/fsrs.ts'), scheduler = load('src/domain/study/scheduler.ts'), exam = load('src/domain/study/mockExam.ts');
  const { flashcardsForUser } = load('src/data/local/FlashcardRepository.ts'), { computeFlashcardSrs } = load('src/domain/study/flashcardSrs.ts');

  // FSRS-5: as fórmulas publicadas, refeitas à mão para a primeira e a segunda revisão.
  assert.equal(fsrs.nextMemory(null, 3, 0).stability, 3.173); assert.equal(fsrs.nextMemory(null, 4, 0).stability, 15.69105);
  near(fsrs.nextMemory(null, 3, 0).difficulty, 7.1949 - Math.exp(0.5345 * 2) + 1);
  near(fsrs.retrievability(12, 12), 0.9, 'a estabilidade é o intervalo de 90%');
  const base = fsrs.nextMemory(null, 3, 0), r = (1 + (19 / 81) * 3 / 3.173) ** -0.5;
  near(fsrs.nextMemory(base, 3, 3).stability, 3.173 * (Math.exp(1.54575) * (11 - base.difficulty) * 3.173 ** -0.1192 * (Math.exp(1.01925 * (1 - r)) - 1) + 1));
  near(fsrs.nextMemory(base, 4, 3).stability, 3.173 * (Math.exp(1.54575) * (11 - base.difficulty) * 3.173 ** -0.1192 * (Math.exp(1.01925 * (1 - r)) - 1) * 2.9898 + 1));
  near(fsrs.nextMemory(base, 1, 3).stability, 1.9395 * base.difficulty ** -0.11 * (4.173 ** 0.29605 - 1) * Math.exp(2.2698 * (1 - r)));
  near(fsrs.nextMemory(base, 3, 0).stability, 3.173 * Math.exp(0.51655 * 0.6621), 'no mesmo dia');
  const easyStart = 7.1949 - Math.exp(0.5345 * 3) + 1, damped = base.difficulty + 2 * 1.4604 * (10 - base.difficulty) / 9;
  near(fsrs.nextMemory(base, 1, 3).difficulty, 0.0046 * easyStart + 0.9954 * damped);
  assert.deepEqual(plain(fsrs.nextMemory(base, 2, 3)), plain(fsrs.nextMemory(base, 1, 3)), 'a nota 2 do Aldus é erro');
  assert.ok(fsrs.nextMemory({ stability: 0.5, difficulty: 5 }, 1, 400).stability <= 0.5, 'errar nunca aumenta a estabilidade');
  let hard = base; for (let i = 0; i < 60; i++) hard = fsrs.nextMemory(hard, 1, 1); assert.ok(hard.difficulty <= 10 && hard.stability >= 0.01);
  assert.equal(fsrs.fsrsInterval({ stability: 0.1, difficulty: 5 }), 1); assert.equal(fsrs.fsrsInterval({ stability: 1e6, difficulty: 5 }), fsrs.FSRS_MAX_INTERVAL);
  const noon = new Date(2026, 11, 14, 12).getTime(), at = days => noon + days * DAY;
  assert.equal(fsrs.fsrsDueAt([]), null);
  assert.equal(fsrs.fsrsDueAt([{ rating: 3, reviewedAt: noon }]), at(3));
  assert.equal(fsrs.fsrsDueAt([{ rating: 3, reviewedAt: at(3) }, { rating: 3, reviewedAt: noon }]), at(3 + 11), 'a ordem gravada não importa');
  assert.equal(fsrs.fsrsDueAt([{ rating: 4, reviewedAt: noon }, { rating: 4, reviewedAt: at(16) }, { rating: 1, reviewedAt: at(120) }]), at(121), 'errar volta amanhã');

  // Repositório: trocar refaz as datas pelo histórico; cada revisão segue o escolhido; voltar devolve as datas do padrão.
  const card = (id, extra = {}) => ({ id, deckId: 'd1', title: id, statement: `Afirmação ${id}`, isTrue: true, explanation: `Porque ${id}`, front: '', back: '', difficulty: 'MEDIUM', tags: [], status: 'approved', interval: 1, repetition: 0, easeFactor: 2.5, dueAt: noon, source: {}, createdAt: 1, updatedAt: 1, ...extra });
  const choice = (id, extra = {}) => card(id, { kind: 'multiple-choice', isTrue: undefined, statement: `Pergunta ${id}`, options: ['um', 'dois', 'três'], correctOption: 1, ...extra });
  const deck = (id, title = id) => ({ id, title, description: '', bookIds: [], createdAt: 1, updatedAt: 1 });
  const repo = flashcardsForUser(A), realNow = Date.now; let clock = noon; Date.now = () => clock;
  await repo.createDeck(deck('d1', 'Dom Casmurro')); await repo.createCards([card('a'), card('b'), card('novo')]);
  const review = async (id, rating, time) => { const saved = await repo.load(); await repo.recordReview(saved.cards.find(c => c.id === id), { id: `${id}-${time}`, cardId: id, rating, reviewedAt: time, durationMs: 0 }); };
  await review('a', 3, noon); await review('a', 3, at(1)); await review('b', 4, noon);
  const due = async () => Object.fromEntries((await repo.load()).cards.map(c => [c.id, (c.dueAt - noon) / DAY]));
  const standard = await due(); assert.deepEqual(standard, { a: 7, b: 1, novo: 0 });
  const compared = scheduler.compareSchedulers(await repo.load(), at(1));
  assert.equal(compared.reviewed, 2); assert.equal(compared.week.sm2, 3); assert.equal(compared.week.fsrs, 2, 'o fácil vai para 16 dias'); assert.deepEqual(plain(compared.month), { sm2: 3, fsrs: 3 });
  const before = (await repo.load()).cards.map(({ dueAt, ...rest }) => rest);
  failWrite = true; await assert.rejects(repo.setScheduler('fsrs')); failWrite = false; assert.equal(scheduler.schedulerOf(await repo.load()), 'sm2');
  await repo.setScheduler('fsrs');
  const adaptive = await due(); assert.equal(adaptive.b, 16); assert.equal(adaptive.novo, 0, 'sem revisão não muda'); assert.ok(adaptive.a > 1);
  assert.deepEqual((await repo.load()).cards.map(({ dueAt, ...rest }) => rest), before, 'só a data muda');
  await review('b', 3, at(16));
  let saved = await repo.load(), b = saved.cards.find(c => c.id === 'b');
  assert.equal(b.dueAt, fsrs.fsrsDueAt(saved.reviews.filter(e => e.cardId === 'b'))); assert.ok(b.dueAt > at(16 + 16));
  assert.deepEqual([b.interval, b.repetition], (({ interval, repetition }) => [interval, repetition])(computeFlashcardSrs(3, 1, 1, 2.6, at(16))), 'o padrão continua sendo contado');
  clock = at(16); const session = await repo.studySession('d1'); for (const { id } of session.cards) { await repo.answerStudy(session.id, id, id === 'a' ? 'XX' : 'DOUBLE_CHECK'); await repo.advanceStudy(session.id, id); }
  saved = await repo.load(); const studied = id => (saved.cards.find(c => c.id === id).dueAt - clock) / DAY;
  assert.equal(studied('a'), 1, 'errar volta amanhã'); assert.equal(studied('novo'), 16, 'a sessão de estudo também segue o escolhido');
  await repo.setScheduler('sm2'); saved = await repo.load(); b = saved.cards.find(c => c.id === 'b');
  assert.equal('scheduler' in saved, false); assert.equal(b.dueAt, at(16 + b.interval), 'volta para a data do padrão');

  // Simulado, domínio: só questões com gabarito, sorteio estável, tempo, em branco e fim pelo relógio.
  const snapshot = { decks: [deck('d1', 'Dom Casmurro'), deck('d2', 'Iracema')], cards: [card('v1'), choice('m1'), choice('m2', { deckId: 'd2' }), card('f1', { isTrue: false }), card('q', { kind: 'question' }), choice('ruim', { correctOption: 9 }), choice('orfa', { deckId: 'x' })] };
  assert.deepEqual(exam.examCards(snapshot, null).map(c => c.id), ['v1', 'm1', 'm2', 'f1']); assert.deepEqual(exam.examCards(snapshot, 'd2').map(c => c.id), ['m2']);
  assert.throws(() => exam.buildExam({ decks: [], cards: [] }, { deckId: null, count: 5, minutes: 0 }, 'e', 1), /gabarito/);
  const built = exam.buildExam(snapshot, { deckId: null, count: 3, minutes: 2 }, 'e1', 1000);
  assert.equal(built.cards.length, 3); assert.equal(new Set(built.cards.map(c => c.id)).size, 3); assert.equal(built.deadline, 1000 + 3 * 120_000); assert.equal(built.title, 'Todos os decks');
  assert.deepEqual(plain(exam.buildExam(snapshot, { deckId: null, count: 3, minutes: 2 }, 'e1', 1000)), plain(built));
  const everything = exam.buildExam(snapshot, { deckId: null, count: 99, minutes: 0 }, 'e2', 0); assert.equal(everything.cards.length, 4); assert.equal(everything.deadline, null);
  for (const c of everything.cards) assert.equal(exam.examOptions(c)[exam.examCorrectOption(c)], { v1: 'Verdadeiro', f1: 'Falso' }[c.id] ?? 'dois', 'a certa acompanha o embaralhamento');
  let run = everything; const right = id => exam.examCorrectOption(run.cards.find(c => c.id === id));
  run = exam.withExamAnswer(run, 'v1', 1, 5); run = exam.withExamAnswer(run, 'v1', right('v1'), 6); run = exam.withExamAnswer(run, 'm1', (right('m1') + 1) % 3, 7);
  assert.throws(() => exam.withExamAnswer(run, 'm1', 3, 7)); assert.throws(() => exam.withExamAnswer(run, 'f1', 2, 7)); assert.equal(exam.withExamAnswer(run, 'nada', 0, 7), run);
  run = exam.finishedExam(run, 65_000);
  assert.deepEqual({ ...plain(exam.examResult(run)), missed: exam.examResult(run).missed.sort() }, { total: 4, correct: 1, wrong: 1, blank: 2, seconds: 65, missed: ['f1', 'm1', 'm2'] });
  assert.equal(exam.withExamAnswer(run, 'm1', right('m1'), 70_000), run, 'encerrado não muda'); assert.equal(exam.finishedExam(run, 99_000), run);
  assert.equal(exam.withExamAnswer(built, built.cards[0].id, 0, built.deadline), built, 'tempo esgotado não aceita'); assert.equal(exam.finishedExam(built, built.deadline + 9e9).finishedAt, built.deadline);
  assert.equal(exam.clock(725), '12:05'); assert.equal(exam.clock(3725), '1:02:05'); assert.equal(exam.clock(-3), '0:00');

  // Tela: escolher, responder, mudar, sair e voltar, encerrar, corrigir, trazer os errados para hoje.
  userId = B; const exams = flashcardsForUser(B);
  for (const d of snapshot.decks) await exams.createDeck(d);
  await exams.createCards(snapshot.cards.slice(0, 5).map(c => ({ ...c, dueAt: clock + 9 * DAY })));
  const { MockExamScreen } = load('src/presentation/screens/MockExamScreen.tsx');
  let tree; const wait = () => act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); });
  const open = async (screen, props) => { if (tree) await act(async () => tree.unmount()); await act(async () => { tree = create(h(screen, props)); }); await wait(); };
  const flat = () => tree.root.findAll(n => n.type === 'Text').map(n => n.children.filter(c => typeof c === 'string').join('')).join('\n');
  const find = label => tree.root.findAll(n => n.type === 'Pressable' && (n.props.accessibilityLabel === label || n.findAll(t => t.type === 'Text').some(t => t.children.join('') === label)))[0];
  const press = async label => { const target = find(label); assert.ok(target, `${label}\n${flat()}`); assert.ok(!target.props.disabled, `${label} desligado`); await act(async () => target.props.onPress()); await wait(); };
  params = { deckId: 'd1' }; await open(MockExamScreen);
  assert.ok(find('Começar com 3 questões')); await press('Todos os decks'); assert.ok(find('Começar com 4 questões'));
  failWrite = true; await press('Começar com 4 questões'); failWrite = false; assert.match(flat(), /Não foi possível montar|disco/);
  await press('Começar com 4 questões');
  const current = async () => (await exams.load()).exam;
  let now = await current(); const labelOf = (c, i) => `Alternativa ${'ABC'[i]}: ${exam.examOptions(c)[i]}`;
  const first = now.cards[0], good = exam.examCorrectOption(first), bad = good === 0 ? 1 : 0;
  assert.match(flat(), /Questão 1 de 4/); assert.equal(/\(correta\)|Porque/.test(flat()), false, 'nada do gabarito antes do fim');
  await press(labelOf(first, bad)); await press(labelOf(first, good)); assert.equal((await current()).answers[first.id], good, 'pode mudar');
  assert.equal(/\(correta\)/.test(flat()), false);
  await press('Próxima'); now = await current(); const second = now.cards[1], wrong = exam.examCorrectOption(second) === 0 ? 1 : 0;
  failWrite = true; await press(labelOf(second, wrong)); failWrite = false; assert.match(flat(), /Não foi possível gravar|disco/); assert.equal((await current()).answers[second.id], undefined);
  await press(labelOf(second, wrong));
  await open(MockExamScreen); assert.match(flat(), /Questão 1 de 4/); assert.ok(find('Encerrar (2 de 4 respondidas)'), 'sair e voltar não perde respostas');
  clock += 90_000; await press('Encerrar (2 de 4 respondidas)'); assert.match(flat(), /2 questões estão em branco/); await press('Continuar a prova'); assert.equal((await current()).finishedAt, null);
  await press('Encerrar (2 de 4 respondidas)'); await press('Encerrar e corrigir');
  assert.match(flat(), /1 acerto em 4/); assert.match(flat(), /1 erro · 2 em branco · tempo: 1:30/); assert.match(flat(), /sua resposta, correta/); assert.match(flat(), /Porque/);
  let state = await exams.load(); assert.equal(state.reviews.length, 0, 'o simulado não grava revisão'); assert.ok(state.cards.every(c => c.dueAt > clock));
  await press('Trazer 3 flashcards não acertados para a fila de hoje'); state = await exams.load();
  assert.equal(state.cards.filter(c => c.dueAt <= clock).length, 3); assert.ok(state.cards.find(c => c.id === first.id).dueAt > clock); assert.match(flat(), /3 flashcards entraram na fila de hoje/);
  await assert.rejects(exams.answerExam('outro', first.id, 0), /não está mais aberto/);

  // Com tempo: o relógio encerra sozinho, mesmo com o app fechado, e com o horário da prova.
  await press('Novo simulado'); await press('Todos os decks'); assert.ok(find('Ver o último resultado')); await press('1 min por questão'); assert.match(flat(), /No total, 4 min/); await press('Começar com 4 questões');
  assert.ok(tree.root.findAll(n => n.props.accessibilityLabel === 'Tempo restante: 4:00').length); const timed = await current();
  await act(async () => tree.unmount()); tree = null; clock += 3600_000; await open(MockExamScreen); await wait();
  now = await current(); assert.equal(now.finishedAt, timed.deadline); assert.match(flat(), /0 acertos em 4/); assert.match(flat(), /tempo: 4:00/);
  userId = C; params = {}; await open(MockExamScreen); assert.match(flat(), /Faltam questões com gabarito/); assert.equal((await flashcardsForUser(C).load()).exam, undefined, 'a outra conta não vê');

  // "Hoje": escolher o agendamento, com a comparação real e erro que não finge sucesso.
  userId = A; const { FlashcardStudyScreen } = load('src/presentation/screens/FlashcardStudyScreen.tsx'); await open(FlashcardStudyScreen, { today: true });
  assert.match(flat(), /em 7 dias vencem \d+ flashcards? no Padrão e \d+ no Adaptável/);
  failWrite = true; await press('Adaptável'); failWrite = false; assert.match(flat(), /Não foi possível trocar|disco/); assert.equal((await repo.load()).scheduler, undefined);
  await press('Adaptável'); assert.equal((await repo.load()).scheduler, 'fsrs'); await press('Padrão'); assert.equal((await repo.load()).scheduler, undefined);
  await act(async () => tree.unmount()); Date.now = realNow;
  console.log('PASS Simulado e agendamento: fórmulas do FSRS-5, troca e volta sem perder revisão, prova só com gabarito, correção no fim, relógio, em branco, erros de gravação e contas separadas.');
})().catch(error => { console.error(error); process.exit(1); });
