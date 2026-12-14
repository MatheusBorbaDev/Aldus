import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { screenTipsStore, tipsKey } from "@/src/data/local/ScreenTipsStore";
import { SCREEN_TIPS, TipScreen } from "@/src/help/screenTips";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useScreenHelp } from "@/src/presentation/contexts/ScreenHelpContext";
import { AppText, Button, IconName, radius, space } from "@/src/ui";

export interface Tip { icon?: IconName; title: string; body: string }

/**
 * Cartão de dicas: não bloqueia a tela, uma dica de cada vez, some ao dispensar e volta por Ajustes ("Mostrar as dicas de novo").
 * Se a leitura da preferência falhar, não aparece.
 */
export function TipsCard({ storageKey, name, tips, skip, skipLabel, onHelp }: { storageKey: string; name: string; tips: readonly Tip[]; skip: string; skipLabel: string; onHelp?: () => void }) {
  const { palette } = useAppTheme();
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    let active = true;
    const check = () => { void screenTipsStore.pending(storageKey).then(pending => { if (active && pending) { setStep(0); setVisible(true); } }); };
    check();
    const stop = screenTipsStore.subscribe(check);
    return () => { active = false; stop(); };
  }, [storageKey]);
  if (!visible) return null;
  const dismiss = () => { setVisible(false); void screenTipsStore.dismiss(storageKey); };
  const current = tips[step], last = step === tips.length - 1;
  return (
    <View accessibilityLabel={name} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={styles.head}>
        <AppText variant="overline" tone="accent">{name} · {step + 1} de {tips.length}</AppText>
        <View style={styles.dots}>
          {tips.map((_, index) => <View key={index} style={[styles.dot, { backgroundColor: index === step ? palette.accent : palette.separator }]} />)}
        </View>
      </View>
      <View style={styles.body}>
        <View style={[styles.icon, { backgroundColor: palette.accentSoft }]}><Ionicons name={current.icon ?? "bulb-outline"} size={22} color={palette.accent} /></View>
        <View accessibilityLiveRegion="polite" style={styles.text}>
          <AppText variant="heading">{current.title}</AppText>
          <AppText variant="bodySmall" tone="secondary">{current.body}</AppText>
        </View>
      </View>
      <View style={styles.actions}>
        {onHelp ? <Button label="Abrir a ajuda" variant="ghost" accessibilityLabel="Abrir a ajuda desta tela" onPress={onHelp} /> : null}
        {last ? null : <Button label={skip} variant="ghost" accessibilityLabel={skipLabel} onPress={dismiss} />}
        {step > 0 ? <Button label="Voltar" variant="ghost" onPress={() => setStep(step - 1)} /> : null}
        <Button label={last ? "Entendi" : "Próximo"} variant="primary" onPress={() => last ? dismiss() : setStep(step + 1)} />
      </View>
    </View>
  );
}

/** As três dicas de uma tela (C4 do plano Bitlab, 14/12/2026), com a ajuda dela a um toque. */
export function ScreenTips({ screen }: { screen: TipScreen }) {
  const help = useScreenHelp();
  return <TipsCard storageKey={tipsKey(screen)} name="Dicas" tips={SCREEN_TIPS[screen]} skip="Dispensar" skipLabel="Dispensar as dicas desta tela" onHelp={help.available ? () => help.open(screen) : undefined} />;
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: space.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: space.sm },
});
