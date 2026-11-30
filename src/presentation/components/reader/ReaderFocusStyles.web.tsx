/**
 * Foco visível no leitor do PC (30/11/2026): contorno duplo, que aparece sobre o livro claro ou escuro e sobre os menus, que têm
 * outra cor. Só no foco de teclado. O livro e as áreas grandes desenham o contorno por dentro, porque ocupam a tela toda.
 */
export function ReaderFocusStyles({ color, outside }: { color: string; outside: string }) {
  return <style>{`
    :focus-visible { outline: 3px solid ${color} !important; outline-offset: 1px !important; box-shadow: 0 0 0 6px ${outside} !important; }
    iframe:focus-visible, [data-testid="reader-document"] [role="button"]:focus-visible { outline-offset: -4px !important; box-shadow: none !important; }
  `}</style>;
}
