import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, space } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { checkForUpdate, reloadPage, type UpdateCheck } from "@/src/core/utils/appUpdate";

/** Confere ao voltar para a aba e a cada meia hora com ela visível; nunca mais de uma vez a cada 5 minutos. */
export const UPDATE_CHECK_EVERY = 30 * 60 * 1000;
export const UPDATE_CHECK_GAP = 5 * 60 * 1000;

/**
 * "Nova versão disponível" no site (plano Bitlab, Onda 3, C2; 14/12/2026). Só avisa: recarregar é sempre da pessoa, nunca sozinho.
 * No leitor (`paused`) não aparece nem confere; ao sair dele, confere. "Depois" vale para aquela versão; a seguinte avisa de novo.
 */
export function AppUpdateBanner({ paused, check = checkForUpdate, reload = reloadPage, now = Date.now }: {
  paused: boolean; check?: () => Promise<UpdateCheck>; reload?: () => void; now?: () => number;
}) {
  const { palette } = useAppTheme();
  const [available, setAvailable] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  // A página acabou de abrir: a primeira conferência espera o intervalo.
  const last = useRef<number | null>(null);
  if (last.current === null) last.current = now();

  useEffect(() => {
    if (paused || typeof document === "undefined") return;
    let live = true;
    const run = () => {
      if (document.visibilityState !== "visible" || now() - (last.current ?? 0) < UPDATE_CHECK_GAP) return;
      last.current = now();
      void check().then(result => { if (live && result.state !== "unknown") setAvailable(result.state === "available" ? result.entry : null); });
    };
    run();
    document.addEventListener("visibilitychange", run);
    const timer = setInterval(run, UPDATE_CHECK_EVERY);
    return () => { live = false; document.removeEventListener("visibilitychange", run); clearInterval(timer); };
  }, [paused, check, now]);

  if (paused || !available || available === dismissed) return null;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
      <AppText variant="bodySmall" style={styles.text}>Nova versão do Aldus disponível. Se estiver escrevendo algo, salve antes de recarregar.</AppText>
      <View style={styles.actions}>
        <Button label="Recarregar" onPress={reload} />
        <Button label="Depois" variant="ghost" accessibilityLabel="Recarregar depois" onPress={() => setDismissed(available)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1 },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 220 },
  actions: { flexDirection: "row", gap: space.sm },
});
