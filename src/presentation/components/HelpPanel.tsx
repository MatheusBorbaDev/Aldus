import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { AppText } from "@/src/ui/Text";
import { elevation, layout, radius, space, touchTarget, typography } from "@/src/ui/tokens";
import { ScreenHelpContext } from "@/src/presentation/contexts/ScreenHelpContext";
import { PALETTE_DESTINATIONS } from "@/src/domain/navigation/commandPalette";
import { helpTopic, isHelpShortcut, searchHelp, type HelpKey, type HelpTopic } from "@/src/help/screenHelp";

/**
 * Ajuda da tela (A2, 09/12/2026): o botão ? do cabeçalho e o F1 (PC) abrem um painel com "o que esta tela faz", o caminho
 * recomendado, links para as telas ligadas e uma busca em toda a ajuda. Painel lateral no PC, tela inteira no celular.
 * Fora do leitor, que tem a própria ajuda de atalhos no F1.
 */
export function ScreenHelpProvider({ children, enabled, routeKey, navigate }: {
  children: ReactNode;
  /** Falso no leitor, na abertura e sem conta pronta. */
  enabled: boolean;
  /** A ajuda que o F1 abre na rota atual. */
  routeKey: HelpKey;
  navigate(href: string): void;
}) {
  const [shown, setShown] = useState<HelpKey | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const shownRef = useRef<HelpKey | null>(null);
  shownRef.current = shown;
  const routeRef = useRef(routeKey);
  routeRef.current = routeKey;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const open = useCallback((key?: HelpKey) => {
    if (!enabled) return;
    if (Platform.OS === "web" && typeof document !== "undefined") returnFocus.current = document.activeElement as HTMLElement | null;
    setShown(key ?? routeRef.current);
  }, [enabled]);

  const close = useCallback(() => {
    setShown(null);
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target && typeof target.focus === "function") setTimeout(() => { if (target.isConnected) target.focus(); }, 0);
  }, []);

  useEffect(() => { if (!enabled) setShown(null); }, [enabled]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isHelpShortcut(event)) return;
      event.preventDefault();
      if (shownRef.current) close(); else open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, open, close]);

  const go = useCallback((href: string) => { close(); navigateRef.current(href); }, [close]);
  const state = useMemo(() => ({ open, available: enabled }), [open, enabled]);

  return (
    <ScreenHelpContext.Provider value={state}>
      {children}
      {shown ? <HelpPanel current={shown} onClose={close} onOpen={go} /> : null}
    </ScreenHelpContext.Provider>
  );
}

