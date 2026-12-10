import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { addPaceSample, bookTimeLeftLabel, PageTurn, paceSample } from "@/src/domain/reader/readingPace";

/** Ritmo (segundos por página, últimas amostras). Prefixo legado `@kindle/` preservado. */
export const READING_PACE_KEY = "@kindle/reading-pace.v1";

/**
 * Chave do ritmo de uma conta (auditoria 08/12/2026, B19): antes era uma só por aparelho, e a conta B via e compartilhava o ritmo da
 * conta A. A chave antiga, sem dono, fica no aparelho e não é lida: não há como saber de qual conta ela era; o ritmo recomeça.
 * Sem conta, `null`: não há ritmo nem gravação.
 */
export function readingPaceKey(userId: string | null | undefined): string | null {
  return userId ? `${READING_PACE_KEY}:${encodeURIComponent(userId)}` : null;
}

/**
 * Ritmo por página e tempo para terminar o livro (onda B4; até 23/11/2026 era o tempo no capítulo, que dependia da divisão de
 * capítulos do livro). Mede o ritmo nas viradas de página para a frente enquanto o livro está aberto e
 * guarda as amostras neste aparelho. Não muda posição, documento nem progresso; só produz um rótulo (ou null).
 */
export function useReadingTimeLeft({ enabled, page, totalPages, userId }: { enabled: boolean; page: number; totalPages: number; userId: string | null }): string | null {
  const key = readingPaceKey(userId);
  // As amostras levam a chave da conta: as de uma conta nunca são gravadas nem mostradas na outra.
  const [state, setState] = useState<{ key: string | null; samples: number[] }>({ key, samples: [] });
  const samples = state.key === key ? state.samples : [];
  const loaded = useRef<string | null>(null);
  const lastTurn = useRef<PageTurn | null>(null);
  useEffect(() => {
    let active = true;
    loaded.current = null;
    setState({ key, samples: [] });
    if (!key) return;
    void Promise.resolve().then(() => AsyncStorage.getItem(key)).then(raw => {
      if (!active) return;
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setState(current => current.key === key ? { key, samples: [...parsed.filter((value: unknown) => typeof value === "number"), ...current.samples].slice(-30) } : current);
    }).catch(() => undefined).finally(() => { if (active) loaded.current = key; });
    return () => { active = false; };
  }, [key]);
  useEffect(() => {
    if (!enabled || page < 1) { lastTurn.current = null; return; }
    const turn = { page, at: Date.now() };
    const sample = paceSample(lastTurn.current, turn);
    lastTurn.current = turn;
    if (sample === null || !key) return;
    setState(current => {
      if (current.key !== key) return current;
      const next = addPaceSample(current.samples, sample);
      // Preferência de conveniência: se a gravação falhar, a estimativa só recomeça do zero no próximo livro aberto.
      if (loaded.current === key) void Promise.resolve().then(() => AsyncStorage.setItem(key, JSON.stringify(next))).catch(() => undefined);
      return { key, samples: next };
    });
  }, [enabled, page, key]);
  return useMemo(() => enabled ? bookTimeLeftLabel(samples, page, totalPages) : null, [enabled, samples, page, totalPages]);
}
