import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText, Button, EmptyState, Screen, ScreenHeader, radius, space } from "@/src/ui";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useNoticeCenter } from "@/src/presentation/contexts/NoticeCenterContext";
import { relativeTime } from "@/src/domain/notices/notices";

/**
 * Central de avisos (A3 do plano Bitlab, 10/12/2026). Abrir a tela marca o que está nela como lido; o que era novo ao abrir continua
 * marcado como "Novo" até sair. Cada aviso leva ao lugar que resolve.
 */
export function NoticesScreen({ now = () => Date.now() }: { now?: () => number }) {
  const { palette } = useAppTheme();
  const center = useNoticeCenter();
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => { center.refresh(); }, [center.refresh]);
  // O que chega não lido é lembrado como novo nesta visita e marcado como lido.
  useEffect(() => {
    const unread = center.notices.filter(notice => !center.read.includes(notice.key)).map(notice => notice.key);
    if (!unread.length) return;
    setFresh(previous => new Set([...previous, ...unread]));
    center.markRead(unread);
  }, [center.notices, center.read, center.markRead]);

  const at = useMemo(() => now(), [center.notices, now]);
  return (
    <Screen header={<ScreenHeader title="Avisos" subtitle="Sincronização, importações, revisões e avisos do Aldus, só neste aparelho." back />}>
      {!center.notices.length ? (
        <EmptyState icon="notifications-outline" title="Nenhum aviso agora"
          description="Quando uma importação terminar, a sincronização precisar de você ou houver revisões para hoje, o aviso aparece aqui." />
      ) : (
        <View style={styles.list} {...({ role: "list", "aria-label": "Avisos" } as object)}>
          {center.notices.map(notice => {
            const isNew = fresh.has(notice.key);
            return (
              <View key={notice.key} {...({ role: "listitem" } as object)} style={[styles.item, { borderColor: palette.border, backgroundColor: isNew ? palette.accentSoft : palette.surface }]}>
                <View style={styles.top}>
                  <AppText variant="body" style={styles.title}>{notice.title}</AppText>
                  <AppText variant="caption" tone="secondary">{isNew ? `Novo · ${relativeTime(notice.at, at)}` : relativeTime(notice.at, at)}</AppText>
                </View>
                <AppText tone="secondary">{notice.detail}</AppText>
                {notice.href && notice.linkLabel ? (
                  <Button label={notice.linkLabel} variant="secondary" accessibilityLabel={`${notice.linkLabel}: ${notice.title}`}
                    onPress={() => router.push(notice.href as never)} style={styles.link} />
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  item: { gap: space.xs, padding: space.lg, borderWidth: 1, borderRadius: radius.lg },
  top: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
  title: { fontWeight: "700", flexShrink: 1 },
  link: { alignSelf: "flex-start", marginTop: space.xs },
});
