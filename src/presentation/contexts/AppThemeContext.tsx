import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useColorScheme } from "react-native";
import { AppPaletteName, appPalettes, DEFAULT_APP_PALETTE, AppThemeMode, AppThemePalette, isAppPaletteName, resolveAppThemeName } from "@/src/theme/tokens";
import { latestWriteTracker } from "@/src/core/utils/latestWrite";
import { LocalThemeChoice, readLocalChoice, ThemeChoice } from "@/src/domain/theme/accountTheme";

interface AppThemeContextValue {
  mode: AppThemeMode;
  resolvedTheme: "light" | "dark";
  palette: AppThemePalette;
  setMode: (nextMode: AppThemeMode) => Promise<void>;
  /** Paleta do app: Clássico ou uma das Moderno (Azul-tinta é o padrão). Com a conta aberta, acompanha a conta (`AccountThemeSync`). */
  paletteName: AppPaletteName;
  setPaletteName: (next: AppPaletteName) => void;
  /** Mensagem quando a última gravação do tema falhou; null quando salvou. */
  saveError?: string | null;
  /** A última escolha feita de propósito neste aparelho (paleta, modo, hora e conta aberta); `undefined` enquanto carrega. */
  choice?: LocalThemeChoice | null;
  /** Conta aberta agora: a próxima escolha fica marcada com ela. */
  bindAccount?: (userId: string | null) => void;
  /** Aplica o tema que veio da conta, sem contar como uma escolha nova. */
  applyAccountTheme?: (theme: ThemeChoice, userId: string) => void;
}

const APP_THEME_STORAGE_KEY = "@kindle/appTheme";
/**
 * 25/11/2026 (dono: "o aldus tá abrindo direto no tema verde, quero que ele abra no tema original"): o padrão passa a ser o Clássico
 * claro. Antes o padrão "system" era gravado sozinho na primeira abertura; por isso "system" só vale se a pessoa o escolheu de fato
 * (marca abaixo, gravada só por escolha). Claro ou escuro escolhidos continuam valendo.
 */
