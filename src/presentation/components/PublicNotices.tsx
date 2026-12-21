import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { usePublicSettings } from "@/src/presentation/contexts/PublicSettingsContext";

const TITLES = { maintenance: "Manutenção", update: "Atualização", policy: "Aviso" } as const;

/** Faixas do painel no topo das telas principais (02/12/2026). Manutenção e atualização ficam; o aviso de política pode ser fechado. */
export function PublicNotices({ top = 0 }: { top?: number }) {
  const { palette } = useAppTheme();
  const { notices, dismissPolicy } = usePublicSettings();
  if (!notices.length) return null;
  return (
    <View style={{ paddingTop: top, backgroundColor: palette.background }}>
      {notices.map(notice => (
        <View key={notice.kind} accessibilityRole={notice.kind === "policy" ? undefined : "alert"}
          style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 16,
            borderBottomWidth: 1, borderBottomColor: palette.border, backgroundColor: notice.kind === "policy" ? palette.surface : palette.accentSoft }}>
          <Text style={{ ...typography.bodySmall, flexGrow: 1, flexShrink: 1, flexBasis: 220, color: palette.text }}>
            <Text style={{ fontWeight: "700" }}>{TITLES[notice.kind]}: </Text>{notice.text}
          </Text>
          {notice.kind === "policy" ? <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable accessibilityRole="link" accessibilityLabel="Ver a Política de Privacidade" onPress={() => router.push("/legal/privacy")}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10 }}><Text style={{ color: palette.accent, fontWeight: "600" }}>Ver a Política</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar o aviso" onPress={dismissPolicy}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10 }}><Text style={{ color: palette.secondaryText, fontWeight: "600" }}>Fechar</Text></Pressable>
          </View> : null}
        </View>
      ))}
    </View>
  );
}
