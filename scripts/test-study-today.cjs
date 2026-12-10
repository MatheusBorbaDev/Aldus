// Estudo 2.0, fase 3 (07/12/2026): "Hoje". Fila única entre decks até o fim do dia local, limite diário, sessão retomável no
// mesmo dia e refeita no dia seguinte, "revisar mais" só quando pedido, fila de um livro, motivo de cada flashcard, tempo
// medido gravado e estimativa só com medida. Domínio e repositório reais (armazenamento em memória) e a tela real de estudo
// com react-test-renderer. Não é prova em Android nem no navegador.
process.env.TZ = 'America/Sao_Paulo';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
let clock = new Date(2026, 11, 7, 9, 0).getTime();
const realNow = Date.now; Date.now = () => clock;
const cache = new Map(), storage = new Map(), routes = []; let studyRepository, params = {};
const no = () => {};
const palette = { background: '#12171A', card: '#1E2529', surface: '#1B2125', surfaceSecondary: '#20292D', text: '#EEF2F4', secondaryText: '#AAB6BA', textSecondary: '#AAB6BA', separator: '#2F383D', border: '#2F383D', accent: '#E59A76', accentSoft: '#3A2A22', panel: '#1B2125', success: '#86EFAC', danger: '#FCA5A5', onDanger: '#000' };
function load(file) {
  if (cache.has(file)) return cache.get(file); const exports = {}; cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name === 'react') return React; if (name === 'react/jsx-runtime') return require('../.expo/auth-test-tools/node_modules/react/jsx-runtime');
    if (name === '@/src/ui') return load('src/ui/index.ts');
    if (name === 'react-native') return { AppState: { addEventListener: () => ({ remove() {} }) }, View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Image: 'Image', ScrollView: 'ScrollView', KeyboardAvoidingView: 'KeyboardAvoidingView', ActivityIndicator: 'Spinner', Modal: ({ visible, children, ...props }) => visible ? React.createElement('Modal', props, children) : null, Platform: { OS: 'android', select: o => o.android ?? o.default }, useWindowDimensions: () => ({ width: 390, height: 844 }), StyleSheet: { create: x => x, hairlineWidth: 1, absoluteFill: {} }, PanResponder: { create: x => ({ panHandlers: x }) }, AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: no }) }, Animated: { View: 'AnimatedView', Value: class { setValue() {} stopAnimation() {} interpolate() { return 0; } }, timing: () => ({ start: no, stop: no }) } };
    if (name === 'expo-router') return { useLocalSearchParams: () => params, router: { back: no, canGoBack: () => true, replace: no, push: route => routes.push(route) } };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 32, bottom: 24 }) };
    if (name === '@expo/vector-icons') return { Ionicons: 'Icon' };
    if (name.includes('/contexts/AuthContext')) return { useAuth: () => ({ user: { id: '00000000-0000-4000-8000-000000000001' }, canUse: () => true }) };
    if (name.includes('/contexts/AppThemeContext')) return { useAppTheme: () => ({ palette }) };
    if (name === '@react-native-async-storage/async-storage') return { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => storage.set(key, value) };
    if (name.includes('/data/local/FlashcardRepository') && !file.includes('FlashcardRepository')) return { flashcardsForUser: () => studyRepository };
    if (name.startsWith('@/') || name.startsWith('.')) { const base = name.startsWith('@/') ? name.slice(2) : path.posix.join(path.posix.dirname(file), name); return load(['.ts', '.tsx', '/index.ts'].map(ext => base + ext).find(p => fs.existsSync(p))); }
    return require(name);
  }, exports); return exports;
}
const q = load('src/domain/study/todayQueue.ts');
const day = (d, h = 9, m = 0) => new Date(2026, 11, d, h, m).getTime();
const deck = (id, title, bookIds = []) => ({ id, title, description: '', category: '', bookIds, isGenerated: false, createdAt: 0, updatedAt: 0 });
const card = (id, deckId, dueAt, extra = {}) => ({ id, deckId, kind: 'question', statement: `Pergunta ${id}?`, explanation: `Resposta ${id}.`, front: '', back: '', difficulty: 'MEDIUM', tags: [], status: 'approved', interval: 1, repetition: 0, easeFactor: 2.5, dueAt, createdAt: 0, updatedAt: 0, source: { kind: 'manual', bookId: null, chapterId: null, chapterTitle: null, quote: null, prefix: null, suffix: null, sourcePage: null }, ...extra });
const review = (cardId, at, rating = 3, durationMs = 0) => ({ id: `${cardId}:${at}`, cardId, rating, reviewedAt: at, durationMs });

