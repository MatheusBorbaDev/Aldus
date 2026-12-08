// Trava de toque duplo (auditoria 08/12/2026, M30): dois toques antes de o primeiro terminar fazem o trabalho uma vez, mesmo com a tela
// redesenhando entre eles; terminado (ou com erro), o próximo toque vale. A aba Estudo salva os rascunhos por essa trava.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react'), { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const { useSingleFlight } = require('./community-test-loader.cjs')({ react: React })('src/presentation/hooks/useSingleFlight.ts');

(async () => {
  let once, renders = 0;
  const Probe = () => { once = useSingleFlight(); renders++; return null; };
  let tree; await act(async () => { tree = create(React.createElement(Probe)); });
  let decks = 0, release;
  const save = () => new Promise(resolve => { decks++; release = resolve; });
  const first = once(save);
  await act(async () => { tree.update(React.createElement(Probe)); });
  assert.ok(renders >= 2, 'a tela redesenhou entre os toques');
  // Conta antes de esperar: sem a trava, o segundo toque grava de novo (e a espera nunca terminaria).
  const second = once(save);
  assert.equal(decks, 1, 'um deck só');
  assert.equal(await second, undefined, 'o segundo toque é ignorado');
  release('salvo'); assert.equal(await first, 'salvo');
  assert.equal(await once(async () => 'de novo'), 'de novo', 'terminado, o próximo toque vale');
  await assert.rejects(once(async () => { throw new Error('falhou'); }), /falhou/);
  assert.equal(await once(async () => 'livre'), 'livre', 'erro solta a trava');
  await act(async () => tree.unmount());

  const study = fs.readFileSync('app/(tabs)/study.tsx', 'utf8');
  assert.match(study, /const approveCandidates = \(\) => saveDrafts\(async \(\) => \{/, 'a aba Estudo salva os rascunhos pela trava');
  assert.match(study, /label="Salvar rascunhos"[^\n]*disabled=\{busy\}/, 'e desliga o botão enquanto salva');
  console.log('PASS single flight: toque duplo faz o trabalho uma vez, mesmo com a tela redesenhando; terminado ou com erro, o próximo vale; "Salvar rascunhos" usa a trava (M30).');
})().catch(error => { console.error(error); process.exitCode = 1; });
