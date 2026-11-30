/**
 * Roda do mouse e trackpad que viram a página no PC (30/11/2026). Fonte literal: roda na página (PDF Original) e no documento do livro.
 * `createWheelTurner(turn)` devolve `feed(event, agora)`. Um gesto vira uma página só; a inércia do trackpad, que chega em muitos
 * eventos pequenos, não vira outra. Girar a roda sem parar (eventos grandes) vira no máximo duas por segundo.
 */
export const WHEEL_TURN_SOURCE = `
function wheelDelta(e) {
  var d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  return d * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 800 : 1);
}
function createWheelTurner(turn) {
  var last = -1e9, turnedAt = -1e9, sum = 0, turned = false;
  return function (e, now) {
    var d = wheelDelta(e);
    if (!d) return;
    if (now - last > 200 || (sum && (d > 0) !== (sum > 0))) { sum = 0; turned = false; }
    last = now; sum += d;
    if (turned ? Math.abs(d) >= 80 && now - turnedAt >= 500 : Math.abs(sum) >= 40 && now - turnedAt >= 250) {
      turned = true; turnedAt = now; turn(d > 0 ? 1 : -1);
    }
  };
}
`;
