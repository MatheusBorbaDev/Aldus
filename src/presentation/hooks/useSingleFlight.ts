import { useCallback, useRef } from "react";

/**
 * Trava de toque duplo (auditoria 08/12/2026, M30): enquanto o trabalho de um toque não termina, outro toque é ignorado. A trava fica
 * numa ref e vale entre renderizações, o que um `disabled={busy}` sozinho não garante: o segundo toque pode chegar antes de a tela
 * redesenhar. Erro também solta a trava.
 */
export function useSingleFlight(): <T>(work: () => Promise<T>) => Promise<T | undefined> {
  const running = useRef(false);
  return useCallback(async function once<T>(work: () => Promise<T>): Promise<T | undefined> {
    if (running.current) return undefined;
    running.current = true;
    try { return await work(); } finally { running.current = false; }
  }, []);
}
