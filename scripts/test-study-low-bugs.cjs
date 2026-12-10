// Baixos do Estudo da auditoria de 08/12/2026 (B2, B15, B38, B39, B41), um bloco por item. Sem rede, sem aparelho.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./community-test-loader.cjs')({});
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

(async () => {
  // B41: plurais. Singular só para 1 e -1; números no formato brasileiro.
  const { countLabel } = load('src/presentation/i18n/ptBR.ts');
  assert.deepEqual([1, 0, 2, -1, -2, 1500].map(n => countLabel(n, 'ponto', 'pontos')), ['1 ponto', '0 pontos', '2 pontos', '-1 ponto', '-2 pontos', '1.500 pontos']);
  assert.equal(countLabel(1, 'flashcard completo', 'flashcards completos'), '1 flashcard completo');
  // Nenhuma contagem do Estudo volta a pôr o plural fixo depois do número.
  const studyFiles = ['src/presentation/screens/FlashcardStudyScreen.tsx', 'src/presentation/components/flashcards/FlashcardSessionView.tsx', 'app/(tabs)/study.tsx', 'app/battle.tsx'];
  const fixedPlural = /(\{[\w.?() -]+\}|\$\{[\w.?() -]+\})\s*(pontos|respostas|acertos|erros|flashcards completos)\b/;
  for (const file of studyFiles) {
    const offending = read(file).split('\n').filter(line => fixedPlural.test(line));
    assert.deepEqual(offending, [], `${file}: plural fixo depois de um número`);
  }
  assert.match(read('app/(tabs)/study.tsx'), /countLabel\(cardCount\.get\(deck\.id\) \?\? 0, "flashcard", "flashcards"\)/, 'a lista de decks diz "1 flashcard"');

  // B39: a tela Hoje aberta passa da meia-noite e vai para o dia novo (timer; no Android, também ao voltar ao app).
  {
    const React = require("../.expo/auth-test-tools/node_modules/react");
    const { act, create } = require("../.expo/auth-test-tools/node_modules/react-test-renderer");
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const appListeners = new Set();
    const hookLoad = require("./community-test-loader.cjs")({ react: React, "react-native": { AppState: { addEventListener: (type, fn) => { appListeners.add(fn); return { remove: () => appListeners.delete(fn) }; } } } });
    const { useLocalDayNow } = hookLoad("src/presentation/hooks/useLocalDayNow.ts");
    const realSetTimeout = global.setTimeout, realClearTimeout = global.clearTimeout;
    const timers = new Map(); let nextId = 1;
    global.setTimeout = (fn, delay) => { const id = nextId++; timers.set(id, { fn, delay }); return id; };
    global.clearTimeout = id => { timers.delete(id); };
    try {
      let time = new Date(2026, 11, 10, 23, 58).getTime();
      const clock = () => time;
      let seen = null;
      const Probe = () => { seen = useLocalDayNow(clock); return null; };
      let tree; await act(async () => { tree = create(React.createElement(Probe)); });
      assert.equal(seen, time);
      const [[timerId, timer]] = [...timers];
      assert.ok(timer.delay > 2 * 60_000 && timer.delay < 4 * 60_000, "o timer espera até a meia-noite: " + timer.delay);
      time += 60_000;
      await act(async () => { for (const fn of appListeners) fn("active"); });
      assert.equal(seen, new Date(2026, 11, 10, 23, 58).getTime(), "no mesmo dia, nada muda (a tela não recalcula à toa)");
      time = new Date(2026, 11, 11, 0, 0, 1).getTime();
      await act(async () => { timers.delete(timerId); timer.fn(); });
      assert.equal(new Date(seen).getDate(), 11, "passou da meia-noite: dia novo");
      assert.equal(timers.size, 1, "agenda a próxima virada");
      // Android em segundo plano: o timer não disparou, mas voltar ao app traz o dia novo.
      time = new Date(2026, 11, 12, 9, 0).getTime();
      await act(async () => { for (const fn of appListeners) fn("active"); });
      assert.equal(new Date(seen).getDate(), 12);
      await act(async () => tree.unmount());
      assert.equal(timers.size, 0, "sair da tela cancela o timer"); assert.equal(appListeners.size, 0);
    } finally { global.setTimeout = realSetTimeout; global.clearTimeout = realClearTimeout; }
    const screen = read("src/presentation/screens/FlashcardStudyScreen.tsx");
    assert.match(screen, /const now = useLocalDayNow\(\);/, "a tela Hoje usa o relógio do dia");
    assert.doesNotMatch(screen, /const \[now\] = useState/, "nenhum agora congelado na montagem");
  }

  // B18: importar a cópia dos grifos ou marcadores diz o resultado com plural certo, como confirmação (não como alerta de erro).
  {
    const { backupImportResult } = load('src/presentation/i18n/ptBR.ts');
    assert.equal(backupImportResult(1, 0, 'grifo', 'grifos'), '1 grifo recuperado; 0 já existiam e foram preservados.');
    assert.equal(backupImportResult(3, 1, 'marcador', 'marcadores'), '3 marcadores recuperados; 1 já existia e foi preservado.');
    for (const file of ['src/presentation/components/StudyHighlightsPanel.tsx', 'src/presentation/components/StudyBookmarksPanel.tsx']) {
      const panel = read(file);
      assert.doesNotMatch(panel, /setError\(`\$\{result\.imported\}/, `${file}: sucesso não vai para o alerta de erro`);
      assert.match(panel, /setMessage\(backupImportResult\(result\.imported, result\.skipped,/);
      assert.match(panel, /\{countLabel\(preview\.length, "(grifo|marcador) válido", "(grifos|marcadores) válidos"\)\}/);
      assert.match(panel, /\{message \? <Text accessibilityLiveRegion="polite"/, 'a mensagem é anunciada sem tom de erro');
    }
  }
  console.log('PASS study low bugs: B41 plurais (1 ponto, 1 flashcard, 1 resposta); B18 resultado da importação da cópia; B39 a tela Hoje passa para o dia novo na meia-noite e ao voltar ao app.');
})().catch(error => { console.error(error); process.exit(1); });
