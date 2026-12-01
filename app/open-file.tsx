import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { appDependencies } from "@/src/presentation/services/dependencies";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useLibraryStore } from "@/src/presentation/stores/libraryStore";
import { friendlyImportError } from "@/src/domain/import/importErrors";
import { incomingFileName, incomingFileUri } from "@/src/domain/library/incomingFile";
import { AppText, Button, EmptyState, space } from "@/src/ui";

/** Importa o livro recebido de outro app ("Abrir com Aldus"), convertendo quando preciso, e abre no Reader. Onda C3. */
export default function OpenFile() {
  return <AuthGuard><OpenFileContent /></AuthGuard>;
}

function OpenFileContent() {
  const { uri: raw } = useLocalSearchParams<{ uri?: string }>();
  const { palette } = useAppTheme();
  const uri = incomingFileUri(typeof raw === "string" ? raw : null);
  const [error, setError] = useState<string | null>(uri ? null : "Este arquivo não pode ser aberto pelo Aldus.");
  const [name, setName] = useState(uri ? incomingFileName(uri) : "");
  const started = useRef(false);
  useEffect(() => {
    if (!uri || started.current) return;
    started.current = true;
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
