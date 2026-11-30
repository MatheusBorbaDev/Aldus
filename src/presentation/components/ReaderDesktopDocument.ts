import { WHEEL_TURN_SOURCE } from "@/src/domain/reader/wheelTurn";

/**
 * Mouse e teclado dentro do documento do livro, só no PC (30/11/2026). Entra apenas no documento da Web (`desktopInput`) e fica parado
 * até a mensagem `updateDesktop`; o documento do Android não recebe nada disto (conferido byte a byte em `test-reader-desktop`).
 * Roda dentro do mesmo escopo do leitor. Com o PC ligado:
 * - arrastar ou dar dois cliques seleciona com o mouse, sem virar a página; o trecho segue o mesmo caminho do grifo;
 * - um clique sem seleção vira a página nas laterais (30%) ou mostra os menus no meio. Sobre uma palavra ele espera um instante,
 *   porque pode ser o começo de dois cliques;
 * - a roda vira a página nas páginas e rola na rolagem; as teclas vão para a página, que decide o que fazer.
 */
export function readerDesktopDocumentScript(): string {
  return `
  ${WHEEL_TURN_SOURCE}
  var desktopOn = false, desktopLetters = false, desktopDown = null, desktopClick = 0;
  function desktopPost(message) { postReader(Object.assign({ type: 'desktopInput' }, message)); }
  var desktopWheel = createWheelTurner(function(direction) { desktopPost({ event: 'turn', direction: direction }); });
  function desktopSelected() {
    var selection = window.getSelection();
    return !!(selection && !selection.isCollapsed && selection.rangeCount && selection.toString().trim());
  }
  // O pop-up do grifo sobe quando o trecho está na parte de baixo, para não cobri-lo.
  function desktopPlace() {
    var selection = window.getSelection(); if (!selection || !selection.rangeCount) return;
    var rects = Array.from(selection.getRangeAt(0).getClientRects()).filter(function(r) { return r.right > 0 && r.left < getPageWidth() && r.height; });
    if (rects.length) desktopPost({ event: 'place', low: Math.max.apply(null, rects.map(function(r) { return r.bottom; })) > getPageHeight() - 300 });
  }
  // Com o mouse, as pontas do trecho vão até o começo e o fim das palavras.
  function desktopWholeWords() {
    var selection = window.getSelection(); if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    var range = selection.getRangeAt(0).cloneRange(), node = range.startContainer, at = range.startOffset;
    if (node.nodeType === 3) { while (at > 0 && studyIsWord(node.data[at]) && studyIsWord(node.data[at - 1])) at--; range.setStart(node, at); }
    node = range.endContainer; at = range.endOffset;
    if (node.nodeType === 3 && at > 0) { while (at < node.length && studyIsWord(node.data[at]) && studyIsWord(node.data[at - 1])) at++; range.setEnd(node, at); }
    studyShowSelection(range);
  }
  function desktopOverWord(x, y) {
    try {
      var position = studyPointPosition(x, y); if (!position) return false;
      var range = document.createRange(), at = Math.min(position.offset, Math.max(0, position.node.length - 1));
      range.setStart(position.node, at); range.setEnd(position.node, Math.min(position.node.length, at + 1));
      var r = range.getBoundingClientRect();
      return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 4 && y <= r.bottom + 4;
    } catch (error) { return false; }
  }
  // Palavra pelo teclado: a primeira da página ou a vizinha do trecho, sem sair do que está na tela.
  function desktopWord(request) {
    var anchor = request.op === 'first' ? studyVisibleAnchor() : parseStudyAnchor(request.anchor);
    if (anchor.kind !== 'epub-text') throw new Error('Esta localização não é um trecho de texto.');
    var section = Array.from(content.querySelectorAll('.epub-chapter')).find(function(s) { return s.getAttribute('data-chapter-id') === anchor.chapterId; });
    if (!section) throw new Error('O trecho não está mais nesta página.');
    var model = studyText(section), text = model.text, at = anchor.start;
    if (request.op !== 'first') {
      var resolved = resolveStudyAnchor(text, anchor);
      if (resolved.status !== 'exact' && resolved.status !== 'relocated') throw new Error('O trecho não está mais nesta página.');
      // Tira a última palavra respeitando o começo do parágrafo: texto de um título pode vir colado ao do parágrafo seguinte.
      if (request.op === 'shrink') {
        var cut = resolved.end - 1;
        while (cut > resolved.start && !studyIsWord(text[cut])) cut--;
        cut = studyWordAround(model, cut)[0];
        while (cut > resolved.start && !studyIsWord(text[cut - 1])) cut--;
        return { section: section, model: model, start: resolved.start, end: cut > resolved.start ? cut : resolved.end };
      }
      at = request.op === 'next' ? resolved.end : resolved.start - 1;
    }
    var step = request.op === 'previous' ? -1 : 1;
    while (at >= 0 && at < text.length && !studyIsWord(text[at])) at += step;
    if (at < 0 || at >= text.length) throw new Error('Não há outra palavra neste capítulo.');
    var word = studyWordAround(model, at), range = studyRange(model, word[0], word[1]), width = getPageWidth(), height = getPageHeight();
    var seen = range && Array.from(range.getClientRects()).some(function(r) { return r.right > 0 && r.left < width && r.bottom > 0 && r.top < height; });
    if (!seen) throw new Error('A próxima palavra está em outra página. Aperte Esc e vire a página.');
    return { section: section, model: model, start: word[0], end: word[1] };
  }
  window.addEventListener('message', function(event) {
    if (window.parent === window || event.source !== window.parent) return;
    var data = event.data; if (!data || typeof data !== 'object') return;
    if (data.type === 'updateDesktop') {
      desktopOn = !!data.enabled; desktopLetters = !!data.letters; desktopDown = null; clearTimeout(desktopClick);
      document.documentElement.classList.toggle('reader-desktop', desktopOn);
    } else if (data.type === 'desktopScroll') {
      if (desktopOn && isScrollFlow() && isFinite(data.by)) viewport.scrollTop += data.unit === 'screen' ? data.by * getPageHeight() : data.by;
    } else if (data.type === 'studyMouseSelection') {
      window.__studySelectionRequest = data; window.__studyLastCapture = null; studySelectionStyle(true);
      desktopWholeWords(); desktopPlace();
      if (!studyCaptureSelection(data)) studyReply(data, { status: 'error', message: 'Selecione um trecho de texto.' });
    } else if (data.type === 'studyKeyboardWord') {
      try { studyReplySelection(data, desktopWord(data)); desktopPlace(); } catch (error) { studyReply(data, { status: 'error', message: error.message }); }
    }
  });
  // O mouse não passa pelo toque longo nem pelo toque da rolagem (feitos para o dedo); a seleção do navegador continua valendo.
  document.addEventListener('pointerdown', function(event) {
    if (!desktopOn || event.pointerType !== 'mouse') return;
    event.stopPropagation(); clearTimeout(desktopClick);
    desktopDown = event.button === 0 ? { x: event.clientX, y: event.clientY, selected: desktopSelected() } : null;
  }, true);
  document.addEventListener('pointerup', function(event) {
    if (!desktopOn || event.pointerType !== 'mouse' || event.button !== 0 || window.__studySelectionRequest) return;
    // Com a seleção do grifo já aberta, quem captura é o próprio documento.
    requestAnimationFrame(function() { if (desktopOn && !window.__studySelectionRequest && desktopSelected()) { clearTimeout(desktopClick); desktopPost({ event: 'select' }); } });
  });
  document.addEventListener('click', function(event) {
    var down = desktopDown; desktopDown = null;
    if (!desktopOn || !down || event.button !== 0 || event.detail > 1) return;
    if (event.target && event.target.closest && event.target.closest('a, area')) return;
    if (Math.abs(event.clientX - down.x) + Math.abs(event.clientY - down.y) > 5 || desktopSelected()) return;
    if (window.__studySelectionRequest || down.selected) { desktopPost({ event: 'dismiss' }); return; }
    var zone = isScrollFlow() ? 0 : event.clientX < getPageWidth() * 0.3 ? -1 : event.clientX > getPageWidth() * 0.7 ? 1 : 0;
    var act = function() { desktopPost(zone ? { event: 'turn', direction: zone } : { event: 'menus' }); };
    if (desktopOverWord(event.clientX, event.clientY)) desktopClick = setTimeout(act, 280); else act();
  });
  document.addEventListener('wheel', function(event) {
    if (!desktopOn || event.ctrlKey || isScrollFlow()) return;
    event.preventDefault();
    if (!window.__studySelectionRequest && !desktopSelected()) desktopWheel(event, performance.now());
  }, { passive: false });
  // Arrastar a seleção até a borda faz o navegador rolar o livro por dentro; nas páginas, a posição é só a da página atual.
  document.addEventListener('scroll', function(event) {
    if (!desktopOn || isScrollFlow()) return;
    var target = event.target === document ? document.scrollingElement : event.target;
    if (target && (target.scrollLeft || target.scrollTop)) { target.scrollLeft = 0; target.scrollTop = 0; }
  }, true);
  document.addEventListener('keydown', function(event) {
    if (!desktopOn) return;
    var key = event.key, plain = !event.ctrlKey && !event.altKey && !event.metaKey;
    var ours = plain ? key === ' ' || /^(Arrow|Page|F1$)/.test(key) || (desktopLetters && (key === '/' || key === '?')) : !event.altKey && !event.shiftKey && key.toLowerCase() === 'f';
    if (ours) event.preventDefault();
    desktopPost({ event: 'key', key: key, shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey, repeat: event.repeat });
  }, true);
  `;
}

/** Seleção com o mouse ligada só no PC, acima do `user-select: none` da tipografia. */
export const READER_DESKTOP_CSS = `
  html.reader-desktop, html.reader-desktop body, html.reader-desktop #reader-content, html.reader-desktop #reader-content * {
    user-select: text !important;
    -webkit-user-select: text !important;
  }
  html.reader-desktop:not(.reader-scroll) #reader-viewport { cursor: auto; }
`;
