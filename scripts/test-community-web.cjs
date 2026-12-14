// Community in Chromium (30/11/2026): the real screens over a fictitious server that remembers what was done. Main flows, 320/390/1280 px,
// light and dark, a low screen and text 130%. No network, account, Supabase, expo-router navigation or Android.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), cp = require('node:child_process'), assert = require('node:assert/strict');
const wait = ms => new Promise(r => setTimeout(r, ms));
const entry = `
  import React from 'react'; import { createRoot } from 'react-dom/client'; import { View } from 'react-native';
  import { CommunityClubsScreen } from './src/community/presentation/CommunityClubsScreen'; import { CommunityNewClubScreen } from './src/community/presentation/CommunityNewClubScreen';
  import { CommunityClubScreen } from './src/community/presentation/CommunityClubScreen'; import { CommunityForumsScreen } from './src/community/presentation/CommunityForumsScreen';
  import { CommunityThreadScreen } from './src/community/presentation/CommunityThreadScreen'; import { CommunityPeopleScreen } from './src/community/presentation/CommunityPeopleScreen';
  import { CommunityReaderScreen } from './src/community/presentation/CommunityReaderScreen'; import { CommunityProfileScreen } from './src/community/presentation/CommunityProfileScreen';
  import { server } from 'fake'; import { route } from 'expo-router';
  window.server = server; window.route = route;
  const pages = { '': CommunityClubsScreen, 'new-club': CommunityNewClubScreen, club: CommunityClubScreen, forums: CommunityForumsScreen, thread: CommunityThreadScreen, people: CommunityPeopleScreen, reader: CommunityReaderScreen, profile: CommunityProfileScreen };
  function App() { const path = React.useSyncExternalStore(route.subscribe, () => route.path); const Page = pages[path.split('?')[0].split('/')[2] ?? '']; return <View style={{ flex: 1 }}><Page key={path} /></View>; }
  createRoot(document.getElementById('root')).render(<App />);`;
