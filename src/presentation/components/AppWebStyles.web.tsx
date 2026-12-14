/**
 * Acessibilidade da moldura no site (plano Bitlab, Onda 3, C1; 14/12/2026):
 * - contorno de foco do teclado na cor do tema, igual em toda a moldura (o leitor do PC tem o dele, por cima deste);
 * - "reduzir movimento" do sistema: janelas e transições trocam sem animação. O giro de "carregando" continua: é informação;
 * - a chave liga/desliga tem 20 px de altura na Web; a área que responde ao toque passa a 44 px, sem mudar o desenho.
 */
export function AppWebStyles({ focus }: { focus: string }) {
  return <style>{`
    :focus-visible:not(iframe) { outline: 2px solid ${focus}; outline-offset: 2px; }
    input[role="switch"] { top: -12px !important; height: calc(100% + 24px) !important; left: -2px !important; width: calc(100% + 4px) !important; }
    @media (prefers-reduced-motion: reduce) {
      *:not([role="progressbar"] *), *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
    }
  `}</style>;
}
