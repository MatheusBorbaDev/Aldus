// Diagnóstico (Bitlab B5), parte do navegador: o que o próprio navegador informa. Falha ou ausência vira null ("indisponível").
import type { PermissionState } from "@/src/domain/support/diagnosticReport";

export interface DeviceDiagnostics {
  platform: string; osVersion: string | null; browser: string | null; online: boolean | null;
  freeBytes: number | null; usedBytes: number | null; quotaBytes: number | null; notifications: PermissionState | null;
}

export function browserName(agent: string): string | null {
  const pick = (re: RegExp, name: string) => { const m = agent.match(re); return m ? `${name} ${m[1]}` : null; };
  return pick(/Edg\/(\d+)/, "Edge") ?? pick(/OPR\/(\d+)/, "Opera") ?? pick(/Firefox\/(\d+)/, "Firefox")
    ?? pick(/Chrome\/(\d+)/, "Chrome") ?? (/Safari\//.test(agent) ? pick(/Version\/(\d+)/, "Safari") : null);
}

export function systemName(agent: string): string | null {
  const android = agent.match(/Android (\d+(?:\.\d+)?)/); if (android) return `Android ${android[1]}`;
  if (/iPhone|iPad|iPod/.test(agent)) return "iOS";
  if (/Windows/.test(agent)) return "Windows";
  if (/Mac OS X|Macintosh/.test(agent)) return "macOS";
  if (/CrOS/.test(agent)) return "ChromeOS";
  if (/Linux/.test(agent)) return "Linux";
  return null;
}

export async function collectDeviceDiagnostics(): Promise<DeviceDiagnostics> {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const agent = nav?.userAgent ?? "";
  let usedBytes: number | null = null, quotaBytes: number | null = null;
  try {
    const estimate = await nav?.storage?.estimate?.();
    usedBytes = typeof estimate?.usage === "number" ? estimate.usage : null;
    quotaBytes = typeof estimate?.quota === "number" ? estimate.quota : null;
  } catch { /* indisponível */ }
  const permission = typeof Notification !== "undefined" ? Notification.permission : null;
  return {
    platform: "web", osVersion: systemName(agent), browser: browserName(agent),
    online: typeof nav?.onLine === "boolean" ? nav.onLine : null,
    freeBytes: usedBytes !== null && quotaBytes !== null ? Math.max(0, quotaBytes - usedBytes) : null, usedBytes, quotaBytes,
    notifications: permission === "granted" ? "granted" : permission === "denied" ? "denied" : permission === "default" ? "undetermined" : "unsupported",
  };
}
