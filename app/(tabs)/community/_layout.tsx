import { Stack } from "expo-router";
import { Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { usePublicSettings } from "@/src/presentation/contexts/PublicSettingsContext";
import { CommunityProvider } from "@/src/community/presentation/CommunityProvider";

/** Um link direto para um clube ou tópico também tem a página inicial da Comunidade por baixo. */
export const unstable_settings = { initialRouteName: "index" };

/** Aba Comunidade (redesign de 30/11/2026): todas as páginas ficam dentro da aba, com a barra principal sempre visível. */
export default function CommunityLayout() {
  // Desligada no painel (02/12/2026): um link direto também cai aqui. Nada é apagado; volta como estava ao ligar de novo.
  if (!usePublicSettings().settings.communityEnabled) return <CommunityOff />;
  return <CommunityProvider><Stack screenOptions={{ headerShown: false }}>
    <Stack.Screen name="index" options={{ animation: "none" }} /><Stack.Screen name="clubs" options={{ animation: "none" }} />
    <Stack.Screen name="forums" options={{ animation: "none" }} /><Stack.Screen name="people" options={{ animation: "none" }} />
    <Stack.Screen name="new-club" /><Stack.Screen name="profile" /><Stack.Screen name="edit-profile" />
    <Stack.Screen name="reader/[username]" /><Stack.Screen name="club/[id]" /><Stack.Screen name="thread/[id]" /><Stack.Screen name="[section]" />
  </Stack></CommunityProvider>;
}

function CommunityOff() {
  const { palette } = useAppTheme(), insets = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: palette.background, paddingTop: insets.top + 32, paddingHorizontal: 24 }}>
    <Text accessibilityRole="header" style={{ ...typography.heading, color: palette.text, fontWeight: "700", marginBottom: 8 }}>Comunidade desligada</Text>
    <Text style={{ ...typography.body, color: palette.secondaryText }}>A Comunidade está desligada no momento. Seus clubes, tópicos e perfil continuam guardados e voltam quando ela for ligada de novo.</Text>
  </View>;
}
