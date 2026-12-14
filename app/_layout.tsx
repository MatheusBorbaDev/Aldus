import { router, Stack, useSegments, type ErrorBoundaryProps } from "expo-router";
import { ErrorScreen } from "@/src/ui/ErrorScreen";
import Head from "expo-router/head";
import { useEffect, useMemo, useState } from "react";
import { AppState, DimensionValue, Linking, Platform, StatusBar, StyleSheet, useWindowDimensions, View } from "react-native";
import { addNetworkStateListener } from 'expo-network';
import { appDependencies } from '@/src/presentation/services/dependencies';
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ReaderSettingsProvider } from "@/src/presentation/contexts/ReaderSettingsContext";
import { AppThemeProvider, useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { AccountThemeSync } from "@/src/presentation/components/AccountThemeSync";
import { AuthProvider, useAuth } from "@/src/presentation/contexts/AuthContext";
import { PublicSettingsProvider, usePublicSettings } from "@/src/presentation/contexts/PublicSettingsContext";
import { CommandPaletteProvider, defaultCommandPaletteDependencies } from "@/src/presentation/components/CommandPalette";
import { paletteRecentsStore } from "@/src/data/local/PaletteRecentsStore";
import { pinnedPlacesStore } from "@/src/data/local/PinnedPlacesStore";
import { placeForRoute } from "@/src/domain/navigation/workspacePlaces";
import { NoticeCenterProvider } from "@/src/presentation/components/NoticeCenter";
import { noticeStore } from "@/src/data/local/NoticeStore";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { todayPlan } from "@/src/domain/study/todayQueue";
import { ScreenHelpProvider } from "@/src/presentation/components/HelpPanel";
import { helpKeyForRoute } from "@/src/help/screenHelp";
import { adminRepository } from "@/src/admin/data/AdminRepository";
import { SCHOOL_CLASSES_ENABLED, SCHOOLS_ENABLED } from "@/src/domain/schools/schoolsFeature";
import { authDiagnostic, correlatedAuthDiagnostic } from "@/src/utils/authDiagnostics";
import { useReviewReminderNavigation } from "@/src/presentation/hooks/useReviewReminderNavigation";
import { releaseReviewReminder } from "@/src/presentation/services/reviewReminder";
import { AppLoadingScreen } from "@/src/presentation/components/AppLoadingScreen";
import { opensWithoutQuote } from "@/src/presentation/services/publicWebRoutes";
import { ReleaseNotesModal } from "@/src/presentation/components/ReleaseNotesModal";
import { nativeAuthCallbacks } from '@/src/data/remote/nativeAuthCallback';
import { startWebPeriodicSync } from "@/src/presentation/services/webPeriodicSync";
import { AppWebStyles } from "@/src/presentation/components/AppWebStyles";
import { AppUpdateBanner } from "@/src/presentation/components/AppUpdateBanner";
import { useFormFactor } from "@/src/presentation/layout/useFormFactor";

/**
 * Fronteira de erro da raiz (BUG 14): uma exceção de renderização em qualquer tela mostra uma
 * tela de recuperação em vez de derrubar o app. Fica fora dos providers, por isso ErrorScreen
 * não depende de tema/Auth. Não registra nem envia o erro; o detalhe só aparece em desenvolvimento.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ErrorScreen
      detail={__DEV__ ? error.message : undefined}
      onRetry={() => { void retry(); }}
      onHome={() => { router.replace("/library"); void retry(); }}
    />
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(Ionicons.font);
  useEffect(() => {
    if (Platform.OS !== 'web') return nativeAuthCallbacks.start(Linking);
  }, []);

  if (!fontsLoaded && !fontError) {
    return <AppLoadingScreen />;
  }

  return (
    <>
      <Head><title>Aldus Reader</title></Head>
      <AppThemeProvider>
        <SafeAreaProvider>
          <AuthProvider>
            <AccountThemeSync />
            <PublicSettingsProvider>
              <ReaderSettingsProvider>
                <AppShell />
              </ReaderSettingsProvider>
            </PublicSettingsProvider>
          </AuthProvider>
        </SafeAreaProvider>
      </AppThemeProvider>
    </>
  );
}

function AppShell() {
  const segments = useSegments();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { palette, resolvedTheme } = useAppTheme();
  const { loading, session, profile } = useAuth();
  const publicLanding = Platform.OS === 'web' && (!segments.length || String(segments[0]) === 'index');
  const publicDocument = opensWithoutQuote(Platform.OS, segments.length ? String(segments[0]) : undefined);
  // Preserve the tested Reader viewport on tablets and narrow windows; other task screens own their responsive width.
  // 25/11/2026: not on the PC, where the reader opens two pages by the window width; inside the 430 px frame that squeezed two columns.
  const formFactor = useFormFactor();
  const usePhoneFrame = Platform.OS === "web" && width > 480 && formFactor !== "desktop" && String(segments[0]) === 'reader';
  const appReady = !loading && !!session && !!profile?.username && profile.account_status === "active";
  // Lembrete tocado com o app fechado (auditoria 08/12/2026, M33): o Estudo abre só com a conta pronta e a primeira tela já aberta.
  useReviewReminderNavigation(appReady && segments.length > 0);
  // Lembrete é da conta (auditoria 08/12/2026, B42): com a sessão já resolvida, sair ou trocar de conta cancela o lembrete da anterior.
  const reminderAccount = loading ? undefined : session?.user.id ?? null;
  useEffect(() => { if (reminderAccount !== undefined) void releaseReviewReminder(reminderAccount).catch(() => undefined); }, [reminderAccount]);
  // Uma vez por abertura do app: a frase de abertura espera o toque em Continuar.
  const [welcomed, setWelcomed] = useState(false);
  // Paleta de comandos (A1, 09/12/2026): fora do leitor, da abertura e das páginas públicas; Admin só com o servidor dizendo que sim.
  const { settings: publicSettings } = usePublicSettings();
  const paletteEnabled = appReady && welcomed && !publicLanding && String(segments[0]) !== "reader";
  const paletteAccess = useMemo(() => ({ community: publicSettings.communityEnabled, schools: SCHOOLS_ENABLED, classes: SCHOOLS_ENABLED && SCHOOL_CLASSES_ENABLED, android: Platform.OS === "android" }), [publicSettings.communityEnabled]);
  // Central de avisos (A3, 10/12/2026): revisões que vencem hoje contadas no aparelho, como no Estudo.
  const noticeDependencies = useMemo(() => ({
    store: noticeStore,
    reviewsDue: async (userId: string) => todayPlan(await flashcardsForUser(userId).load(), Date.now()).due.length,
    now: () => Date.now(),
  }), []);
  const paletteDependencies = useMemo(() => defaultCommandPaletteDependencies(signal => adminRepository.session(signal).then(() => true, () => false), paletteRecentsStore, pinnedPlacesStore), []);
  useEffect(()=>{
    if(!appReady||publicLanding)return;
    const sync=appDependencies.librarySync;sync.start();
    const foreground=AppState.addEventListener('change',state=>{if(state==='active')sync.schedule(0);});
    const network=addNetworkStateListener(state=>{if(state.isConnected && state.isInternetReachable!==false)sync.schedule();});
    // Web: com o site aberto e visível, busca mudanças a cada 90 s (ex.: leitura feita no celular).
    const stopPeriodic=Platform.OS==='web'?startWebPeriodicSync(()=>sync.schedule(0)):()=>undefined;
    return()=>{foreground.remove();network.remove();stopPeriodic();sync.stop();};
  },[appReady,publicLanding,session?.user.id]);
  useEffect(() => {
    authDiagnostic("AUTH_GUARD_DECISION", { operationId: correlatedAuthDiagnostic(session?.user.id), correlation: "candidate", guard: "shell", decision: appReady ? "allowed" : "blocked",
      uuid: session?.user.id, session: !!session, profile: !!profile, username: !!profile?.username, accountStatus: profile?.account_status, loading, appReady });
  }, [loading, session, profile, appReady]);

  return (
    <>
      {!publicLanding ? <Head><meta name="robots" content="noindex,nofollow" /></Head> : null}
      <AppWebStyles focus={palette.focus} />
      <StatusBar barStyle={resolvedTheme === "dark" ? "light-content" : "dark-content"} backgroundColor={palette.background} />
      <View style={usePhoneFrame ? [styles.webBackground, { backgroundColor: palette.background }] : [styles.fill, { backgroundColor: palette.background }]}>
        <View
          style={[
            usePhoneFrame ? styles.phoneFrame : styles.fill,
            usePhoneFrame ? {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(insets.bottom, 8),
            } : { backgroundColor: palette.background },
          ]}
        >
          {/* Versão nova do site (C2): fica acima das telas; no leitor, na abertura e na página inicial não aparece. */}
          {Platform.OS === "web" ? <AppUpdateBanner paused={publicLanding || String(segments[0]) === "reader" || (!publicDocument && !welcomed)} /> : null}
          <CommandPaletteProvider enabled={paletteEnabled} userId={appReady ? session?.user.id ?? null : null} access={paletteAccess} dependencies={paletteDependencies} place={placeForRoute(segments.map(String))}>
          <NoticeCenterProvider enabled={paletteEnabled} userId={appReady ? session?.user.id ?? null : null} routeKey={segments.join("/")} dependencies={noticeDependencies}>
          <ScreenHelpProvider enabled={paletteEnabled} routeKey={helpKeyForRoute(segments.map(String))} navigate={href => router.navigate(href as never)}>
          {loading && !publicLanding ? <AppLoadingScreen /> :
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="beta" />
              <Stack.Screen name="legal/index" />
              <Stack.Screen name="legal/privacy" />
              <Stack.Screen name="legal/terms" />
              <Stack.Screen name="legal/copyright" />
              <Stack.Screen name="legal/licenses" />
              <Stack.Screen name="legal/data" />
              <Stack.Screen name="legal/about" />
              <Stack.Screen name="legal/version" />
              <Stack.Protected guard={appReady}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="preferences" />
                <Stack.Screen name="sources/index" />
                <Stack.Screen name="sources/[sourceId]" />
                <Stack.Screen name="reader/[bookId]" />
                <Stack.Screen name="study/[deckId]" />
                <Stack.Screen name="decks/[deckId]" />
                <Stack.Screen name="battle" />
                <Stack.Screen name="vestibular" />
                <Stack.Screen name="services/[provider]" />
                <Stack.Screen name="account/index" />
                <Stack.Screen name="account/edit-profile" />
                <Stack.Screen name="account/change-password" />
                <Stack.Screen name="account/delete" />
                <Stack.Screen name="plan/index" />
                <Stack.Screen name="plan/compare" />
                <Stack.Screen name="admin/index" />
              </Stack.Protected>
            </Stack>}
          </ScreenHelpProvider>
          </NoticeCenterProvider>
          </CommandPaletteProvider>
          {/* A frase fica por cima do app já carregado até a pessoa tocar em Continuar (o app, os links e o login seguem por baixo). */}
          {!loading && !publicLanding && !publicDocument && !welcomed ? <View style={StyleSheet.absoluteFill}><AppLoadingScreen onContinue={() => setWelcomed(true)} /></View> : null}
          {appReady && !publicLanding && !loading && welcomed ? <ReleaseNotesModal /> : null}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  webBackground: {
    alignItems: "center",
    height: "100vh" as DimensionValue,
    justifyContent: "center",
  },
  phoneFrame: {
    borderRadius: 30,
    borderWidth: 1,
    elevation: 18,
    height: "90%",
    maxHeight: 900,
    maxWidth: 430,
    overflow: "hidden",
    boxShadow: "0px 12px 24px rgba(0, 0, 0, 0.35)",
    width: "100%",
  },
});
