import { useCallback, useEffect, useRef } from "react";
import { Platform } from "react-native";
import { ReaderKey, ReaderShortcut, readerShortcut, ReaderShortcutContext } from "@/src/domain/reader/readerShortcuts";

interface Options {
  /** PC, livro aberto e nenhuma janela por cima (elas cuidam das próprias teclas). */
  enabled: boolean;
  context: ReaderShortcutContext;
  run: (shortcut: ReaderShortcut) => void;
}

/** Digitar, mexer numa barra e usar uma janela têm prioridade; num botão, Espaço aperta o botão. */
export function acceptsReaderKey(target: EventTarget | null, key: string): boolean {
  const element = target && typeof (target as Element).closest === "function" ? target as Element : null;
  if (!element) return true;
  if (element.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [aria-modal='true']")) return false;
  if (key !== "Escape" && element.closest("[role='slider']")) return false;
  return key !== " " || !element.closest("button, a, [role='button'], [role='tab'], [role='switch'], [role='radio'], [role='link']");
}

/**
 * Teclado do leitor no PC (30/11/2026). As teclas chegam da página e do documento do livro (que fica num iframe e, depois de um
 * clique, recebe o foco): as duas passam por aqui e pela mesma tabela.
 */
export function useReaderShortcuts({ enabled, context, run }: Options): (key: ReaderKey) => boolean {
  const latest = useRef({ enabled, context, run });
  latest.current = { enabled, context, run };
  const handle = useCallback((key: ReaderKey) => {
    const now = latest.current;
    const shortcut = now.enabled ? readerShortcut(key, now.context) : null;
    if (!shortcut) return false;
    now.run(shortcut);
    return true;
  }, []);
  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !acceptsReaderKey(event.target, event.key)) return;
      if (handle({ key: event.key, shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey, repeat: event.repeat })) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, handle]);
  return handle;
}

/** Com os menus escondidos, o Tab ainda chega neles: quem chega pelo teclado precisa vê-los. Ao esconder, o foco sai dos menus. */
export function useReaderMenuFocus(enabled: boolean, visible: boolean, show: () => void): void {
  const latest = useRef({ visible, show });
  latest.current = { visible, show };
  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof document === "undefined") return;
    const inMenus = (target: EventTarget | null) => !!(target as Element | null)?.closest?.("[data-testid='reader-menus']");
    const onFocus = (event: FocusEvent) => { if (!latest.current.visible && inMenus(event.target)) latest.current.show(); };
    document.addEventListener("focusin", onFocus);
    if (!visible && inMenus(document.activeElement)) (document.activeElement as HTMLElement).blur();
    return () => document.removeEventListener("focusin", onFocus);
  }, [enabled, visible]);
}
