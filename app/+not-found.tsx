import { router, Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { Button, EmptyState } from "@/src/ui";

/**
 * Endereço que não existe (auditoria 08/12/2026, B46): em português, com a volta ao início. Antes aparecia a tela padrão do
 * expo-router em inglês ("Unmatched Route", "Sitemap").
 */
export default function NotFound() {
  const { palette } = useAppTheme();
  return <View style={[styles.fill, { backgroundColor: palette.background }]}>
    <Stack.Screen options={{ title: "Página não encontrada" }} />
    <EmptyState icon="compass-outline" title="Página não encontrada" description="Este endereço não existe no Aldus. Ele pode ter mudado ou ter sido digitado errado.">
      <Button label="Ir para o início" variant="primary" onPress={() => router.replace("/" as never)} />
    </EmptyState>
  </View>;
}

const styles = StyleSheet.create({ fill: { flex: 1, justifyContent: "center", padding: 24 } });
