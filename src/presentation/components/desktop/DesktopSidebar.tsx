import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type PressableStateCallbackType } from "react-native";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useLibrarySync } from "@/src/presentation/components/LibrarySyncControls";
import { useCommandPalette } from "@/src/presentation/components/CommandPalette";
import { useNoticeCenter } from "@/src/presentation/contexts/NoticeCenterContext";
import { numberLabel } from "@/src/presentation/i18n/ptBR";
import { PINNED_PLACES_LIMIT, WORKSPACE_PLACES_ENABLED, pinnedPlaces, recentPlaces } from "@/src/domain/navigation/workspacePlaces";
import type { PaletteDestination } from "@/src/domain/navigation/commandPalette";
import { radius, space, typography } from "@/src/ui";

/** Largura fixa da barra lateral do PC: rótulos inteiros, sem ícone sozinho. */
export const DESKTOP_SIDEBAR_WIDTH = 248;
/** O mesmo intervalo de `WEB_SYNC_INTERVAL_MS` (90 s), dito a quem usa. */
export const PERIODIC_SYNC_HINT = "Com o site aberto, a biblioteca busca mudanças sozinha a cada 90 segundos.";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface SidebarRoute { key: string; name: string; params?: object }
interface SidebarDescriptor { options: { title?: string; tabBarItemStyle?: unknown; tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => React.ReactNode } }
export interface DesktopSidebarProps {
  state: { index: number; routes: SidebarRoute[] };
  descriptors: Record<string, SidebarDescriptor>;
  navigation: { emit(event: { type: "tabPress"; target: string; canPreventDefault: true }): { defaultPrevented: boolean }; navigate(name: string, params?: object): void };
}

/** A aba some quando a rota tem `href: null` (ex.: Estudo sem acesso): o expo-router a marca com `display: none`. */
export function visibleSidebarRoutes(props: DesktopSidebarProps): SidebarRoute[] {
  return props.state.routes.filter(route => {
    const style = props.descriptors[route.key]?.options.tabBarItemStyle as { display?: string } | undefined;
    return style?.display !== "none";
  });
}

/** Texto curto do estado do sincronismo, o mesmo da Conta, sempre à vista no PC. */
export function sidebarSyncLabel(status: { running: boolean; pending: number; lastSync: string | number | null | undefined; error: string | null | undefined }): string {
  if (status.running) return "Sincronizando…";
  if (status.error) return "Sincronização com erro";
  if (status.pending) return `${numberLabel(status.pending)} ${status.pending === 1 ? "alteração pendente" : "alterações pendentes"}`;
  return status.lastSync ? "Biblioteca sincronizada" : "Ainda não sincronizada";
}

/**
 * Navegação do PC: marca, "Ir para…" (a paleta de comandos, Ctrl+K, desde 09/12), busca de livros, as cinco seções com rótulo e o estado do sincronismo no rodapé.
 * Substitui só a barra de abas; cada tela continua a mesma rota, com os mesmos dados.
 */
