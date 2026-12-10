import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { localDayKey, startOfNextLocalDay } from "@/src/domain/study/todayQueue";

/**
 * O "agora" de uma tela que conta por dia (auditoria 08/12/2026, B39). Fica parado durante o dia (a tela não recalcula a cada
 * segundo) e muda na virada da meia-noite: por um timer até o começo do dia seguinte e, no Android, ao voltar ao app, que pode
 * ter ficado em segundo plano com o timer parado.
 */
export function useLocalDayNow(clock: () => number = Date.now): number {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const refresh = () => setNow(previous => localDayKey(previous) === localDayKey(clock()) ? previous : clock());
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const current = clock();
      timer = setTimeout(() => { refresh(); schedule(); }, Math.max(1_000, startOfNextLocalDay(current) - current + 1_000));
    };
    schedule();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
    return () => { if (timer) clearTimeout(timer); subscription.remove(); };
  }, [clock]);
  return now;
}
