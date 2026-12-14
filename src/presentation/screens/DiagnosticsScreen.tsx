import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, Screen, ScreenHeader, radius, space } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { usePublicSettings } from "@/src/presentation/contexts/PublicSettingsContext";
import { useLibrarySync } from "@/src/presentation/components/LibrarySyncControls";
import { MOTION_CUES_SUPPORTED } from "@/src/presentation/components/MotionCuesControl";
import { pageRevision } from "@/src/core/utils/appUpdate";
import { collectDeviceDiagnostics, type DeviceDiagnostics } from "@/src/presentation/services/deviceDiagnostics";
import { copyText, shareMessage } from "@/src/presentation/services/exportFile";
import { diagnosticLines, diagnosticReportText, type DiagnosticInput } from "@/src/domain/support/diagnosticReport";
import { failureMessage } from "@/src/domain/errors/failure";
import { SCHOOL_CLASSES_ENABLED, SCHOOLS_ENABLED } from "@/src/domain/schools/schoolsFeature";
import { planLabel } from "@/src/presentation/i18n/ptBR";
import { getAppMetadata } from "@/src/legal/appMetadata";

/**
 * Diagnóstico (plano Bitlab, Onda 2, B5; 10/12/2026): o que o suporte pergunta, numa tela e num texto para copiar. Funciona sem
 * conta e sem internet. Sem e-mail, nome, token ou conteúdo de livro.
 */
export const COPY_BLOCKED = "Não foi possível copiar aqui. Use Compartilhar ou selecione o texto abaixo.";

export function DiagnosticsScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { palette } = useAppTheme();
  const { session } = useAuth();
  const { communityEnabled } = usePublicSettings().settings;
  const sync = useLibrarySync();
  const [device, setDevice] = useState<DeviceDiagnostics | null>(null);
  // No site o commit vem da rede (só se esta página é a publicada); chega depois e não segura o resto. No Android vem no pacote.
  const [revision, setRevision] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null), [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => { setMessage(null); setError(null); void collectDeviceDiagnostics().then(setDevice, () => setDevice(null)); void pageRevision().then(setRevision); }, []);
  useEffect(refresh, [refresh]);

  const input = useMemo<DiagnosticInput>(() => {
    const app = getAppMetadata(), engine = sync.engine.status;
    return {
      now: now(), app: { ...app, revision: app.revision ?? revision },
      device: { platform: device?.platform ?? "indisponível", osVersion: device?.osVersion ?? null, browser: device?.browser ?? null },
      online: device?.online ?? null,
      account: { signedIn: !!session, userId: session?.user.id ?? null, plan: sync.engine.quota ? planLabel(sync.engine.quota.effectivePlan) : null },
      sync: session ? { running: sync.status.running || engine.running, pending: engine.pending + sync.status.pendingFiles, conflicts: engine.conflicts,
        lastSync: engine.lastSync, error: sync.status.error || engine.error || null } : null,
      storage: { freeBytes: device?.freeBytes ?? null, usedBytes: device?.usedBytes ?? null, quotaBytes: device?.quotaBytes ?? null },
      notifications: device?.notifications ?? null,
      flags: { "Comunidade": communityEnabled, "Escolas": SCHOOLS_ENABLED && SCHOOL_CLASSES_ENABLED, "Conforto durante a leitura": MOTION_CUES_SUPPORTED },
    };
  }, [device, revision, session, sync, sync.version, communityEnabled, now]);
  const lines = useMemo(() => diagnosticLines(input), [input]);

  const run = async (work: () => Promise<string | null>) => {
    setMessage(null); setError(null);
    try { setMessage(await work()); } catch (e) { setError(failureMessage(e, "Não foi possível copiar o relatório.")); }
  };
  const copy = () => run(async () => {
    // A mensagem da cópia fala em baixar arquivo; aqui não há arquivo: o texto abaixo pode ser selecionado.
    try { await copyText(diagnosticReportText(input)); } catch { throw new Error(COPY_BLOCKED); }
    return "Relatório copiado. Cole na mensagem para o suporte.";
  });
  const share = () => run(async () => {
    const result = await shareMessage(diagnosticReportText(input));
    return result === "copied" ? "Relatório copiado. Cole na mensagem para o suporte." : null;
  });

  let section = "";
  return (
    <Screen header={<ScreenHeader title="Diagnóstico" subtitle="O que o suporte precisa saber sobre este aparelho. Sem e-mail, nome ou conteúdo dos seus livros." back />}>
      <View style={styles.actions}>
        <Button label="Copiar relatório" icon="copy-outline" onPress={() => void copy()} />
        <Button label="Compartilhar" icon="share-outline" variant="secondary" onPress={() => void share()} />
        <Button label="Atualizar" icon="refresh-outline" variant="secondary" onPress={refresh} />
      </View>
      {message ? <AppText accessibilityLiveRegion="polite" tone="secondary">{message}</AppText> : null}
      {error ? <AppText accessibilityRole="alert" style={{ color: palette.danger ?? palette.accent }}>{error}</AppText> : null}
      <View style={[styles.box, { borderColor: palette.border, backgroundColor: palette.surface }]}>
        {lines.map(line => {
          const header = line.section !== section ? (section = line.section) : null;
          return (
            <View key={`${line.section}:${line.label}`}>
              {header ? <AppText variant="body" style={styles.section} accessibilityRole="header">{header}</AppText> : null}
              <View style={styles.row}>
                <AppText tone="secondary" style={styles.label}>{line.label}</AppText>
                <AppText style={styles.value} selectable>{line.value}</AppText>
              </View>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  box: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.xs },
  section: { fontWeight: "600", marginTop: space.md },
  row: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: space.sm, paddingVertical: 2 },
  label: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: "right" },
});