const modules = {
  // A small router: one address at a time, with the calls recorded.
  router: `const listeners = new Set(); export const route = { path: new URLSearchParams(location.search).get('at') ?? '/community', calls: [], subscribe: f => { listeners.add(f); return () => listeners.delete(f); } };
    const go = kind => to => { route.calls.push([kind, to]); route.path = to; listeners.forEach(f => f()); };
    export const router = { push: go('push'), replace: go('replace'), dismissTo: go('dismissTo'), back: () => route.calls.push(['back']), canGoBack: () => false };
    export const useLocalSearchParams = () => { const [p, q] = route.path.split('?'); const last = p.split('/')[3]; return { id: last, username: last, from: new URLSearchParams(q).get('from') ?? undefined }; };`,
  fake: `
    import { createProfile } from '@/src/community/domain/profile'; import { calculateStats } from '@/src/community/domain/metrics'; import { progression } from '@/src/community/domain/progression'; import { emptyState } from '@/src/community/data/serialization'; import { SocialError } from '@/src/community/domain/social';
    const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), at = new Date(2026, 10, 28, 20, 5).getTime(), q = new URLSearchParams(location.search);
    const ana = { userId: id(1), username: 'ana_ficticia', displayName: 'Ana (fictícia)' }, bia = { userId: id(2), username: 'bia_ficticia', displayName: 'Bia (fictícia)' }, caio = { userId: id(3), username: 'caio_ficticio', displayName: null };
    const s = { log: [], fail: null, blocked: new Set(), code: 'EXEMPLO123', owner: !q.has('member'), reached: q.has('start') ? 0 : 2, clubs: q.has('empty') ? [] : ['club'], next: 100,
      name: 'Clube das quartas (fictício)', book: 'Dom Casmurro', milestones: ['Capítulos 1 a 20', 'Capítulos 21 a 60', 'SEGREDO do terceiro trecho', 'SEGREDO do final'], members: [ana, bia, caio],
      comments: [{ id: id(20), milestone: 1, body: 'Comentário fictício do primeiro trecho.', createdAt: at, author: bia }, { id: id(21), milestone: 2, body: 'Comentário meu do segundo trecho.', createdAt: at, author: ana }, { id: id(22), milestone: 2, body: 'Comentário do Caio no segundo.', createdAt: at, author: caio }, { id: id(23), milestone: 4, body: 'SEGREDO escrito no fim.', createdAt: at, author: bia }],
      threads: q.has('empty') ? [] : [{ id: id(30), title: 'SEGREDO no título', body: 'SEGREDO no texto.', containsSpoilers: true, createdAt: at, author: bia }, { id: id(31), title: 'Por onde começar a ler poesia?', body: 'Pergunta fictícia.', containsSpoilers: false, createdAt: at, author: ana }],
      posts: { [id(30)]: [{ id: id(40), body: 'SEGREDO na resposta.', containsSpoilers: true, createdAt: at, author: caio }, { id: id(41), body: 'Resposta minha.', containsSpoilers: false, createdAt: at, author: ana }], [id(31)]: [] } };
    const seen = item => !s.blocked.has(item.author.userId), mine = item => ({ ...item, mine: item.author.userId === id(1) });
    const call = (name, work) => async (...args) => { if (s.fail === name) { throw new SocialError('network'); } s.log.push([name, ...args]); return work?.(...args); };
    export const server = s;
    const social = {
      listMyClubs: call('listMyClubs', () => s.clubs.map(() => ({ id: id(10), name: s.name, bookTitle: s.book, role: s.owner ? 'owner' : 'member', reachedMilestone: s.reached, milestoneCount: s.milestones.length }))),
      previewClub: call('previewClub', () => ({ name: s.name, bookTitle: s.book })), joinClub: call('joinClub', () => { s.clubs = ['club']; s.owner = false; s.reached = 0; return id(10); }),
      createClub: call('createClub', (name, description, book, milestones) => { Object.assign(s, { clubs: ['club'], name, book, milestones, reached: 0, owner: true, comments: [] }); return { clubId: id(10), inviteCode: s.code }; }),
      clubDetail: call('clubDetail', () => ({ club: { id: id(10), name: s.name, description: 'Um texto de exemplo.', bookTitle: s.book, milestones: s.milestones, ownerId: s.owner ? id(1) : id(2), inviteCode: s.owner ? s.code : null }, me: { role: s.owner ? 'owner' : 'member', reachedMilestone: s.reached },
        members: s.members.filter(m => !s.blocked.has(m.userId)).map((m, i) => ({ ...m, role: (s.owner ? i === 0 : i === 1) ? 'owner' : 'member', reachedMilestone: i + 1 })) })),
      listClubComments: call('listClubComments', () => s.comments.filter(c => c.milestone <= s.reached && seen(c)).map(mine)),
      updateClub: call('updateClub', (_, name, description, book, milestones) => { Object.assign(s, { name, book, milestones }); }),
      setClubMilestone: call('setClubMilestone', (_, n) => { s.reached = n; }), addClubComment: call('addClubComment', (_, milestone, body) => { s.comments.push({ id: id(s.next++), milestone, body, createdAt: at, author: ana }); return id(99); }),
      removeClubComment: call('removeClubComment', x => { s.comments = s.comments.filter(c => c.id !== x); }), removeClubMember: call('removeClubMember', (_, user) => { s.members = s.members.filter(m => m.userId !== user); }),
      regenerateInvite: call('regenerateInvite', () => (s.code = 'NOVOCOD456')), leaveClub: call('leaveClub', () => { s.clubs = []; }), deleteClub: call('deleteClub', () => { s.clubs = []; }),
      listThreads: call('listThreads', text => s.threads.filter(t => seen(t) && t.title.toLowerCase().includes(text.trim().toLowerCase())).map(mine)),
      threadDetail: call('threadDetail', x => { const t = s.threads.find(t => t.id === x && seen(t)); if (!t) throw new SocialError('target'); return { thread: mine(t), posts: (s.posts[x] ?? []).filter(seen).map(mine) }; }),
      createThread: call('createThread', (title, body, containsSpoilers) => { const x = id(s.next++); s.threads.unshift({ id: x, title, body, containsSpoilers, createdAt: at, author: ana }); s.posts[x] = []; return x; }),
      addPost: call('addPost', (x, body, containsSpoilers) => { s.posts[x].push({ id: id(s.next++), body, containsSpoilers, createdAt: at, author: ana }); return id(98); }),
      removePost: call('removePost', x => { for (const key of Object.keys(s.posts)) s.posts[key] = s.posts[key].filter(p => p.id !== x); }), removeThread: call('removeThread', x => { s.threads = s.threads.filter(t => t.id !== x); }),
      reportContent: call('reportContent'), report: call('report'), block: call('block', user => { s.blocked.add(user); }), unblock: call('unblock', user => { s.blocked.delete(user); }),
      listBlocked: call('listBlocked', () => [...s.blocked].map(user => ({ userId: user, username: [ana, bia, caio].find(p => p.userId === user).username, createdAt: at }))),
      ownPublication: call('ownPublication', () => null), listFollows: call('listFollows', () => []), searchReaders: call('searchReaders', () => []),
      findReader: call('findReader', name => name === 'bia_ficticia' ? { ...bia, avatar: null, privacy: 'PUBLIC', relation: 'none', followsMe: false } : null), readProfile: call('readProfile', () => null), isSupporter: call('isSupporter', () => false), follow: call('follow', () => 'accepted'),
    };
    const profile = { ...createProfile({ userId: id(1), username: 'ana_ficticia', displayName: 'Ana (fictícia)', avatar: null }, 1), privacy: 'PUBLIC' }, snapshot = { scope: 'account', userId: id(1), books: [], history: [], readingDays: null };
    export const context = { view: { state: { ...emptyState(id(1)), profile }, snapshot, stats: calculateStats(snapshot, '2026-11-30'), progression: progression(120) }, social, service: null, loading: false, error: null, refresh: async () => {} };`,
  provider: `import React from 'react'; import { context } from 'fake'; export const useCommunity = () => context; export const useCommunityFocus = () => {}; export const useCommunityLoad = load => React.useEffect(() => { void load(); }, [load]);`,
  theme: `import { appThemeTokens } from '@/src/theme/tokens'; const dark = location.search.includes('dark'); export const useAppTheme = () => ({ palette: appThemeTokens[dark ? 'dark' : 'light'], resolvedTheme: dark ? 'dark' : 'light' });`,
  icons: `import React from 'react'; import { Text } from 'react-native-web'; const glyphs = { 'arrow-back': '←', 'ellipsis-horizontal': '⋯' }; export const Ionicons = ({ name, size, color }) => React.createElement(Text, { 'aria-hidden': true, style: { fontSize: size, lineHeight: size + 2, color } }, glyphs[name] ?? '•'); export default Ionicons;`,
  // As the app ships, except for editing a club: it waits for the server, so it only opens here with ?edit.
  features: `export * from '@/src/community/domain/serverFeatures.ts'; export const COMMUNITY_CLUB_EDIT_ENABLED = location.search.includes('edit');`,
  insets: `export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });`,
};

