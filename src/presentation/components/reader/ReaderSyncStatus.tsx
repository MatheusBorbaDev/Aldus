/**
 * Sincronização dentro do leitor (30/11/2026). Fica por cima da tela, fora do documento: não remonta o livro nem muda a posição.
 * - Estado discreto do livro, só com os controles visíveis, sempre escrito (a cor e o ícone só reforçam).
 * - Escolha de posição quando outro aparelho está em outro ponto. Nada muda até a pessoa responder.
 */
import { useState, type ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BookSyncState } from "@/src/data/library/LibrarySyncCoordinator";
import { useLibrarySync } from "@/src/presentation/components/LibrarySyncControls";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useReaderChromeStore } from "@/src/presentation/stores/readerChromeStore";
import { useReaderStore } from "@/src/presentation/stores/readerStore";
import { failureMessage } from "@/src/domain/errors/failure";

const STATES: Record<BookSyncState, { label: string; icon: ComponentProps<typeof Ionicons>["name"] }> = {
  synced: { label: "Sincronizado", icon: "cloud-done-outline" },
  syncing: { label: "Sincronizando…", icon: "sync" },
  pending: { label: "Pendente: salvo neste aparelho", icon: "cloud-upload-outline" },
  error: { label: "Erro ao sincronizar: salvo neste aparelho", icon: "alert-circle-outline" },
  decision: { label: "Há uma escolha pendente", icon: "git-compare-outline" },
};
const percent = (value: number) => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

/** `ready`: o leitor já restaurou a posição deste livro nesta abertura (auditoria 08/12/2026, M4). */
export function ReaderSyncStatus({ bookId, ready, onReload, onReviewChoices }: { bookId: string; ready: boolean; onReload: () => void; onReviewChoices?: () => void }) {
  const sync = useLibrarySync();
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { controlsVisible, progress } = useReaderStore();
  const { header, footer } = useReaderChromeStore();
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const state = sync.bookSyncState(bookId);
  const found = sync.positionChoice(bookId);
  // Posição daqui: a guardada na escolha ou, se a outra chegou agora, a da tela. Enquanto o livro abre, a tela ainda tem o valor inicial
  // ou o do livro anterior (auditoria 08/12/2026, M4): a escolha que depende dela espera o leitor restaurar este livro.
  const here = found?.here ?? (ready ? progress : null);
  // Chegou uma posição nova, mas a leitura aqui já a alcançou: não há o que perguntar.
  const choice = found && here !== null && (found.here !== null || found.there > here + 0.005) ? { here, there: found.there } : null;

  const choose = async (target: "local" | "remote") => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await sync.choosePosition(bookId, target);
      if (target === "remote") onReload();
    } catch (failure) {
      setError(failureMessage(failure, "Não foi possível guardar a escolha. Tente de novo."));
    } finally { setBusy(false); }
  };

  return (
    // Abaixo do cabeçalho e acima do rodapé medidos: nunca cobre o botão Voltar, a barra de progresso ou a página.
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {choice ? (
        <View accessibilityLiveRegion="polite" style={[styles.banner, { top: (controlsVisible ? Math.max(header, insets.top) : insets.top) + 8, backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>Você está em outro ponto em outro aparelho</Text>
          <Text style={[styles.body, { color: palette.secondaryText }]}>{`Aqui: ${percent(choice.here)}. No outro aparelho: ${percent(choice.there)}. As duas posições estão guardadas até você escolher.`}</Text>
          {error ? <Text accessibilityRole="alert" style={[styles.body, { color: palette.danger }]}>{error}</Text> : null}
          <View style={styles.actions}>
            <Action label={`Ir para ${percent(choice.there)}`} strong busy={busy} onPress={() => void choose("remote")} />
            <Action label={`Ficar em ${percent(choice.here)}`} busy={busy} onPress={() => void choose("local")} />
          </View>
        </View>
      ) : null}
      {controlsVisible && state && !choice && footer > 0 ? (
        state === "decision" && onReviewChoices ? (
          // Escolha pendente de outro item (22/12/2026): o selo leva à Sincronização, onde as versões estão lado a lado.
          <Pressable accessibilityRole="link" accessibilityLabel="Há uma escolha pendente. Revisar na Sincronização" hitSlop={12}
            onPress={onReviewChoices}
            style={[styles.status, { bottom: footer + 8, backgroundColor: palette.surface, borderColor: palette.accent }]}>
            <Ionicons name={STATES[state].icon} size={14} color={palette.accent} />
            <Text style={[styles.statusText, { color: palette.accent }]}>{`${STATES[state].label} · Revisar`}</Text>
          </Pressable>
        ) : (
          <View pointerEvents="none" style={[styles.status, { bottom: footer + 8, backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Ionicons name={STATES[state].icon} size={14} color={state === "error" ? palette.danger : palette.secondaryText} />
            <Text style={[styles.statusText, { color: state === "error" ? palette.danger : palette.secondaryText }]}>{STATES[state].label}</Text>
          </View>
        )
      ) : null}
    </View>
  );
}

function Action({ label, strong = false, busy, onPress }: { label: string; strong?: boolean; busy: boolean; onPress: () => void }) {
  const { palette } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress} android_ripple={{ color: palette.separator }}
      style={[styles.action, { borderColor: strong ? palette.accent : palette.border, opacity: busy ? 0.5 : 1 }]}>
      <Text style={{ color: strong ? palette.accent : palette.text, fontWeight: strong ? "700" : "500", textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { position: "absolute", left: 10, right: 10, zIndex: 40, alignSelf: "center", maxWidth: 560, marginHorizontal: "auto", borderWidth: 1, borderRadius: 14, padding: 14, gap: 8, elevation: 8, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  title: { ...typography.body, fontWeight: "700" },
  body: { ...typography.bodySmall },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { flexGrow: 1, flexBasis: 120, minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, paddingVertical: 8 },
  status: { position: "absolute", alignSelf: "center", maxWidth: "90%", zIndex: 9, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { ...typography.caption, flexShrink: 1 },
});
