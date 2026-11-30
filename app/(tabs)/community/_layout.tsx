import { Stack } from "expo-router";
import { CommunityProvider } from "@/src/community/presentation/CommunityProvider";

/** Um link direto para um clube ou tópico também tem a página inicial da Comunidade por baixo. */
export const unstable_settings = { initialRouteName: "index" };

/** Aba Comunidade (redesign de 30/11/2026): todas as páginas ficam dentro da aba, com a barra principal sempre visível. */
export default function CommunityLayout() {
  return <CommunityProvider><Stack screenOptions={{ headerShown: false }}>
    <Stack.Screen name="index" options={{ animation: "none" }} /><Stack.Screen name="clubs" options={{ animation: "none" }} />
    <Stack.Screen name="forums" options={{ animation: "none" }} /><Stack.Screen name="people" options={{ animation: "none" }} />
    <Stack.Screen name="new-club" /><Stack.Screen name="profile" /><Stack.Screen name="edit-profile" />
    <Stack.Screen name="reader/[username]" /><Stack.Screen name="club/[id]" /><Stack.Screen name="thread/[id]" /><Stack.Screen name="[section]" />
  </Stack></CommunityProvider>;
}
