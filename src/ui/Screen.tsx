import { router } from "expo-router";
import { PropsWithChildren, ReactNode, useState } from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useScreenHelp } from "@/src/presentation/contexts/ScreenHelpContext";
import type { HelpKey } from "@/src/help/screenHelp";
import { useNoticeCenter } from "@/src/presentation/contexts/NoticeCenterContext";
import { IconButton } from "./Button";
import { AppText } from "./Text";
import { fitHeaderTitle } from "./headerFit";
import { layout, space, touchTarget, typography } from "./tokens";

export interface ScreenProps {
  /** `false` quando a tela tem sua própria lista virtualizada (FlatList). */
  scroll?: boolean;
  /** Largura máxima do conteúdo: listas/formulários (`narrow`) ou grades (`content`). */
  width?: "narrow" | "content";
  /** Tela dentro das abas: a barra de abas já cuida do inset inferior. */
  inTabs?: boolean;
  header?: ReactNode;
}

/**
 * Faixa da cor do fundo atrás da barra de status (23/11/2026). No Android 15+ o app desenha de ponta a ponta e a cor da
 * StatusBar é ignorada: ao rolar, o conteúdo passava por baixo do relógio e dos ícones (Biblioteca e Conta).
 */
export function StatusBarScrim() {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  if (Platform.OS === "web" || insets.top <= 0) return null;
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.scrim, { height: insets.top, backgroundColor: palette.background }]} />;
}

/** Moldura padrão das telas fora do Reader: área segura, margens e largura máxima. */
export function Screen({ scroll = true, width = "narrow", inTabs = false, header, children }: PropsWithChildren<ScreenProps>) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const gutter = layout.gutter(windowWidth);
  const frame = {
    width: "100%" as const,
    maxWidth: layout[width] + gutter * 2,
    alignSelf: "center" as const,
    paddingHorizontal: gutter,
  };
  const top = Math.max(insets.top, space.lg);
  const bottom = inTabs ? space.xxl : Math.max(insets.bottom, space.xxl);
  if (!scroll) {
    return (
      <View style={[styles.fill, { backgroundColor: palette.background, paddingTop: top }]}>
        <View style={frame}>{header}</View>
        <View style={[styles.fill, frame]}>{children}</View>
        <StatusBarScrim />
      </View>
    );
  }
  return (
    <View style={[styles.fill, { backgroundColor: palette.background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[frame, { paddingTop: top, paddingBottom: bottom, gap: space.xxl }]}>
        {header}
        {children}
      </ScrollView>
      <StatusBarScrim />
    </View>
  );
}

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Mostra "voltar"; usa o histórico ou cai em `fallbackHref`. */
  back?: boolean;
  backLabel?: string;
  fallbackHref?: string;
  /** Ações à direita (IconButton/Button). Mantenha no máximo duas. */
  actions?: ReactNode;
  /** Título grande (`display`) só nas raízes das abas. */
  large?: boolean;
  /** Contrato de tela (A2, 09/12/2026): a chave da ajuda desta tela; mostra o botão "?" que abre o painel de ajuda. */
  help?: HelpKey;
}

export function ScreenHeader({ title, subtitle, back = false, backLabel = "Voltar", fallbackHref = "/library", actions, large = false, help }: ScreenHeaderProps) {
  const screenHelp = useScreenHelp();
  const helpButton = help && screenHelp.available
    ? <IconButton icon="help-circle-outline" label={`Ajuda: o que a tela ${title} faz`} onPress={() => screenHelp.open(help)} />
    : null;
  // Central de avisos (A3, 10/12/2026): o sino fica no topo das abas (cabeçalho grande), com o número de não lidos.
  const notices = useNoticeCenter();
  const bell = large && notices.available ? <NoticeBell unread={notices.unread} /> : null;
  // C1 (14/12/2026): o título nunca quebra no meio da palavra; com pouco espaço ou texto ampliado, encolhe um pouco ou os botões descem.
  const { fontScale } = useWindowDimensions();
  const [headerWidth, setHeaderWidth] = useState(0), [actionsWidth, setActionsWidth] = useState(0);
  const size = typography[large ? "display" : "title"].fontSize!, hasActions = !!(actions || helpButton || bell);
  const fit = fitHeaderTitle({ title, fontSize: size, fontScale: fontScale ?? 1, beside: hasActions && headerWidth && actionsWidth ? headerWidth - actionsWidth - space.sm - (back ? touchTarget : 0) : 0 });
  const titleStyle = fit.fontSize === size ? null : { fontSize: fit.fontSize, lineHeight: Math.round(fit.fontSize * 1.25) };
  const actionRow = hasActions ? <View style={[styles.actions, fit.stacked ? styles.actionsBelow : null]} onLayout={event => setActionsWidth(event.nativeEvent.layout.width)}>{bell}{helpButton}{actions}</View> : null;
  const main = (
    <View style={styles.header} onLayout={event => setHeaderWidth(event.nativeEvent.layout.width)}>
      {back ? (
        <IconButton
          icon="arrow-back"
          label={backLabel}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(fallbackHref as never))}
          style={styles.back}
        />
      ) : null}
      <View style={styles.titles}>
        <AppText variant={large ? "display" : "title"} style={titleStyle}>{title}</AppText>
        {subtitle ? <AppText variant="bodySmall" tone="secondary">{subtitle}</AppText> : null}
      </View>
      {fit.stacked ? null : actionRow}
    </View>
  );
  return fit.stacked ? <View style={styles.stacked}>{main}{actionRow}</View> : main;
}

/** "9+" acima de nove: o número exato está na central. */
export const unreadBadge = (unread: number) => unread > 9 ? "9+" : String(unread);

function NoticeBell({ unread }: { unread: number }) {
  const { palette } = useAppTheme();
  const label = unread ? `Avisos: ${unread} ${unread === 1 ? "não lido" : "não lidos"}` : "Avisos";
  return (
    <View>
      <IconButton icon={unread ? "notifications" : "notifications-outline"} label={label} onPress={() => router.push("/notices" as never)} />
      {unread ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.badge, { backgroundColor: palette.accent }]}>
          <AppText variant="caption" maxFontSizeMultiplier={1.3} style={[styles.badgeText, { color: palette.onAccent }]}>{unreadBadge(unread)}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Seção com título serifado e conteúdo. */
export function Section({ title, action, children }: PropsWithChildren<{ title?: string; action?: ReactNode }>) {
  return (
    <View style={styles.section}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          {title ? <AppText variant="heading" style={styles.titles}>{title}</AppText> : <View style={styles.titles} />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48 },
  back: { marginLeft: -space.md + 2 },
  titles: { flex: 1, minWidth: 0, gap: space.xxs },
  actions: { flexDirection: "row", alignItems: "center", gap: space.xs },
  stacked: { gap: space.xs },
  actionsBelow: { alignSelf: "flex-end", flexWrap: "wrap" },
  badge: { position: "absolute", top: 2, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: "700" },
  section: { gap: space.md },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
