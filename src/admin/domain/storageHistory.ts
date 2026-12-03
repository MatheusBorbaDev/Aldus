/**
 * Histórico do armazenamento (03/12/2026). Um retrato por dia, gravado quando o painel é consultado; dia sem consulta fica sem medida e
 * nada antes do primeiro dia existe. `storageBytes` é null quando algum arquivo ainda está com tamanho em verificação (como no painel).
 */
export interface StorageDay { day: string; storageBytes: number | null; objects: number; books: number }
export interface StorageHistory { today: string; firstDay: string | null; days: StorageDay[] }

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function parseStorageHistory(raw: unknown): StorageHistory | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (value.version !== 1 || !isDay(value.today) || !(value.firstDay === null || isDay(value.firstDay)) || !Array.isArray(value.days)) return null;
  const days: StorageDay[] = [];
  for (const item of value.days as unknown[]) {
    const day = item as Record<string, unknown> | null;
    if (!day || !isDay(day.day) || !(day.storageBytes === null || count(day.storageBytes)) || !count(day.objects) || !count(day.books)) return null;
    days.push({ day: day.day, storageBytes: day.storageBytes as number | null, objects: day.objects as number, books: day.books as number });
  }
  days.sort((a, b) => a.day.localeCompare(b.day));
  return { today: value.today, firstDay: value.firstDay as string | null, days };
}

/** Variação entre o primeiro e o último dia medidos (só se os dois têm tamanho conhecido); null quando não dá para comparar. */
export function storageGrowth(history: StorageHistory): { bytes: number; from: string; to: string } | null {
  const known = history.days.filter(day => day.storageBytes !== null);
  if (known.length < 2) return null;
  const first = known[0], last = known[known.length - 1];
  return { bytes: (last.storageBytes as number) - (first.storageBytes as number), from: first.day, to: last.day };
}