export function DesktopSidebar(props: DesktopSidebarProps) {
  const { palette } = useAppTheme();
  const [query, setQuery] = useState("");
  const commands = useCommandPalette();
  const routes = visibleSidebarRoutes(props);
  const activeKey = props.state.routes[props.state.index]?.key;

  const search = () => {
    const text = query.trim();
    if (text.length < 2) return;
    router.push({ pathname: "/catalog", params: { q: text.slice(0, 200) } } as never);
  };
  const open = (route: SidebarRoute) => {
    const event = props.navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (route.key !== activeKey && !event.defaultPrevented) props.navigation.navigate(route.name, route.params);
  };

  return (
    <View role="navigation" aria-label="Seções do Aldus" style={[styles.bar, { backgroundColor: palette.tabBar, borderRightColor: palette.border }]}>
      <Text accessibilityRole="header" style={[typography.title, styles.brand, { color: palette.text }]}>Aldus</Text>
      {commands.available ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir para uma tela"
          accessibilityHint="Atalho: Ctrl+K"
          onPress={commands.open}
          style={state => [styles.goTo, { borderColor: palette.border }, isHovered(state) ? { backgroundColor: palette.surfaceSecondary } : null]}
        >
          <Ionicons name="navigate-outline" size={16} color={palette.secondaryText} />
          <Text style={[typography.bodySmall, styles.goToText, { color: palette.text }]}>Ir para…</Text>
          <Text style={[typography.caption, { color: palette.secondaryText }]}>Ctrl K</Text>
        </Pressable>
      ) : null}
      <View style={[styles.search, { backgroundColor: palette.input, borderColor: palette.border }]}>
        <Ionicons name="search" size={16} color={palette.secondaryText} />
        <TextInput
          accessibilityLabel="Buscar livros no catálogo"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={search}
          placeholder="Buscar livros"
          placeholderTextColor={palette.secondaryText}
          returnKeyType="search"
          autoCorrect={false}
          style={[typography.bodySmall, styles.searchInput, { color: palette.text }]}
        />
      </View>
      <ScrollView style={styles.nav} contentContainerStyle={styles.navContent}>
        {routes.map(route => {
          const options = props.descriptors[route.key]?.options ?? {};
          const focused = route.key === activeKey;
          const color = focused ? palette.accent : palette.secondaryText;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="link"
              accessibilityState={{ selected: focused }}
              {...({ "aria-current": focused ? "page" : undefined } as object)}
              accessibilityLabel={options.title ?? route.name}
              onPress={() => open(route)}
              style={state => [styles.item, focused ? { backgroundColor: palette.accentSoft } : isHovered(state) ? { backgroundColor: palette.surfaceSecondary } : null]}
            >
              {options.tabBarIcon?.({ focused, color, size: 20 })}
              <Text style={[typography.label, { color: focused ? palette.text : palette.secondaryText, fontWeight: focused ? "700" : "600" }]}>{options.title ?? route.name}</Text>
            </Pressable>
          );
        })}
        {WORKSPACE_PLACES_ENABLED && commands.available ? <SidebarPlaces /> : null}
      </ScrollView>
      <SidebarNotices />
      <SidebarSyncStatus />
    </View>
  );
}

