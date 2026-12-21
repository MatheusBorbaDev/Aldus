import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { BookImportState, bookImportPhaseLabel, isBookImportTerminal } from "@/src/domain/types/bookImport";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { needsReload, reloadPage } from "@/src/core/utils/appUpdate";

interface Props {
  state: BookImportState;
  onCancel: () => void;
  onClose: () => void;
  onOpenBook: () => void;
  /** 19/11: depois de importar, oferecer as informações do catálogo; a busca só sai com o toque (política de privacidade). */
  onFindInCatalog?: () => void;
  onImportAnother: () => void;
  /** Mesmo arquivo já importado (SHA-256): a importação espera "Abrir o existente", "Importar outra cópia" ou "Cancelar". */
  duplicate?: LibraryBook | null;
  onOpenDuplicate?: () => void;
  onImportDuplicate?: () => void;
  /** Arquivo do acervo antigo reanexado ao livro que já estava na conta. */
  restoredTitle?: string | null;
}

export function BookImportModal({ state, onCancel, onClose, onOpenBook, onFindInCatalog, onImportAnother, duplicate, onOpenDuplicate, onImportDuplicate, restoredTitle }: Props) {
  const { palette } = useAppTheme();
  const visible = state.phase !== "idle" && state.phase !== "selecting";
  const terminal = isBookImportTerminal(state.phase);
  const asking = !!duplicate && !terminal;
  const ratio = state.progress && state.progress.total > 0
    ? Math.min(1, Math.max(0, state.progress.completed / state.progress.total))
    : null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={state.cancellable ? onCancel : terminal ? onClose : undefined}>
      <View style={[styles.backdrop, { backgroundColor: palette.overlay }]}>
        <View style={[styles.card, { backgroundColor: palette.panel, borderColor: palette.separator }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{asking ? "Este livro já está na biblioteca" : restoredTitle && state.phase === "success" ? "Livro restaurado" : "Importando livro"}</Text>
          {state.fileName ? <Text numberOfLines={2} style={[styles.fileName, { color: palette.text }]}>{state.fileName}</Text> : null}
          {state.format ? <Text style={[styles.meta, { color: palette.secondaryText }]}>{state.format.toUpperCase()}{state.fileSize ? ` · ${formatBytes(state.fileSize)}` : ""}</Text> : null}

          {asking ? (
            <Text accessibilityLiveRegion="polite" style={[styles.phase, { color: palette.text }]}>
              {`O mesmo arquivo já foi importado como «${duplicate.title}». Outra cópia fica separada, com progresso e notas próprios.`}
            </Text>
          ) : null}
          {asking ? (
            <View style={styles.actions}>
              <Action label="Abrir o existente" onPress={() => onOpenDuplicate?.()} color={palette.accent} border={palette.separator} />
              <Action label="Importar outra cópia" onPress={() => onImportDuplicate?.()} color={palette.text} border={palette.separator} />
            </View>
          ) : null}
          {!terminal && !asking ? <ActivityIndicator color={palette.accent} size="large" /> : null}
          {!asking ? <Text accessibilityLiveRegion="polite" style={[styles.phase, { color: palette.secondaryText }]}>{restoredTitle && state.phase === "success" ? `«${restoredTitle}» voltou para a sua conta com o progresso e as anotações. A cópia vai para a sua nuvem privada quando sincronizar.` : bookImportPhaseLabel(state.phase)}</Text> : null}

          {ratio !== null ? (
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }} style={[styles.track, { backgroundColor: palette.surfaceSecondary }]}>
              <View style={[styles.value, { backgroundColor: palette.accent, width: `${Math.round(ratio * 100)}%` }]} />
            </View>
          ) : null}
          {ratio !== null ? <Text style={[styles.percent, { color: palette.secondaryText }]}>{Math.round(ratio * 100)}%</Text> : null}

          {state.error ? <Text accessibilityRole="alert" style={[styles.error, { color: palette.accent }]}>{state.error}</Text> : null}

          {state.cancellable ? <Action label="Cancelar" onPress={onCancel} color={palette.accent} border={palette.separator} /> : null}
          {state.phase === "success" ? (
            <View style={styles.actions}>
              <Action label="Abrir livro" onPress={onOpenBook} color={palette.accent} border={palette.separator} />
              <Action label="Ir para biblioteca" onPress={onClose} color={palette.text} border={palette.separator} />
            </View>
          ) : null}
          {state.phase === "success" && onFindInCatalog ? (
            <Action label="Buscar informações no catálogo" onPress={onFindInCatalog} color={palette.accent} border={palette.separator} />
          ) : null}
          {state.phase === "error" && needsReload(state.error) ? (
            // Aba aberta antes de uma publicação: recarregar traz o conversor da versão nova (auditoria 08/12/2026, M35).
            <View style={styles.actions}>
              <Action label="Recarregar" onPress={reloadPage} color={palette.accent} border={palette.separator} />
              <Action label="Fechar" onPress={onClose} color={palette.text} border={palette.separator} />
            </View>
          ) : state.phase === "error" || state.phase === "cancelled" ? (
            <View style={styles.actions}>
              <Action label="Importar outro" onPress={onImportAnother} color={palette.accent} border={palette.separator} />
              <Action label="Fechar" onPress={onClose} color={palette.text} border={palette.separator} />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Action({ label, onPress, color, border }: { label: string; onPress: () => void; color: string; border: string }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.action, { borderColor: border }]}><Text style={{ color, fontWeight: "700" }}>{label}</Text></Pressable>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 22 },
  card: { width: "100%", maxWidth: 440, borderWidth: 1, borderRadius: 12, padding: 22, gap: 13, alignItems: "stretch" },
  title: { ...typography.heading, textAlign: "center" },
  fileName: { ...typography.subheading, textAlign: "center" },
  meta: { ...typography.caption, textAlign: "center" },
  phase: { ...typography.bodySmall, textAlign: "center" },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  value: { height: "100%", borderRadius: 4 },
  percent: { ...typography.caption, textAlign: "center" },
  error: { ...typography.bodySmall, textAlign: "center" },
  actions: { gap: 8 },
  action: { minHeight: 44, borderWidth: 1, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
});
