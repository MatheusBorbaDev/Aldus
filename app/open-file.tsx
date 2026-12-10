import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { clearAfterLogin } from "@/src/presentation/services/afterLogin";
import { appDependencies } from "@/src/presentation/services/dependencies";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useLibraryStore } from "@/src/presentation/stores/libraryStore";
import { friendlyImportError } from "@/src/domain/import/importErrors";
import { incomingFileName, incomingFileUri } from "@/src/domain/library/incomingFile";
import { AppText, Button, EmptyState, space } from "@/src/ui";

const UNSUPPORTED = "Este arquivo não pode ser aberto pelo Aldus.";

/** Importa o livro recebido de outro app ("Abrir com Aldus"), convertendo quando preciso, e abre no Reader. Onda C3. */
export default function OpenFile() {
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  // Sem sessão, o login volta para cá com o mesmo arquivo (auditoria 08/12/2026, B31).
  const returnTo = typeof uri === "string" && uri ? `/open-file?uri=${encodeURIComponent(uri)}` : undefined;
  return <AuthGuard returnTo={returnTo}><OpenFileContent /></AuthGuard>;
}

function OpenFileContent() {
  const { uri: raw } = useLocalSearchParams<{ uri?: string }>();
  const { palette } = useAppTheme();
  const uri = incomingFileUri(typeof raw === "string" ? raw : null);
  const [error, setError] = useState<string | null>(uri ? null : UNSUPPORTED);
  const [name, setName] = useState(uri ? incomingFileName(uri) : "");
  // Outro "Abrir com" com esta tela aberta troca o endereço (auditoria 08/12/2026, M25): a importação anterior é cancelada e a do
  // novo arquivo começa. Antes, a anterior era cancelada, a nova nunca começava e a tela ficava em "Importando…".
  useEffect(() => { clearAfterLogin(); }, []);
  useEffect(() => {
    if (!uri) {
      setError(UNSUPPORTED);
      return;
    }
    setError(null);
    setName(incomingFileName(uri));
    const controller = new AbortController();
    void appDependencies.incomingBooks.import(uri, {
      signal: controller.signal,
      onName: value => { if (!controller.signal.aborted) setName(value); },
    }).then(async book => {
      await useLibraryStore.getState().refresh().catch(() => undefined);
      if (!controller.signal.aborted) router.replace({ pathname: "/reader/[bookId]", params: { bookId: book.id } });
    }).catch(failure => {
      if (!controller.signal.aborted) setError(friendlyImportError(failure));
    });
    return () => controller.abort();
  }, [uri]);
  return (
    <View style={[styles.fill, { backgroundColor: palette.background }]}>
      {error ? (
        <EmptyState icon="alert-circle-outline" title="Não foi possível abrir o livro" description={error}>
          <Button label="Ir para a Biblioteca" variant="primary" onPress={() => router.replace("/library" as never)} />
        </EmptyState>
      ) : (
        <View accessibilityLiveRegion="polite" style={styles.center}>
          <ActivityIndicator color={palette.accent} />
          <AppText variant="body" align="center">Importando para a sua Biblioteca…</AppText>
          <AppText variant="caption" tone="secondary" align="center">{name}</AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "center" },
  center: { alignItems: "center", gap: space.sm, padding: space.xxl },
});