/** `hovered` só existe na Web; os tipos do Expo que o declaram são gerados em cada PC e não existem no CI. */
function isHovered(state: PressableStateCallbackType): boolean {
  return (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;
}

/**
 * Retomada no PC (A4, 10/12/2026): telas fixadas e "Últimos lugares", por conta, guardadas no aparelho; sobrevivem a recarregar o site.
 * Cada lugar é um link de teclado; o botão ao lado fixa ou desafixa (até cinco). O leitor nunca entra.
 */
function SidebarPlaces() {
  const commands = useCommandPalette();
  const pinned = pinnedPlaces(commands.pinnedIds);
  const recent = recentPlaces(commands.recentIds, commands.pinnedIds);
  const full = commands.pinnedIds.length >= PINNED_PLACES_LIMIT;
  if (!pinned.length && !recent.length) return null;
  return (
    <>
      {pinned.length ? <PlaceGroup title="Fixados" places={pinned} pinned full={full} /> : null}
      {recent.length ? <PlaceGroup title="Últimos lugares" places={recent} pinned={false} full={full} /> : null}
    </>
  );
}

function PlaceGroup({ title, places, pinned, full }: { title: string; places: PaletteDestination[]; pinned: boolean; full: boolean }) {
  const { palette } = useAppTheme();
  const commands = useCommandPalette();
  return (
    <View role="group" aria-label={title} style={styles.places}>
      <Text accessibilityRole="header" style={[typography.caption, styles.placesTitle, { color: palette.secondaryText }]}>{title}</Text>
      {places.map(place => {
        const current = commands.currentPlace === place.id;
        const canPin = pinned || !full;
        return (
          <View key={place.id} style={styles.placeRow}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={place.title}
              {...({ "aria-current": current ? "page" : undefined } as object)}
              onPress={() => commands.go(place.href)}
              style={state => [styles.place, current ? { backgroundColor: palette.accentSoft } : isHovered(state) ? { backgroundColor: palette.surfaceSecondary } : null]}
            >
              <Text numberOfLines={1} style={[typography.bodySmall, styles.placeText, { color: current ? palette.text : palette.secondaryText, fontWeight: current ? "700" : "400" }]}>{place.title}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pinned ? `Desafixar ${place.title}` : canPin ? `Fixar ${place.title} na barra lateral` : `Fixar ${place.title}: já há ${PINNED_PLACES_LIMIT} telas fixadas`}
              accessibilityState={{ disabled: !canPin }}
              disabled={!canPin}
              onPress={() => commands.togglePin(place.id)}
              style={state => [styles.pin, isHovered(state) && canPin ? { backgroundColor: palette.surfaceSecondary } : null]}
            >
              <Ionicons name={pinned ? "pin" : "pin-outline"} size={15} color={canPin ? palette.secondaryText : palette.border} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** Central de avisos (A3, 10/12/2026) no PC: uma linha acima do sincronismo, com o número de não lidos. */
function SidebarNotices() {
  const { palette } = useAppTheme();
  const notices = useNoticeCenter();
  if (!notices.available) return null;
  const label = notices.unread ? `Avisos: ${notices.unread} ${notices.unread === 1 ? "não lido" : "não lidos"}` : "Avisos";
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => router.push("/notices" as never)}
      style={state => [styles.notices, { borderTopColor: palette.border }, isHovered(state) ? { backgroundColor: palette.surfaceSecondary } : null]}>
      <Ionicons name={notices.unread ? "notifications" : "notifications-outline"} size={18} color={notices.unread ? palette.accent : palette.secondaryText} />
      <Text style={[typography.label, styles.syncText, { color: palette.text }]}>Avisos</Text>
      {notices.unread ? <Text style={[typography.caption, styles.count, { color: palette.onAccent, backgroundColor: palette.accent }]}>{notices.unread > 9 ? "9+" : String(notices.unread)}</Text> : null}
    </Pressable>
  );
}

function SidebarSyncStatus() {
  const { palette } = useAppTheme();
  const sync = useLibrarySync();
  const label = sidebarSyncLabel({
    running: sync.status.running,
    pending: sync.engine.status.pending + sync.status.pendingFiles,
    lastSync: sync.engine.status.lastSync,
    error: sync.status.error || sync.engine.status.error,
  });
  const icon: IconName = sync.status.running ? "sync" : sync.status.error || sync.engine.status.error ? "alert-circle-outline" : "cloud-done-outline";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. Abrir sincronização na Conta`}
      accessibilityHint={PERIODIC_SYNC_HINT}
      onPress={() => router.push("/settings")}
      style={state => [styles.sync, { borderTopColor: palette.border }, isHovered(state) ? { backgroundColor: palette.surfaceSecondary } : null]}
    >
      <Ionicons name={icon} size={18} color={palette.secondaryText} />
      <Text numberOfLines={2} style={[typography.caption, styles.syncText, { color: palette.secondaryText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { width: DESKTOP_SIDEBAR_WIDTH, minWidth: DESKTOP_SIDEBAR_WIDTH, maxWidth: DESKTOP_SIDEBAR_WIDTH, height: "100%", borderRightWidth: 1, paddingTop: space.xl },
  brand: { paddingHorizontal: space.xl, marginBottom: space.lg },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.md, marginBottom: space.lg, paddingHorizontal: space.md, minHeight: 40, borderRadius: radius.md, borderWidth: 1 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: space.sm },
  goTo: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.md, marginBottom: space.sm, paddingHorizontal: space.md, minHeight: 44, borderRadius: radius.md, borderWidth: 1 },
  goToText: { flex: 1 },
  nav: { flex: 1 },
  navContent: { gap: space.xxs, paddingHorizontal: space.md, paddingBottom: space.md },
  places: { marginTop: space.lg, gap: space.xxs },
  placesTitle: { paddingHorizontal: space.md, marginBottom: space.xxs, textTransform: "uppercase", letterSpacing: 0.6 },
  placeRow: { flexDirection: "row", alignItems: "center" },
  place: { flex: 1, minWidth: 0, minHeight: 36, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.md },
  placeText: { minWidth: 0 },
  pin: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  item: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md },
  sync: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.xl, paddingVertical: space.lg, borderTopWidth: 1, minHeight: 56 },
  syncText: { flex: 1 },
  notices: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.xl, minHeight: 44, borderTopWidth: 1 },
  count: { minWidth: 20, paddingHorizontal: 6, borderRadius: 10, textAlign: "center", fontWeight: "700", overflow: "hidden" },
});
