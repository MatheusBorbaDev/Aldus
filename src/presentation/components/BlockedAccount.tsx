/**
 * O que a pessoa pausada ou banida vê (29/11/2026, escolha do dono): situação, prazo, a mensagem escrita para ela e o suporte.
 * Se o prazo acabou, o servidor libera a conta nesta consulta e o perfil é recarregado uma vez. Sem resposta do servidor, aviso genérico.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { AccountRestriction, parseAccountRestriction, restrictionText } from "@/src/domain/auth/accountRestriction";
import { supabase } from "@/src/data/remote/supabase";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { appUi } from "@/src/theme/appUi";

const SUPPORT_EMAIL = "suporte@aldusreader.com.br";

export function BlockedAccount({ refreshProfile, signOut }: { refreshProfile: () => Promise<void>; signOut: () => Promise<void> }) {
  const { palette } = useAppTheme();
  const [restriction, setRestriction] = useState<AccountRestriction | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState<string | null>(null);
  const alive = useRef(true), released = useRef(false), refresh = useRef(refreshProfile);
  refresh.current = refreshProfile;
  const check = useCallback(async (manual: boolean) => {
    setLoading(true); setError(null);
    try {
      if (!supabase) throw new Error("unavailable");
      const result = await supabase.rpc("aldus_account_restriction");
      if (result.error) throw result.error;
      const found = parseAccountRestriction(result.data);
      if (!alive.current) return;
      setRestriction(found);
      // Sem restrição: o prazo pode ter acabado agora. Recarrega uma vez sozinho; depois, só quando a pessoa pede.
      if (!found && (manual || !released.current)) { released.current = true; await refresh.current(); }
    } catch {
      if (manual && alive.current) setError("Não foi possível verificar agora. Confira a internet e tente de novo.");
    } finally { if (alive.current) setLoading(false); }
  }, []);
  useEffect(() => { alive.current = true; void check(false); return () => { alive.current = false; }; }, [check]);
  const leave = () => void signOut().catch(() => { if (alive.current) setError("Não foi possível sair. Tente de novo."); });
  const { title, detail } = restrictionText(restriction);
  return <ScrollView style={{ flex: 1, backgroundColor: palette.background }} contentContainerStyle={styles.page}>
    {loading ? <View accessibilityLabel="Verificando a situação da conta"><ActivityIndicator color={palette.accent} /></View> : <>
      <Text accessibilityRole="header" style={[appUi.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.text, { color: palette.secondaryText }]}>{detail}</Text>
      {restriction?.message ? <View style={[styles.message, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>Mensagem da equipe do Aldus</Text>
        <Text selectable style={[styles.text, { color: palette.text }]}>{restriction.message}</Text>
      </View> : null}
      <Text style={[styles.text, { color: palette.secondaryText }]}>Dúvidas ou pedido de revisão: {SUPPORT_EMAIL}</Text>
      {error ? <Text accessibilityRole="alert" style={[styles.text, { color: palette.danger }]}>{error}</Text> : null}
      <Pressable accessibilityRole="link" accessibilityLabel="Falar com o suporte" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => setError(`Escreva para ${SUPPORT_EMAIL}.`))} style={[styles.button, { backgroundColor: palette.accent, borderColor: palette.accent }]}><Text style={{ color: palette.onAccent, fontWeight: "700" }}>Falar com o suporte</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Verificar de novo" onPress={() => void check(true)} style={[styles.button, { borderColor: palette.border }]}><Text style={{ color: palette.text, fontWeight: "600" }}>Verificar de novo</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Sair" onPress={leave} style={[styles.button, { borderColor: "transparent" }]}><Text style={{ color: palette.accent, fontWeight: "600" }}>Sair</Text></Pressable>
    </>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 16, width: "100%", maxWidth: 560, alignSelf: "center" },
  text: { ...typography.body },
  message: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 6 },
  button: { minHeight: 48, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 12 },
});
