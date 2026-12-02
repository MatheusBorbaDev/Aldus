/**
 * Tema do aplicativo na conta (pedido do dono em 02/12/2026): a paleta e o modo escolhidos valem em qualquer aparelho em que a pessoa entrar.
 * Fica nos dados da própria conta (`user_metadata`), só com estes três campos. Vale a escolha mais recente; a de uma conta nunca vai para outra.
 */
import { AppPaletteName, AppThemeMode, isAppPaletteName } from "@/src/theme/tokens";

export const ACCOUNT_THEME_FIELD = "aldus_app_theme";

export interface ThemeChoice { palette: AppPaletteName; mode: AppThemeMode; at: number }
/** A escolha feita neste aparelho e a conta que estava aberta (null: sem conta). */
export interface LocalThemeChoice extends ThemeChoice { owner: string | null }

const isMode = (value: unknown): value is AppThemeMode => value === "light" || value === "dark" || value === "system";
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** O tema guardado na conta, ou null quando não há um válido. */
export function readAccountTheme(metadata: unknown): ThemeChoice | null {
  const value = (metadata as Record<string, unknown> | null | undefined)?.[ACCOUNT_THEME_FIELD] as Record<string, unknown> | undefined;
  if (!value || typeof value !== "object") return null;
  return isAppPaletteName(value.palette) && isMode(value.mode) && isTime(value.at) ? { palette: value.palette, mode: value.mode, at: value.at } : null;
}

/** A escolha guardada no aparelho, ou null. */
export function readLocalChoice(raw: string | null): LocalThemeChoice | null {
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (!value || !isAppPaletteName(value.palette) || !isMode(value.mode) || !isTime(value.at)) return null;
    return { palette: value.palette, mode: value.mode, at: value.at, owner: typeof value.owner === "string" ? value.owner : null };
  } catch {
    return null;
  }
}

/**
 * Ao entrar numa conta ou ao escolher um tema: `apply` traz o tema da conta para o aparelho; `save` leva a escolha do aparelho para a conta.
 * A escolha feita com outra conta aberta nunca é salva nesta. Feita sem conta, ela vale para a primeira que entrar, se for mais nova.
 */
export function syncTheme(local: LocalThemeChoice | null, account: ThemeChoice | null, userId: string): "apply" | "save" | "none" {
  const mine = !!local && (local.owner === null || local.owner === userId);
  if (account && (!mine || account.at >= local!.at)) return same(local, account) ? "none" : "apply";
  return mine && (!account || local!.at > account.at) ? "save" : "none";
}

const same = (local: ThemeChoice | null, account: ThemeChoice) => !!local && local.palette === account.palette && local.mode === account.mode && local.at === account.at;
