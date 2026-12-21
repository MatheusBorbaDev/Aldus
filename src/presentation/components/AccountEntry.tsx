/**
 * Where a signed-in person goes: login, profile completion, unavailable/disabled account, or the library. The Android entry (`app/index.tsx`)
 * and, on the site, `/auth/continue` render it; on the site `/` is the public landing (25/11/2026: Google login returned to the landing).
 */
import { Redirect } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { BlockedAccount } from "@/src/presentation/components/BlockedAccount";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { afterLoginRoute } from "@/src/presentation/services/afterLogin";

export function AccountEntry() {
  const { loading, session, profile, error, refreshProfile, signOut } = useAuth();
  const { palette } = useAppTheme();
  if (loading) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={palette.accent} /></View>;
  if (!session) return <Redirect href={"/auth/login" as never} />;
  if (error || !profile) return <UnavailableAccount message={error ?? "Não foi possível carregar seu perfil."} refreshProfile={refreshProfile} signOut={signOut} />;
  if (profile.account_status === "disabled") return <BlockedAccount key={session.user.id} refreshProfile={refreshProfile} signOut={signOut} />;
  if (!profile.username) return <Redirect href={"/auth/complete-profile" as never} />;
  // Uma tela que pediu para voltar depois do login (B31) vem antes da Biblioteca; ela mesma consome o pedido ao abrir.
  return <Redirect href={(afterLoginRoute() ?? "/library") as never} />;
}

/**
 * Perfil que não carregou (auditoria 08/12/2026, B36): "Tentar novamente" e "Sair" são botões para o leitor de tela, e uma falha
 * ao sair ou ao recarregar é dita, em vez de o toque não fazer nada.
 */
function UnavailableAccount({ message, refreshProfile, signOut }: { message: string; refreshProfile: () => Promise<unknown>; signOut: () => Promise<unknown> }) {
  const { palette } = useAppTheme();
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true); setFailure(null);
    try { await work(); } catch { setFailure(failed); } finally { setBusy(false); }
  };
  const action = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress}
    style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: palette.accent }}>{label}</Text></Pressable>;
  return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16, backgroundColor: palette.background }}>
    <Text accessibilityRole="header" style={{ ...typography.heading, color: palette.text, fontWeight: "700" }}>Conta indisponível</Text>
    <Text style={{ color: palette.secondaryText }}>{message}</Text>
    {action("Tentar novamente", () => void run(refreshProfile, "Não foi possível recarregar o perfil. Confira a conexão e tente de novo."))}
    {action("Sair", () => void run(signOut, "Não foi possível sair agora. Confira a conexão e tente de novo."))}
    {failure ? <Text accessibilityRole="alert" style={{ color: palette.text }}>{failure}</Text> : null}
  </View>;
}