(async () => {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.expo', 'community-web'); fs.mkdirSync(out, { recursive: true });
  const stub = { name: 'stubs', setup(b) {
    for (const [filter, name] of [[/^fake$/, 'fake'], [/CommunityProvider$/, 'provider'], [/\/serverFeatures$/, 'features'], [/^expo-router$/, 'router'], [/AppThemeContext$/, 'theme'], [/^@expo\/vector-icons/, 'icons'], [/^react-native-safe-area-context$/, 'insets']]) b.onResolve({ filter }, () => ({ path: name, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: name }) => ({ contents: modules[name], resolveDir: root, loader: 'jsx' }));
  } };
  // The second page has the server features on: they are off in the app until the migration is authorised and applied.
  // The screens as they ship, with nothing switched on or off by the test.
  for (const [file, plugins] of [['fixture.js', [stub]]]) await require('../.expo/reader-matrix-tools/node_modules/esbuild').build({ stdin: { contents: entry, resolveDir: root, loader: 'jsx' }, outfile: path.join(out, file), bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic',
    alias: { 'react-native': 'react-native-web' }, resolveExtensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.jsx', '.json'], define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}', __DEV__: 'false' }, loader: { '.js': 'jsx' }, plugins });
  const web = http.createServer((req, res) => {
    if (/^\/fixture\.js$/.test(req.url)) { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); fs.createReadStream(path.join(out, req.url.slice(1))).pipe(res); return; }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex}</style><div id="root"></div><script src="/fixture.js"></script></html>');
  });
  await new Promise(r => web.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + web.address().port, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-community-'));
  const chrome = cp.spawn(require('./browser-path.cjs').browserPath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws;
  try {
    let port; for (let i = 0; i < 120 && !port; i++) { try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* starting */ } await wait(150); }
    assert(port); ws = new WebSocket((await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(tab => tab.type === 'page').webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
    let n = 0; const pending = new Map(), errors = [];
    ws.onmessage = event => { const m = JSON.parse(event.data); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const key = ++n; pending.set(key, { resolve, reject }); ws.send(JSON.stringify({ id: key, method, params })); });
    const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const body = () => evaluate('document.body.innerText'), has = async text => (await body()).includes(text);
    const until = async text => { for (let i = 0; i < 80; i++) { if (await has(text)) return; await wait(50); } throw Error('Missing text: ' + text + '\n' + await body()); };
    const gone = async text => { for (let i = 0; i < 80; i++) { if (!await has(text)) return; await wait(50); } throw Error('Still there: ' + text); };
    // The last match: an open window is drawn after the page behind it.
    const find = label => `[...document.querySelectorAll('[role="button"],[role="radio"],[role="tab"],[role="switch"],input[type="checkbox"]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).at(-1)`;
    const there = label => evaluate(`Boolean(${find(label)})`), off = label => evaluate(`${find(label)}.getAttribute('aria-disabled') === 'true'`);
    const click = async label => {
      for (let i = 0; i < 60 && !await there(label); i++) await wait(50);
      await evaluate(`(() => { const e = ${find(label)}; if (!e) throw Error('Missing ' + ${JSON.stringify(label)} + ' in\\n' + document.body.innerText); if (e.getAttribute('aria-disabled') === 'true') throw Error('Disabled ' + ${JSON.stringify(label)}); e.scrollIntoView({ block: 'nearest' }); e.click(); })()`); await wait(350);
    };
    const type = async (label, value) => { await evaluate(`(() => { const e = [...document.querySelectorAll('input,textarea')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).at(-1); if (!e) throw Error('Missing field ' + ${JSON.stringify(label)}); const p = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await wait(80); };
    const value = label => evaluate(`[...document.querySelectorAll('input,textarea')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).at(-1).value`);
    const calls = name => evaluate(`server.log.filter(call => call[0] === ${JSON.stringify(name)}).map(call => call.slice(1))`), last = async name => (await calls(name)).at(-1);
    const at = () => evaluate('route.path'), move = () => evaluate('route.calls.at(-1)');
    const size = async (width, height = 844) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await wait(200); };
    const open = async (address, query = '') => { await send('Page.navigate', { url: `${origin}/?at=${encodeURIComponent(address)}&${query}` }); for (let i = 0; i < 80 && !await evaluate('Boolean(window.route)').catch(() => false); i++) await wait(50); await wait(350); };
    const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    // Nothing wider than the screen, the listed controls inside it, and every control at least 44 px high.
    const fits = async (name, labels) => {
      const bad = await evaluate(`(() => { const list = [...document.querySelectorAll('[role="button"],[role="radio"],[role="tab"]')].filter(e => e.getBoundingClientRect().height && e.getAttribute('aria-label') !== 'Fechar menu'); return { wide: document.documentElement.scrollWidth > innerWidth || list.some(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }), low: list.filter(e => e.getBoundingClientRect().height < 43.5).map(e => e.getAttribute('aria-label')), cut: [...document.querySelectorAll('[role="button"] [dir="auto"]:not([aria-hidden])')].filter(e => e.scrollHeight > e.clientHeight + 2).map(e => e.textContent) }; })()`);
      assert.deepEqual(bad, { wide: false, low: [], cut: [] }, name);
      for (const label of labels) { const r = await evaluate(`(() => { const r = ${find(label)}.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: innerHeight }; })()`); assert.ok(r.top >= 0 && r.bottom <= r.height, `${name}: ${label} ${JSON.stringify(r)}`); }
      await shot(name);
    };
    const CLUB = '/community/club/00000000-0000-4000-8000-000000000010', SPOILER = '/community/thread/00000000-0000-4000-8000-000000000030';
    await send('Runtime.enable'); await send('Page.enable'); await send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); await send('Emulation.setFocusEmulationEnabled', { enabled: true }); await size(390);

    // --- First use, joining and the three areas ---
    await open('/community', 'empty'); await until('Leia junto, no seu ritmo'); await fits('first-use-390', ['Tenho um convite', 'Criar um clube']);
    assert.equal(await evaluate(`${find('Clubes')}.getAttribute('aria-selected')`), 'true'); assert.equal(await there('Voltar'), false, 'the areas need no way back');
    for (const words of ['pontos', 'nível', 'seguidores', 'curtida', 'em alta']) assert.ok(!(await body()).toLowerCase().includes(words), words);
    await click('Tenho um convite'); assert.equal(await off('Ver convite'), true); await type('Código do convite', 'exemplo-123'); await click('Ver convite');
    await evaluate(`server.fail = 'joinClub'; void 0`); await click('Entrar no clube'); await wait(200); assert.equal(await value('Código do convite'), 'exemplo-123', 'a failure keeps what was typed'); assert.equal(await there('Entrar no clube'), true); await shot('join-failed');
    await evaluate(`server.fail = null; void 0`); await click('Entrar no clube'); await until('Você ainda não começou'); assert.equal(await at(), CLUB); assert.deepEqual(await last('joinClub'), ['exemplo-123']);
    assert.equal(await there('Comentar'), false, 'no comment before the first part'); await click('Voltar'); assert.deepEqual(await move(), ['dismissTo', '/community'], 'one way back, always to the clubs'); await until('você ainda não começou');
    for (const [label, address] of [['Fóruns', '/community/forums'], ['Pessoas', '/community/people'], ['Clubes', '/community']]) { await click(label); assert.deepEqual(await move(), ['replace', address]); }

    // --- Creating a club ---
    await open('/community', 'empty'); await click('Criar um clube'); await until('1 de 3: o livro'); assert.equal(await off('Continuar'), true);
    await type('Título do livro', 'Iracema'); await type('Nome do clube', 'Clube novo'); await click('Continuar'); await until('4 trechos'); assert.equal(await value('Nome do trecho 4'), 'Parte 4', 'names that make no claim about chapters');
    await type('Nome do trecho 1', 'Capítulos 1 a 8'); for (let i = 0; i < 2; i++) await click('Menos um trecho'); assert.equal(await off('Menos um trecho'), true); await click('Mais um trecho'); assert.equal(await value('Nome do trecho 1'), 'Capítulos 1 a 8');
    for (let i = 0; i < 9; i++) await click('Mais um trecho'); assert.equal(await off('Mais um trecho'), true, 'up to 12'); for (let i = 0; i < 9; i++) await click('Menos um trecho');
    await type('Nome do trecho 2', ' '); assert.equal(await off('Continuar'), true); await type('Nome do trecho 2', 'Meio'); await fits('new-club-parts', ['Continuar', 'Etapa anterior']); await click('Continuar'); await until('3. Parte 3'); assert.deepEqual(await calls('createClub'), [], 'nothing is sent before the review');
    await evaluate(`server.fail = 'createClub'; void 0`); await click('Criar clube'); await wait(200); await click('Etapa anterior'); assert.equal(await value('Nome do trecho 2'), 'Meio'); await click('Continuar'); await evaluate(`server.fail = null; void 0`);
    await click('Criar clube'); await until('Iracema'); assert.deepEqual(await last('createClub'), ['Clube novo', '', 'Iracema', ['Capítulos 1 a 8', 'Meio', 'Parte 3']]); assert.deepEqual(await move(), ['replace', CLUB], 'going back never reopens a form already sent');

    // --- A club: the part, hidden names, confirmation and the conversation ---
    await open(CLUB); await until('Você está em: Capítulos 21 a 60'); await until('Comentário meu do segundo trecho.'); await until('28/11/2026 às 20:05');
    let text = await body(); assert.ok(!text.includes('SEGREDO') && !text.includes('Comentário fictício do primeiro'), 'current part open, earlier ones folded, later ones absent'); assert.ok(text.indexOf('Capítulos 21 a 60', text.indexOf('Conversa')) < text.lastIndexOf('Capítulos 1 a 20'), 'current part first');
    for (const width of [320, 390, 1280]) { await size(width); await fits('club-' + width, ['Comentar', 'Mudar meu trecho']); } await size(640, 360); await fits('club-low', ['Comentar']); await size(390);
    const buttons = await evaluate(`document.querySelectorAll('[role="button"]').length`); assert.ok(buttons <= 8, 'fewer buttons than before (18): ' + buttons);
    await click('Conversa: Capítulos 1 a 20'); await until('Comentário fictício do primeiro trecho.');
    await click('Mudar meu trecho'); await until('Trecho 3 de 4'); assert.ok(!(await body()).includes('SEGREDO'), 'names of the next parts stay hidden'); assert.equal(await off('Continuar'), true, 'nothing to change yet'); await fits('part-choice', ['Continuar']);
    await click('Trecho 4 de 4'); assert.deepEqual(await calls('setClubMilestone'), [], 'one touch changes nothing'); await click('Continuar'); await until('avançar 2 trechos de uma vez'); assert.ok(!(await body()).includes('SEGREDO')); assert.deepEqual(await calls('setClubMilestone'), []); await fits('part-confirm', ['Confirmar mudança']);
    await click('Escolher outro'); await click('Mostrar os nomes'); await until('SEGREDO do final'); await click('Cancelar'); await gone('SEGREDO'); await click('Mudar meu trecho'); assert.ok(!(await body()).includes('SEGREDO'), 'hidden again next time');
    await click('Capítulos 1 a 20'); await click('Continuar'); await until('ficarão ocultas para você até você avançar'); await evaluate(`server.fail = 'setClubMilestone'; void 0`); await click('Confirmar mudança'); assert.equal(await there('Confirmar mudança'), true, 'a failure stays in the window'); await evaluate(`server.fail = null; void 0`);
    await click('Confirmar mudança'); await until('Seu trecho agora é: Capítulos 1 a 20.'); assert.equal((await last('setClubMilestone'))[1], 1); await gone('Comentário meu do segundo trecho.');
    await click('Mudar meu trecho'); await click('Trecho 2 de 4'); await click('Continuar'); await until('Elas podem contar o que acontece nele.'); await click('Confirmar mudança'); await until('Comentário meu do segundo trecho.');

    // Comment: the draft survives closing and failing, and the part can be chosen.
    await click('Comentar'); await type('Seu comentário', 'Meu rascunho'); await click('Cancelar'); await click('Continuar comentário'); assert.equal(await value('Seu comentário'), 'Meu rascunho');
    assert.equal(await there('Trecho 3 de 4'), false, 'only parts already read'); await click('Capítulos 1 a 20'); await evaluate(`server.fail = 'addClubComment'; void 0`); await click('Publicar comentário'); await wait(200); assert.equal(await value('Seu comentário'), 'Meu rascunho'); await fits('comment-failed', ['Publicar comentário']);
    await evaluate(`server.fail = null; void 0`); await click('Publicar comentário'); await until('Comentário publicado para o clube.'); await until('Meu rascunho'); assert.deepEqual((await last('addClubComment')).slice(1), [1, 'Meu rascunho']); assert.equal(await there('Comentar'), true, 'the draft is empty again');

    // Menu of each comment: report with no reason chosen, remove with confirmation, block someone with no published profile.
    await click('Opções do comentário de @caio_ficticio'); await fits('comment-menu', ['Denunciar comentário', 'Bloquear @caio_ficticio']); await click('Denunciar comentário');
    assert.equal(await off('Enviar denúncia'), true); assert.equal(await evaluate(`document.querySelectorAll('[role="radio"][aria-checked="true"]').length`), 0, 'no reason chosen beforehand'); await click('Assédio ou ofensa'); await type('Detalhes da denúncia (opcional)', 'Detalhe fictício');
    await evaluate(`server.fail = 'reportContent'; void 0`); await click('Enviar denúncia'); await wait(200); assert.equal(await value('Detalhes da denúncia (opcional)'), 'Detalhe fictício'); await fits('report-failed', ['Enviar denúncia']); await evaluate(`server.fail = null; void 0`);
    await click('Enviar denúncia'); await until('Denúncia enviada.'); assert.deepEqual(await last('reportContent'), ['club_comment', '00000000-0000-4000-8000-000000000022', 'harassment', 'Detalhe fictício']);
    await click('Opções do comentário de @caio_ficticio'); await click('Remover comentário'); assert.deepEqual(await calls('removeClubComment'), [], 'removing asks first'); await click('Cancelar'); assert.deepEqual(await calls('removeClubComment'), []);
    await click('Opções do comentário de @caio_ficticio'); await click('Bloquear @caio_ficticio'); assert.deepEqual(await calls('block'), []); await until('A pessoa não é avisada'); await click('Bloquear @caio_ficticio'); await until('Você bloqueou @caio_ficticio.'); await gone('Comentário do Caio no segundo.');
    await click('Opções do seu comentário'); assert.equal(await there('Denunciar comentário'), false); assert.equal(await there('Bloquear @ana_ficticia'), false, 'nobody reports or blocks themselves'); await click('Remover comentário'); await until('Não dá para desfazer.'); await click('Remover comentário'); await until('Comentário removido.'); assert.equal((await calls('removeClubComment')).length, 1);

    // Members (no progress of anyone), removing, the profile and back to the club.
    await click('Membros'); text = await body(); assert.ok(text.includes('@bia_ficticia') && !text.includes('Leu até') && !text.includes('Ainda não marcou') && !text.includes('@caio_ficticio')); assert.equal(await there('Opções de @ana_ficticia'), false); await shot('members');
    await click('Opções de @bia_ficticia'); for (const label of ['Ver perfil de @bia_ficticia', 'Remover @bia_ficticia do clube', 'Denunciar @bia_ficticia', 'Bloquear @bia_ficticia']) assert.ok(await there(label), label);
    await click('Denunciar @bia_ficticia'); await click('Spam ou propaganda'); await click('Enviar denúncia'); await until('Denúncia enviada.'); assert.deepEqual(await last('report'), ['00000000-0000-4000-8000-000000000002', 'spam', '']);
    await click('Opções de @bia_ficticia'); await click('Remover @bia_ficticia do clube'); assert.deepEqual(await calls('removeClubMember'), []); await click('Remover do clube'); await until('Membro removido.'); assert.ok(!await has('@bia_ficticia'));
    await open(CLUB); await click('Membros'); await click('Opções de @bia_ficticia'); await click('Ver perfil de @bia_ficticia'); await until('Este perfil é só para seguidores.'); assert.equal(await at(), `/community/reader/bia_ficticia?from=${encodeURIComponent(CLUB)}`); await click('Voltar'); assert.deepEqual(await move(), ['dismissTo', CLUB]);
    for (const bad of ['https://example.com', '/settings', '/community/club/x', '//x']) { await open('/community/reader/bia_ficticia?from=' + encodeURIComponent(bad)); await click('Voltar'); assert.deepEqual(await move(), ['dismissTo', '/community/people'], bad); }

    // About: copying, sharing (and its failures), a new code, deleting; a member leaves and never sees the code.
    await open(CLUB); await click('Sobre'); await until('EXEMPLO123'); assert.equal(await there('Denunciar este clube'), false, 'nobody reports their own club'); await fits('about', []);
    await send('Page.bringToFront'); await click('Copiar convite'); await until('Convite copiado.'); assert.match(await evaluate('navigator.clipboard.readText()'), /Dom Casmurro|Clube das quartas.*EXEMPLO123/);
    await evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw Error('denied'); } } })`); await click('Copiar convite'); await until('Selecione o código e copie.');
    const share = async code => { await evaluate(`Object.defineProperty(navigator, 'share', { configurable: true, value: ${code} })`); await click('Compartilhar convite'); };
    await share('undefined'); await until('Este navegador não compartilha. Use Copiar convite.'); await share(`async () => { throw Error('x'); }`); await until('Não foi possível compartilhar.'); await share(`async () => { throw Object.assign(Error('x'), { name: 'AbortError' }); }`); await gone('Não foi possível compartilhar.');
    await click('Gerar outro código'); assert.deepEqual(await calls('regenerateInvite'), []); await until('O código atual deixa de valer'); await click('Gerar outro código'); await until('NOVOCOD456');
    await click('Excluir o clube'); assert.deepEqual(await calls('deleteClub'), []); await shot('delete-club'); await click('Excluir o clube'); await until('Leia junto, no seu ritmo'); assert.deepEqual(await move(), ['dismissTo', '/community']);
    // Editing (only with ?edit): the form opens filled in, existing parts stay, the new one can go.
    assert.equal(await there('Editar o clube'), false); await open(CLUB, 'edit'); await click('Sobre'); await click('Editar o clube'); assert.equal(await value('Nome do trecho 4'), 'SEGREDO do final'); assert.equal(await off('Menos um trecho'), true);
    for (const width of [320, 390, 1280]) { await size(width); await fits('edit-club-' + width, ['Salvar alterações', 'Cancelar']); } await size(390);
    await type('Nome do clube', 'Clube das quintas'); await click('Mais um trecho'); await type('Nome do trecho 5', 'Epílogo'); await click('Salvar alterações'); await until('Clube atualizado para todos os membros.'); await until('Clube das quintas');
    assert.deepEqual((await last('updateClub')).slice(1), ['Clube das quintas', 'Um texto de exemplo.', 'Dom Casmurro', ['Capítulos 1 a 20', 'Capítulos 21 a 60', 'SEGREDO do terceiro trecho', 'SEGREDO do final', 'Epílogo']]);
    await open(CLUB, 'member'); await click('Sobre'); assert.ok(!await has('EXEMPLO123')); assert.equal(await there('Copiar convite'), false); await click('Sair do clube'); assert.deepEqual(await calls('leaveClub'), []); await click('Sair do clube'); assert.equal((await calls('leaveClub')).length, 1);
    await open(CLUB, 'start&member'); await until('Quando você terminar o primeiro trecho'); assert.ok(!(await body()).includes('Comentário'));

    // --- Forums: list first, hidden titles and texts, spoiler on by default ---
    await open('/community/forums'); await until('Tópico com spoiler'); assert.ok(!(await body()).includes('SEGREDO')); await until('28/11/2026 às 20:05'); for (const width of [320, 390, 1280]) { await size(width); await fits('forums-' + width, ['Novo tópico']); } await size(390);
    await click('Mostrar título'); await until('SEGREDO no título'); await type('Buscar pelo título', 'poesia'); await click('Buscar'); await gone('SEGREDO no título'); assert.deepEqual(await last('listThreads'), ['poesia']); await type('Buscar pelo título', 'nada disso'); await click('Buscar'); await until('Nenhum tópico com esse título.'); await click('Limpar busca'); await until('Por onde começar a ler poesia?');
    await click('Novo tópico'); await type('Título', 'Meu tópico'); await type('Texto', 'Meu texto'); await fits('new-topic', ['Publicar tópico']); await click('Cancelar'); await click('Continuar tópico'); assert.equal(await value('Texto'), 'Meu texto'); await click('Publicar tópico'); await until('Contém spoiler · mostrar');
    assert.deepEqual(await last('createThread'), ['Meu tópico', 'Meu texto', true], 'spoiler is on unless the person turns it off'); assert.ok(!(await body()).includes('Meu texto') && !(await body()).includes('Meu tópico'));
    await open(SPOILER); await until('Tópico com spoiler'); text = await body(); assert.ok(!text.includes('SEGREDO') && text.includes('28/11/2026 às 20:05') && text.includes('Resposta minha.')); for (const width of [320, 1280]) { await size(width); await fits('topic-' + width, ['Responder']); } await size(390);
    await click('Opções do tópico de @bia_ficticia'); await click('Denunciar tópico'); await click('Outro motivo'); await click('Enviar denúncia'); await until('Denúncia enviada.'); assert.equal((await last('reportContent'))[0], 'thread'); assert.ok(!(await body()).includes('SEGREDO'), 'reporting does not need to show the spoiler');
    await evaluate(`[...document.querySelectorAll('[role="button"]')].find(e => e.getAttribute('aria-label') === 'Contém spoiler · mostrar').click()`); await until('SEGREDO no texto.'); assert.ok(await has('SEGREDO no título') && !await has('SEGREDO na resposta.'), 'each message on its own');
    await click('Responder'); await type('Sua resposta', 'Nova resposta'); await evaluate(`${find('Contém spoiler')}.click()`); await evaluate(`server.fail = 'addPost'; void 0`); await click('Publicar resposta'); await wait(200); assert.equal(await value('Sua resposta'), 'Nova resposta'); await evaluate(`server.fail = null; void 0`); await click('Publicar resposta'); await until('Nova resposta'); assert.deepEqual((await last('addPost')).slice(1), ['Nova resposta', false]);
    await click('Opções da resposta de @caio_ficticio'); assert.equal(await there('Remover resposta'), false); await click('Bloquear @caio_ficticio'); await click('Bloquear @caio_ficticio'); await until('Você bloqueou @caio_ficticio.'); assert.ok(!await there('Opções da resposta de @caio_ficticio'));
    await click('Opções do tópico de @bia_ficticia'); await click('Bloquear @bia_ficticia'); await click('Bloquear @bia_ficticia'); await until('Por onde começar a ler poesia?'); assert.ok(!await has('Tópico com spoiler'), 'the topic of a blocked person leaves the list');
    await click('Pessoas'); await until('Bloqueados'); await click('Desbloquear @bia_ficticia'); await wait(200); assert.equal(await there('Desbloquear @bia_ficticia'), false); assert.ok(await there('Desbloquear @caio_ficticio'), 'also someone without a published profile');
    await open(SPOILER); await click('Opções da sua resposta'); await click('Remover resposta'); assert.deepEqual(await calls('removePost'), []); await click('Remover resposta'); await until('Resposta removida.'); await open('/community/thread/00000000-0000-4000-8000-000000000031'); await click('Opções do seu tópico'); await click('Remover tópico'); assert.deepEqual(await calls('removeThread'), []); await click('Remover tópico'); assert.equal(await at(), '/community/forums');

    // --- People and a reader: nothing chosen beforehand, and what used to be on the first page is in the person's own profile ---
    await open('/community/people'); await until('Encontrar leitores'); for (const width of [320, 1280]) { await size(width); await fits('people-' + width, []); } await size(390);
    await open('/community/reader/bia_ficticia'); await click('Opções de @bia_ficticia'); await click('Denunciar @bia_ficticia'); assert.equal(await off('Enviar denúncia'), true, 'spam is no longer chosen beforehand'); await click('Cancelar');
    await size(1280); await open('/community'); await open('/community/profile'); await until('Sua jornada literária');
    { const tops = await evaluate(`[...document.querySelectorAll('[role="heading"]')].filter(e => ['Sua jornada literária', 'Entre suas leituras'].includes(e.textContent)).map(e => Math.round(e.getBoundingClientRect().left))`); assert.equal(new Set(tops).size, 2, 'PC: cards side by side ' + tops); } await fits('profile-1280', []); await size(390);
    await open('/community'); await click('Meu perfil literário'); await until('Sua jornada literária'); await until('Só você vê.'); await click('Prévia para outros leitores'); assert.ok(!(await body()).includes('pontos de leitura'), 'points never appear to others'); await click('Voltar'); assert.deepEqual(await move(), ['dismissTo', '/community']);

    // --- With the new server: the invitation shows the club first, and a club can be reported by its members ---
    await open('/community', 'empty'); await click('Tenho um convite'); await type('Código do convite', 'EXEMPLO123'); assert.equal(await there('Entrar no clube'), false); await click('Ver convite'); await until('Dom Casmurro'); assert.deepEqual(await calls('joinClub'), [], 'seeing is not joining'); await fits('invite-preview', ['Entrar no clube']);
    await type('Código do convite', 'OUTROCOD12'); assert.equal(await there('Entrar no clube'), false, 'another code has to be looked up again'); await click('Ver convite'); await click('Entrar no clube'); await until('Você ainda não começou'); assert.equal((await calls('joinClub')).length, 1);
    await click('Sobre'); await click('Denunciar este clube'); await click('Outro motivo'); await click('Enviar denúncia'); await until('Denúncia enviada.'); assert.deepEqual(await last('reportContent'), ['club', '00000000-0000-4000-8000-000000000010', 'other', '']);
    await open(CLUB); await click('Sobre'); assert.equal(await there('Denunciar este clube'), false, 'nobody reports their own club');

    // --- Dark theme and larger text ---
    for (const [address, name] of [[CLUB, 'club'], ['/community/forums', 'forums'], ['/community/people', 'people']]) { await open(address, 'dark'); await size(390); await fits(name + '-dark', []); }
    await open('/community', 'empty&dark'); await fits('first-use-dark', []);
    for (const [address, name, label] of [[CLUB, 'club', 'Comentar'], ['/community/forums', 'forums', 'Novo tópico'], ['/community', 'clubs', 'Criar um clube']]) {
      await open(address); await size(320); await evaluate(`document.querySelectorAll('[dir="auto"]').forEach(e => { e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * 1.3 + 'px'; e.style.lineHeight = 'normal'; })`); await fits(name + '-320-large', [label]);
    }
    assert.deepEqual(errors, []);
    console.log('PASS community (Chromium): first use, joining, creating in three steps, part change with confirmation and hidden names, conversation, drafts and failures, invite, members, forums with hidden titles, report, block without a published profile, remove, ways back; 320/390/1280 px, 640×360, dark and text 130%. Server and navigation simulated.');
  } finally { ws?.close(); chrome.kill(); web.closeAllConnections(); await new Promise(r => web.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