(async () => {
  // ---- Domínio ------------------------------------------------------------------------------------------------------------
  assert.equal(q.startOfLocalDay(day(7, 23, 59)), day(7, 0)); assert.equal(q.startOfNextLocalDay(day(7, 0)), day(8, 0)); assert.equal(q.localDayKey(day(7, 23, 59)), '2026-12-07');
  const decks = [deck('a', 'Dom Casmurro'), deck('b', 'Memórias Póstumas', ['book-mp'])];
  const cards = [card('late', 'b', day(5)), card('evening', 'a', day(7, 18)), card('morning', 'a', day(7, 8)), card('tomorrow', 'a', day(8, 0)), card('draft', 'a', day(1), { status: 'draft' }),
    card('orphan', 'gone', day(1)), card('vf-incomplete', 'a', day(1), { kind: undefined, isTrue: undefined, title: 'T' }), card('fromBook', 'a', day(6), { source: { kind: 'highlight', bookId: 'book-mp', chapterId: 'c1', chapterTitle: null, quote: null, prefix: null, suffix: null, sourcePage: null } })];
  assert.deepEqual(q.dueToday({ decks, cards }, day(7)).map(c => c.id), ['late', 'fromBook', 'morning', 'evening'], 'O dia inteiro conta; atrasados primeiro; rascunho, incompleto, órfão e amanhã ficam fora');
  assert.deepEqual(q.dueToday({ decks, cards }, day(7), 'book-mp').map(c => c.id), ['late', 'fromBook'], 'Livro: pela origem do flashcard ou pelo deck ligado ao livro');
  const reviews = [review('x', day(6, 22)), review('y', day(7, 0, 1)), review('z', day(7, 8))];
  assert.equal(q.reviewsToday(reviews, day(7)), 2, 'Revisões do dia local');
  let plan = q.todayPlan({ version: 1, decks, cards, reviews, dailyLimit: 3 }, day(7));
  assert.deepEqual([plan.due.length, plan.reviewed, plan.limit, plan.allowance], [4, 2, 3, 1]); assert.deepEqual(q.todaySessionCards(plan, false).map(c => c.id), ['late']);
  assert.equal(q.todaySessionCards(plan, true).length, 4, 'Revisar mais: os que restam, além do limite');
  assert.equal(q.todayPlan({ version: 1, decks, cards, reviews: [], dailyLimit: 0 }, day(7)).limit, q.DEFAULT_DAILY_LIMIT, 'Limite inválido volta ao padrão');
  assert.equal(q.todayPlan({ version: 1, decks, cards, reviews: [] }, day(7)).limit, 20);
  assert.equal(q.isCurrentSession({ dayKey: '2026-12-07' }, day(7, 23)), true); assert.equal(q.isCurrentSession({ dayKey: '2026-12-06' }, day(7)), false); assert.equal(q.isCurrentSession({}, day(7)), false, 'Sessão antiga sem dia é refeita');
  assert.equal(q.reviewReason('n', [], day(7)), 'Primeira revisão');
  assert.equal(q.reviewReason('w', [review('w', day(1), 4), review('w', day(1, 12), 1)], day(7, 10)), 'Volta hoje porque você errou na terça', 'A última revisão decide; dia da semana até 6 dias');
  assert.equal(q.reviewReason('w', [review('w', day(6), 2)], day(7)), 'Volta hoje porque você ficou em dúvida ontem');
  assert.equal(q.reviewReason('w', [review('w', day(1, 9), 4), review('w', day(8), 1)], day(7)), 'Revisão espaçada: a última foi na terça', 'Revisão futura (relógio mudado) não conta');
  assert.equal(q.reviewReason('w', [review('w', new Date(2026, 10, 20).getTime(), 3)], day(7)), 'Revisão espaçada: a última foi em 20/11');
  const timed = n => Array.from({ length: n }, (_, i) => review('t' + i, day(6, 10, i), 3, 6_000 + i * 1_000));
  assert.equal(q.estimateMinutes([...timed(9), ...Array.from({ length: 30 }, (_, i) => review('old' + i, day(5), 3, 0))], 20), null, 'Menos de 10 medidas (0 ms não é medida): sem estimativa');
  assert.equal(q.estimateMinutes(timed(10), 0), null);
  assert.equal(q.estimateMinutes(timed(10), 20), (10_500 * 20) / 60_000, 'Mediana das medidas vezes a quantidade');
  assert.equal(q.estimateMinutes([...timed(10), review('idle', day(6, 11), 3, 3_600_000)], 10), 10_500 * 10 / 60_000, 'Aparelho parado (mais de 5 min) fica fora');
  assert.equal(q.estimateLabel(3.6), 'cerca de 4 min'); assert.equal(q.estimateLabel(0.5), 'menos de 1 min'); assert.equal(q.estimateLabel(null), null);

  // ---- Repositório ----------------------------------------------------------------------------------------------------------
  const mem = new Map(); let fail = false; const store = { getItem: async k => mem.get(k) ?? null, setItem: async (k, v) => { if (fail) throw Error('quota'); mem.set(k, v); } };
  const { LocalFlashcardRepository } = load('src/data/local/FlashcardRepository.ts');
  const repo = new LocalFlashcardRepository(store, 'acc-A'), other = new LocalFlashcardRepository(store, 'acc-B');
  for (const d of decks) await repo.createDeck(d);
  await repo.createCards(cards);
  await assert.rejects(() => repo.setDailyLimit(0), /inválido/); await repo.setDailyLimit(2);
  clock = day(7, 9);
  fail = true; await assert.rejects(() => repo.todaySession(), /quota/); fail = false;
  assert.equal((await repo.load()).sessions?.length ?? 0, 0, 'Falha de gravação não deixa sessão pela metade');
  let s = await repo.todaySession();
  assert.deepEqual(s.cards.map(c => c.id), ['late', 'fromBook'], 'Até o limite, entre decks'); assert.equal(s.deckId, q.TODAY_SESSION_DECK); assert.equal(s.dayKey, '2026-12-07');
  clock += 7_000; s = await repo.answerStudy(s.id, 'late', { kind: 'self', rating: 1 }, 7_000.4);
  s = await repo.answerStudy(s.id, 'late', { kind: 'self', rating: 4 }, 1); assert.equal(s.answers.length, 1, 'Repetir a resposta não conta duas vezes');
  let snap = await repo.load(); assert.equal(snap.reviews.at(-1).durationMs, 7_000, 'Tempo medido gravado na revisão');
  assert.equal(snap.cards.find(c => c.id === 'late').dueAt > day(7, 23, 59), true, 'A resposta reagenda pelo SM-2');
  s = await repo.advanceStudy(s.id, 'late');
  assert.equal((await repo.todaySession()).id, s.id, 'Retomar no mesmo dia devolve a mesma sessão'); assert.equal((await repo.todaySession()).index, 1);
  s = await repo.answerStudy(s.id, 'fromBook', { kind: 'self', rating: 3 }, Number.NaN); assert.equal((await repo.load()).reviews.at(-1).durationMs, 0, 'Sem número, sem medida');
  s = await repo.answerStudy(s.id, 'fromBook', { kind: 'self', rating: 3 }); s = await repo.advanceStudy(s.id, 'fromBook'); assert.equal(s.completed, true);
  await assert.rejects(() => repo.todaySession({ restart: true }), /limite diário/, 'Limite cumprido: nova sessão só pedindo mais');
  s = await repo.todaySession({ more: true }); assert.deepEqual(s.cards.map(c => c.id), ['morning', 'evening'], 'Revisar mais: os que ainda vencem hoje');
  const book = await repo.todaySession({ bookId: 'book-mp' }).catch(e => e); assert.match(book.message, /Nada deste livro/, 'Os do livro já foram revisados hoje');
  clock = day(8, 7); const tomorrow = await repo.todaySession(); assert.notEqual(tomorrow.id, s.id, 'No dia seguinte a sessão é refeita'); assert.equal(tomorrow.dayKey, '2026-12-08');
  assert.deepEqual(tomorrow.cards.map(c => c.id), ['morning', 'evening'], 'Amanhã: os atrasados primeiro, até o limite');
  assert.equal((await other.load()).sessions, undefined, 'Conta B não vê a fila da conta A');
  clock = day(8, 9); await repo.createCards([card('mp2', 'b', day(8, 9))]);
  const bookSession = await repo.todaySession({ bookId: 'book-mp' }); assert.equal(bookSession.deckId, '@livro:book-mp'); assert.ok(bookSession.cards.some(c => c.id === 'mp2'));
  assert.ok((await repo.load()).sessions.some(x => x.deckId === '@hoje'), 'A fila de um livro não apaga a de hoje');

  // ---- Tela real: Hoje -------------------------------------------------------------------------------------------------------
  const text = node => typeof node === 'string' ? node : (node.children ?? []).map(text).join('');
  const pressables = r => r.root.findAllByType('Pressable');
  const byLabel = (r, label) => pressables(r).find(n => n.props.accessibilityLabel === label);
  const byText = (r, label) => pressables(r).find(n => text(n) === label);
  const press = async (node, what) => { assert.ok(node, 'Missing control ' + what); await act(async () => { await node.props.onPress(); }); };
  storage.clear(); clock = day(7, 9);
  studyRepository = new LocalFlashcardRepository(undefined, 'screen');
  for (const d of decks) await studyRepository.createDeck(d);
  await studyRepository.createCards([card('one', 'a', day(6)), card('two', 'b', day(7, 20)), card('three', 'a', day(7, 21))]);
  await studyRepository.setDailyLimit(10);
  const seeded = await studyRepository.load(); seeded.reviews.push(review('one', day(1, 12), 1)); for (let i = 0; i < 10; i++) seeded.reviews.push(review('old' + i, day(2, 10, i), 3, 30_000)); await studyRepository.save(seeded);
  const { FlashcardStudyScreen } = load('src/presentation/screens/FlashcardStudyScreen.tsx');
  params = {}; let r; await act(async () => { r = create(React.createElement(FlashcardStudyScreen, { today: true })); });
  let all = text(r.root);
  assert.ok(all.includes('3 flashcards vencem hoje'), all.slice(0, 300)); assert.ok(all.includes('Limite por dia')); assert.equal(r.root.findAll(n => n.props.label === '10' && n.props.selected)[0]?.props.selected, true, 'O limite gravado aparece escolhido'); assert.ok(all.includes('Tempo previsto: cerca de 2 min, pelo seu ritmo medido'), 'Estimativa só com medidas: 3 × 30 s');
  assert.ok(all.includes('Você já fez 10 revisões hoje') === false, 'As medidas antigas não são de hoje');
  await press(r.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === '20'), 'limite 20'); assert.equal((await studyRepository.load()).dailyLimit, 20, 'Limite escolhido fica gravado');
  await press(byLabel(r, 'Revisar 3 flashcards'), 'Revisar');
  all = text(r.root); assert.ok(all.includes('Dom Casmurro · Volta hoje porque você errou na terça'), 'Deck e porquê do flashcard'); assert.ok(all.includes('Pergunta one?'));
  clock += 12_000; await press(byLabel(r, 'Mostrar resposta'), 'Mostrar'); await press(byLabel(r, 'Lembrei com esforço'), 'nota');
  assert.equal((await studyRepository.load()).reviews.at(-1).durationMs, 12_000, 'A tela mede o tempo até a resposta');
  await press(byText(r, 'Próximo flashcard'), 'Próximo'); assert.ok(text(r.root).includes('Memórias Póstumas · Primeira revisão'));
  await act(async () => r.unmount());
  await act(async () => { r = create(React.createElement(FlashcardStudyScreen, { today: true })); });
  await press(byText(r, 'Continuar (2 de 3)'), 'Continuar'); assert.ok(text(r.root).includes('Pergunta two?'), 'Retoma no mesmo flashcard');
  for (const id of ['two', 'three']) { await press(byLabel(r, 'Mostrar resposta'), 'Mostrar'); await press(byLabel(r, 'Lembrei fácil'), 'fácil'); await press(byText(r, id === 'three' ? 'Concluir e ver resultado' : 'Próximo flashcard'), 'avançar'); }
  all = text(r.root); assert.ok(all.includes('Tudo em dia'), 'Depois de concluir, relê a fila'); assert.ok(all.includes('Sessão concluída: 3 respostas')); assert.ok(!all.includes('pontos'), 'Só autoavaliação: sem pontos');
  assert.ok(all.includes('Você já fez 3 revisões hoje'));
  await act(async () => r.unmount());
  // Limite cumprido: o app diz e oferece revisar mais, sem ser o botão principal.
  await studyRepository.createCards([card('four', 'a', day(7, 9))]); await studyRepository.setDailyLimit(3);
  await act(async () => { r = create(React.createElement(FlashcardStudyScreen, { today: true })); });
  all = text(r.root); assert.ok(all.includes('Você chegou ao limite de hoje. O que falta pode ficar para amanhã'), all.slice(0, 400)); assert.equal(r.root.findAll(n => n.props.label === 'Revisar mais 1')[0].props.variant, 'secondary', 'Além do limite não é a ação principal');
  const moreButton = byLabel(r, 'Revisar mais 1 além do limite'); assert.ok(moreButton); await press(moreButton, 'Revisar mais'); assert.ok(text(r.root).includes('Pergunta four?'));
  await act(async () => r.unmount());
  // Livro: título próprio, sem limite nem escolha de limite.
  params = { bookId: 'book-mp' }; await studyRepository.createCards([card('five', 'b', day(7, 9))]);
  await act(async () => { r = create(React.createElement(FlashcardStudyScreen, { today: true })); });
  all = text(r.root); assert.ok(all.includes('Revisar este livro')); assert.ok(all.includes('Deste livro')); assert.ok(all.includes('1 flashcard vence hoje')); assert.ok(!all.includes('Limite por dia'));
  assert.equal(byLabel(r, '20'), undefined, 'No livro não há escolha de limite');
  await act(async () => r.unmount());

  // ---- Aba Estudo: o cartão "Hoje" leva à fila ---------------------------------------------------------------------------
  const study = fs.readFileSync('app/(tabs)/study.tsx', 'utf8');
  assert.match(study, /router\.push\("\/study\/today" as never\)/); assert.match(study, /accessibilityLabel="Hoje"/);
  assert.ok(fs.existsSync('app/study/today.tsx'));
  Date.now = realNow;
  console.log('PASS Hoje: due until end of local day across decks (late first; draft/incomplete/orphan/tomorrow out), per book by source or linked deck, daily limit with reviews of the day, more only on request, session resumed the same day and rebuilt the next, failed write leaves no session, accounts isolated, reason from the last review, measured time saved (NaN → 0) and estimate only with ≥10 measures; real study screen (limit chips saved, deck + reason line, resume, summary reloads the queue, limit reached → secondary "Revisar mais", book queue without limit). Not Android/browser proof.');
})().catch(e => { Date.now = realNow; console.error(e); process.exitCode = 1; });
