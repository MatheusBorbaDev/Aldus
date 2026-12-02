import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import { supabase } from "@/src/data/remote/supabase";
import { DEFAULT_PUBLIC_SETTINGS, installedBuild, PublicNotice, publicNotices, PublicSettings, readPublicSettings } from "@/src/domain/settings/publicSettings";

/** Cópia da última resposta, para valer sem internet, e o último aviso de política fechado neste aparelho. */
export const PUBLIC_SETTINGS_KEY = "@aldus/public-settings.v1";
export const DISMISSED_POLICY_KEY = "@aldus/dismissed-policy-notice.v1";
/** Ao voltar para o app, no máximo uma consulta por minuto. */
const REFRESH_MS = 60_000;

interface PublicSettingsValue { settings: PublicSettings; notices: PublicNotice[]; dismissPolicy: () => void }
const PublicSettingsContext = createContext<PublicSettingsValue>({ settings: DEFAULT_PUBLIC_SETTINGS, notices: [], dismissPolicy: () => undefined });

/** Configurações do painel que valem no app (02/12/2026). Lidas ao abrir e ao voltar para o app; nada da pessoa é enviado. */
export function PublicSettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const fetched = useRef(false), lastFetch = useRef(0);

  const refresh = useCallback(async () => {
    if (!supabase || Date.now() - lastFetch.current < REFRESH_MS) return;
    lastFetch.current = Date.now();
    const { data, error } = await supabase.rpc("aldus_public_settings").then(result => result, () => ({ data: null, error: true }));
    const next = error ? null : readPublicSettings(data);
    // Sem resposta, fica a última que valeu (ou o padrão): um erro de rede nunca esconde a Comunidade nem tira um aviso.
    if (!next) { lastFetch.current = 0; return; }
    fetched.current = true;
    setSettings(next);
    AsyncStorage.setItem(PUBLIC_SETTINGS_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.multiGet([PUBLIC_SETTINGS_KEY, DISMISSED_POLICY_KEY]).then(([[, cached], [, closed]]) => {
      if (!active) return;
      setDismissed(closed);
      // A cópia guardada só entra se o servidor ainda não respondeu.
      if (cached && !fetched.current) { try { const stored = readPublicSettings(JSON.parse(cached)); if (stored) setSettings(stored); } catch { /* cópia estragada: fica o padrão */ } }
    }).catch(() => undefined);
    void refresh();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active = false; subscription.remove(); };
  }, [refresh]);

  const dismissPolicy = useCallback(() => {
    setDismissed(settings.policyNotice);
    AsyncStorage.setItem(DISMISSED_POLICY_KEY, settings.policyNotice).catch(() => undefined);
  }, [settings.policyNotice]);

  const value = useMemo(() => ({
    settings,
    notices: publicNotices(settings, installedBuild(Platform.OS, Constants.nativeBuildVersion), dismissed),
    dismissPolicy,
  }), [settings, dismissed, dismissPolicy]);
  return <PublicSettingsContext.Provider value={value}>{children}</PublicSettingsContext.Provider>;
}

export const usePublicSettings = () => useContext(PublicSettingsContext);