export function HelpPanel({ current, onClose, onOpen }: { current: HelpKey; onClose(): void; onOpen(href: string): void }) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= layout.sidebarBreakpoint;
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<HelpKey>(current);
  const topics = useMemo(() => searchHelp(query, current), [query, current]);
  const searching = query.trim().length > 0;
  const onKeyPress = (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    if (event.nativeEvent.key === "Escape") { (event as unknown as { preventDefault?: () => void }).preventDefault?.(); onClose(); }
  };

  return (
    <Modal visible transparent animationType={wide ? "fade" : "slide"} onRequestClose={onClose}>
      <View style={[styles.root, wide ? styles.rootWide : null]}>
        {wide ? <Pressable accessibilityRole="button" accessibilityLabel="Fechar a ajuda" style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }]} onPress={onClose} /> : null}
        <View
          accessibilityViewIsModal
          {...({ role: "dialog", "aria-modal": true, "aria-label": "Ajuda" } as object)}
          style={[styles.panel, wide ? styles.panelWide : { paddingTop: insets.top, paddingBottom: insets.bottom }, { backgroundColor: palette.panel, borderColor: palette.border }, wide ? elevation.floating : null]}
        >
          <View style={[styles.top, { borderBottomColor: palette.border }]}>
            <AppText variant="heading" accessibilityRole="header" style={styles.flex}>Ajuda</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar a ajuda" onPress={onClose} style={styles.close} hitSlop={6}>
              <Ionicons name="close" size={22} color={palette.secondaryText} />
            </Pressable>
          </View>
          <View style={[styles.field, { borderColor: palette.border, backgroundColor: palette.input }]}>
            <Ionicons name="search" size={16} color={palette.secondaryText} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onKeyPress={onKeyPress}
              placeholder="Buscar na ajuda"
              placeholderTextColor={palette.secondaryText}
              accessibilityLabel="Buscar na ajuda de todas as telas"
              autoCorrect={false}
              autoCapitalize="none"
              style={[typography.body, styles.input, { color: palette.text }]}
            />
          </View>
          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {topics.length ? topics.map(topic => (
              <HelpTopicBlock
                key={topic.key}
                topic={topic}
                current={topic.key === current}
                open={searching || topic.key === expanded}
                onToggle={() => setExpanded(topic.key)}
                onOpen={onOpen}
              />
            )) : <AppText tone="secondary">Nada encontrado na ajuda. Tente outra palavra, ou use Ir para (Ctrl+K) para achar uma tela.</AppText>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function HelpTopicBlock({ topic, current, open, onToggle, onOpen }: { topic: HelpTopic; current: boolean; open: boolean; onToggle(): void; onOpen(href: string): void }) {
  const { palette } = useAppTheme();
  const related = topic.related
    .map(id => PALETTE_DESTINATIONS.find(destination => destination.id === id))
    .filter((destination): destination is (typeof PALETTE_DESTINATIONS)[number] => !!destination);
  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }} accessibilityLabel={`${topic.title}: ${topic.purpose}`} onPress={onToggle}
        style={[styles.collapsed, { borderColor: palette.border }]}>
        <View style={styles.flex}>
          <AppText variant="body" style={styles.strong}>{topic.title}</AppText>
          <AppText variant="caption" tone="secondary">{topic.purpose}</AppText>
        </View>
        <Ionicons name="chevron-down" size={18} color={palette.secondaryText} />
      </Pressable>
    );
  }
  return (
    <View style={[styles.topic, { borderColor: palette.border }]} {...({ role: "region", "aria-label": topic.title } as object)}>
      {current ? <AppText variant="caption" tone="secondary">Esta tela</AppText> : null}
      <AppText variant="subheading">{topic.title}</AppText>
      <AppText tone="secondary">{topic.purpose}</AppText>
      <View style={styles.steps} {...({ role: "list" } as object)}>
        {topic.steps.map((step, index) => (
          <View key={index} style={styles.step} {...({ role: "listitem" } as object)}>
            <AppText style={[styles.number, { color: palette.accent }]}>{index + 1}.</AppText>
            <AppText style={styles.flex}>{step}</AppText>
          </View>
        ))}
      </View>
      {related.length ? (
        <View style={styles.related}>
          {related.map(destination => (
            <Pressable key={destination.id} accessibilityRole="link" accessibilityLabel={`Abrir ${destination.title}`} onPress={() => onOpen(destination.href)}
              style={[styles.link, { borderColor: palette.border }]}>
              <AppText variant="bodySmall" style={{ color: palette.accent, fontWeight: "600" }}>{destination.title}</AppText>
              <Ionicons name="arrow-forward" size={14} color={palette.accent} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootWide: { alignItems: "flex-end" },
  panel: { flex: 1, width: "100%" },
  panelWide: { maxWidth: 420, borderLeftWidth: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, minHeight: 56, borderBottomWidth: 1 },
  flex: { flex: 1, minWidth: 0 },
  close: { minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" },
  field: { flexDirection: "row", alignItems: "center", gap: space.sm, margin: space.lg, marginBottom: space.sm, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md, minHeight: touchTarget },
  input: { flex: 1, minWidth: 0, paddingVertical: space.sm },
  list: { padding: space.lg, paddingTop: space.sm, gap: space.md },
  topic: { gap: space.sm, paddingBottom: space.lg, borderBottomWidth: 1 },
  collapsed: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: 1 },
  strong: { fontWeight: "600" },
  steps: { gap: space.sm, marginTop: space.xs },
  step: { flexDirection: "row", gap: space.sm },
  number: { minWidth: 20, fontWeight: "700" },
  related: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  link: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: touchTarget, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1 },
});
