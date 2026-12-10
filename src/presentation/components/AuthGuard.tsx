import { useEffect, type PropsWithChildren } from "react";
import { Redirect } from "expo-router";
import { ActivityIndicator, Platform, View } from "react-native";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { homeAfterAuth } from "@/src/presentation/services/publicWebRoutes";
import { rememberAfterLogin } from "@/src/presentation/services/afterLogin";
import { authDiagnostic, correlatedAuthDiagnostic } from "@/src/utils/authDiagnostics";

/** `returnTo`: sem sessão, a tela pede para voltar a ela depois do login (B31, "Abrir com Aldus"). */
export function AuthGuard({ children, returnTo }: PropsWithChildren<{ returnTo?: string }>) {
  const { loading, session, profile } = useAuth();
  const { palette } = useAppTheme();
  useEffect(() => {
    const appReady = !loading && !!session && profile?.id === session.user.id && !!profile?.username && profile.account_status === "active";
    authDiagnostic("AUTH_GUARD_DECISION", { operationId: correlatedAuthDiagnostic(session?.user.id), correlation: "candidate", guard: "route", decision: appReady ? "allowed" : "blocked",
      uuid: session?.user.id, session: !!session, profile: !!profile, username: !!profile?.username, accountStatus: profile?.account_status, loading, appReady });
  }, [loading, session, profile]);
  if (loading) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: palette.background }}><ActivityIndicator color={palette.accent} /></View>;
  // Conta bloqueada vê o aviso com a situação; no site, "/" é a landing e não explicaria nada (29/11/2026).
  if (session && profile?.id === session.user.id && profile.account_status === "disabled") return <Redirect href={homeAfterAuth(Platform.OS) as never} />;
  if (!session || profile?.id !== session.user.id || !profile?.username || profile.account_status !== "active") {
    if (!session && returnTo) rememberAfterLogin(returnTo);
    return <Redirect href="/" />;
  }
  return children;
}