export const APP_THEME_CHOSEN_KEY = "@aldus/app-theme-chosen.v1";
/** Chave nova (16/11/2026); as legadas `@kindle/*` não são reaproveitadas. */
export const APP_PALETTE_STORAGE_KEY = "@aldus/app-palette.v1";
/** 02/12/2026: a última escolha (paleta, modo, hora e conta), para o tema acompanhar a conta. */
export const APP_THEME_CHOICE_KEY = "@aldus/app-theme-choice.v1";
export const APP_THEME_SAVE_ERROR = "Não foi possível salvar o tema neste aparelho. Ele vale até você fechar o app.";
const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const resolvedSystemScheme = systemScheme === "light" || systemScheme === "dark" ? systemScheme : null;
  const [mode, setModeState] = useState<AppThemeMode>("light");
  const [ready, setReady] = useState(false);
  const [paletteName, setPaletteState] = useState<AppPaletteName>(DEFAULT_APP_PALETTE);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [paletteSaveError, setPaletteSaveError] = useState<string | null>(null);
  const trackSave = useMemo(() => latestWriteTracker(failed => setSaveError(failed ? APP_THEME_SAVE_ERROR : null)), []);
  const trackPaletteSave = useMemo(() => latestWriteTracker(failed => setPaletteSaveError(failed ? APP_THEME_SAVE_ERROR : null)), []);
  // A paleta só é gravada por escolha explícita; ler e falhar nunca grava o padrão por cima.
  const paletteTouched = useRef(false);
  // Leitura falhou: o padrão não sobrescreve o tema salvo; só uma escolha do usuário grava (onda 5).
  const skipUnchangedSave = useRef(false);
  const [choice, setChoice] = useState<LocalThemeChoice | null | undefined>(undefined);
  const account = useRef<string | null>(null);
  // Os valores atuais, para a escolha guardar a paleta e o modo juntos mesmo com dois toques seguidos.
  const current = useRef({ mode: "light" as AppThemeMode, palette: DEFAULT_APP_PALETTE as AppPaletteName });
  current.current = { mode, palette: paletteName };
  const remember = (next: LocalThemeChoice) => {
    setChoice(next);
    void AsyncStorage.setItem(APP_THEME_CHOICE_KEY, JSON.stringify(next)).catch(() => undefined);
  };

  useEffect(() => {
    let disposed = false;
    void Promise.all([AsyncStorage.getItem(APP_THEME_STORAGE_KEY), AsyncStorage.getItem(APP_THEME_CHOSEN_KEY).catch(() => null)]).then(([stored, chosen]) => {
      if (disposed) return;
      if (stored === "light" || stored === "dark" || (stored === "system" && chosen === "1")) {
        setModeState(stored);
      }
      setReady(true);
    }).catch(() => {
      if (!disposed) { skipUnchangedSave.current = true; setReady(true); }
    });

    void AsyncStorage.getItem(APP_PALETTE_STORAGE_KEY).then((stored) => {
      if (!disposed && !paletteTouched.current && isAppPaletteName(stored)) setPaletteState(stored);
    }).catch(() => undefined);

    void AsyncStorage.getItem(APP_THEME_CHOICE_KEY).catch(() => null).then((stored) => {
      if (!disposed) setChoice(previous => previous === undefined ? readLocalChoice(stored) : previous);
    });

    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (skipUnchangedSave.current) { skipUnchangedSave.current = false; return; }
    trackSave(AsyncStorage.setItem(APP_THEME_STORAGE_KEY, mode));
  }, [mode, ready, trackSave]);

  const resolvedTheme = useMemo(() => resolveAppThemeName(mode, resolvedSystemScheme), [mode, resolvedSystemScheme]);
  const palette = useMemo(() => appPalettes[paletteName][resolvedTheme], [paletteName, resolvedTheme]);

  const value = useMemo<AppThemeContextValue>(() => ({
    mode,
    resolvedTheme,
    palette,
    setMode: async (nextMode: AppThemeMode) => {
      setModeState(nextMode);
      void AsyncStorage.setItem(APP_THEME_CHOSEN_KEY, "1").catch(() => undefined);
      remember({ palette: current.current.palette, mode: nextMode, at: Date.now(), owner: account.current });
      current.current = { ...current.current, mode: nextMode };
    },
    paletteName,
    setPaletteName: (next: AppPaletteName) => {
      if (!isAppPaletteName(next)) return;
      paletteTouched.current = true;
      setPaletteState(next);
      trackPaletteSave(AsyncStorage.setItem(APP_PALETTE_STORAGE_KEY, next));
      remember({ palette: next, mode: current.current.mode, at: Date.now(), owner: account.current });
      current.current = { ...current.current, palette: next };
    },
    saveError: saveError ?? paletteSaveError,
    choice,
    bindAccount: (userId: string | null) => { account.current = userId; },
    applyAccountTheme: (theme: ThemeChoice, userId: string) => {
      paletteTouched.current = true;
      setPaletteState(theme.palette);
      setModeState(theme.mode);
      current.current = { palette: theme.palette, mode: theme.mode };
      trackPaletteSave(AsyncStorage.setItem(APP_PALETTE_STORAGE_KEY, theme.palette));
      void AsyncStorage.setItem(APP_THEME_CHOSEN_KEY, "1").catch(() => undefined);
      remember({ ...theme, owner: userId });
    },
  }), [choice, mode, palette, paletteName, paletteSaveError, resolvedTheme, saveError, trackPaletteSave]);

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme() {
  const value = useContext(AppThemeContext);
  if (!value) throw new Error("useAppTheme must be used within AppThemeProvider");
  return value;
}

/** Cores do tema do app ou null fora do provedor: avisos do visualizador de PDF caem nas cores claras próprias. */
export function useOptionalAppPalette(): AppThemePalette | null {
  return useContext(AppThemeContext)?.palette ?? null;
}

/** Paleta do app ou null fora do provedor (o Reader usa para o destaque dos controles). */
export function useAppPaletteName(): AppPaletteName | null {
  return useContext(AppThemeContext)?.paletteName ?? null;
}

/** Tema resolvido do app ou null fora do provedor (o Reader usa para o tema "Automático" sem exigir o provedor). */
export function useResolvedAppTheme(): "light" | "dark" | null {
  return useContext(AppThemeContext)?.resolvedTheme ?? null;
}

/**
 * 19/12/2026 (item 2 do levantamento de 18/12): as telas de entrar e de conta usam as cores da marca (paleta Clássico: verde-tinta,
 * creme e terracota) no claro ou no escuro escolhido, qualquer que seja a paleta do app. Só troca as cores lidas aqui dentro;
 * não grava nada e não muda a escolha da pessoa. Fora do provedor, devolve os filhos como estão.
 */
export function BrandPaletteScope({ children }: PropsWithChildren) {
  const value = useContext(AppThemeContext);
  const scoped = useMemo(() => value ? { ...value, palette: appPalettes.classic[value.resolvedTheme] } : null, [value]);
  if (!scoped) return <>{children}</>;
  return <AppThemeContext.Provider value={scoped}>{children}</AppThemeContext.Provider>;
}
