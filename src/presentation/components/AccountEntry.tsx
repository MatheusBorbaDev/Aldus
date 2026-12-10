/**
 * Where a signed-in person goes: login, profile completion, unavailable/disabled account, or the library. The Android entry (`app/index.tsx`)
 * and, on the site, `/auth/continue` render it; on the site `/` is the public landing (25/11/2026: Google login returned to the landing).
 */
import { Redirect } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { BlockedAccount } from "@/src/presentation/components/BlockedAccount";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { afterLoginRoute } from "@/src/presentation/services/afterLogin";

export function AccountEntry() {
  const { loading, session, profile, error, refreshProfile, signOut } = useAuth();
  const { palette } = useAppTheme();
  if (loading) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={palette.accent} /></View>;
  if (!session) return <Redirect href={"/auth/login" as never} />;
  if (error || !profile) return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16, backgroundColor: palette.background }}><Text style={{ color: palette.text, fontSize: 20, fontWeight: "700" }}>Conta indisponível</Text><Text style={{ color: palette.secondaryText }}>{error ?? "Não foi possível carregar seu perfil."}</Text><Pressable onPress={() => void refreshProfile()}><Text style={{ color: palette.accent }}>Tentar novamente</Text></Pressable><Pressable onPress={() => void signOut()}><Text style={{ color: palette.accent }}>Sair</Text></Pressable></View>;
  if (profile.account_status === "disabled") return <BlockedAccount key={session.user.id} refreshProfile={refreshProfile} signOut={signOut} />;
  if (!profile.username) return <Redirect href={"/auth/complete-profile" as never} />;
  // Uma tela que pediu para voltar depois do login (B31) vem antes da Biblioteca; ela mesma consome o pedido ao abrir.
  return <Redirect href={(afterLoginRoute() ?? "/library") as never} />;
}
