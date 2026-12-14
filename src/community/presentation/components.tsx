import { trustedAvatar } from "@/src/domain/auth/avatar";
import { appUi } from '@/src/theme/appUi';
import type { PropsWithChildren, ReactNode } from "react";
import { router, type Href } from "expo-router";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, IconButton, type ButtonVariant, type IconName } from "@/src/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import type { LiteraryProfile, ReadingActivity, ReadingStats } from "../domain/models";
import { activityText } from "../domain/progression";
import { useCommunity } from "./CommunityProvider";
import { useFormFactor } from "@/src/presentation/layout/useFormFactor";
import { noActivity } from "./content";

/** Azul-noite e creme da marca, só no destaque de cada página; o resto segue o tema escolhido no app. */
export const brand = { night: "#1B1C30", cream: "#EFE6D6", soft: "#CFC7BA" } as const;

export type CommunitySection = "clubs" | "forums" | "people";
const SECTIONS: Array<{ id: CommunitySection; label: string; href: string }> = [
  { id: "clubs", label: "Clubes", href: "/community" }, { id: "forums", label: "Fóruns", href: "/community/forums" }, { id: "people", label: "Pessoas", href: "/community/people" },
];

/**
 * Página da Comunidade. As três áreas (`section`) mostram as abas internas; as outras têm um único botão de voltar, sempre para a
 * página de cima (`parent`), mesmo abertas por um link. `footer` fica fixo embaixo, ao alcance do polegar.
 */
export function CommunityPage({ title, children, section, parent = "/community", footer, wide = false }: PropsWithChildren<{ title: string; section?: CommunitySection; parent?: string; footer?: ReactNode; /** PC: alarga para cartões em duas colunas (23/11/2026). Conversas ficam na largura de leitura. */ wide?: boolean }>) {
  const { palette } = useAppTheme(), insets = useSafeAreaInsets();
  const desktop = useFormFactor() === "desktop" && wide;
  return <View style={{ flex: 1, backgroundColor: palette.background }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingTop: Math.max(insets.top, 16) }, desktop ? { maxWidth: 1120, paddingHorizontal: 32 } : null]}>
      <View style={styles.header}>
        {!section ? <IconButton icon="arrow-back" label="Voltar" onPress={() => router.dismissTo(parent as Href)} /> : null}
        <Text accessibilityRole="header" style={[appUi.title, { color: palette.text, flex: 1 }]}>{section ? "Comunidade" : title}</Text>
        {section ? <IconButton icon="person-circle-outline" label="Meu perfil literário" onPress={() => router.push("/community/profile" as Href)} /> : null}
      </View>
      {section ? <Tabs label="Áreas da Comunidade" value={section} items={SECTIONS} onChange={id => router.replace(SECTIONS.find(item => item.id === id)!.href as Href)} /> : null}
      {children}
    </ScrollView>
    {footer ? <View style={[styles.footer, { backgroundColor: palette.panel, borderTopColor: palette.border }]}><View style={styles.footerInner}>{footer}</View></View> : null}
  </View>;
}

/** Abas de texto: a atual tem sublinhado e peso, não só cor. */
export function Tabs<T extends string>({ label, value, items, onChange }: { label: string; value: T; items: Array<{ id: T; label: string }>; onChange(id: T): void }) {
  const { palette } = useAppTheme();
  return <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.tabs, { borderBottomColor: palette.border }]}>
    {items.map(item => {
      const selected = item.id === value;
      return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label} aria-selected={selected} accessibilityState={{ selected }} onPress={() => { if (!selected) onChange(item.id); }}
        android_ripple={{ color: palette.border }} style={[styles.tab, { borderBottomColor: selected ? palette.accent : "transparent" }]}>
        <Text style={{ color: selected ? palette.text : palette.secondaryText, fontSize: 15, fontWeight: selected ? "700" : "500" }}>{item.label}</Text>
      </Pressable>;
    })}
  </View>;
}

/** Aviso do resultado de uma ação, lido em voz alta pelo leitor de tela. */
export function Notice({ text }: { text: string | null }) {
  const { palette } = useAppTheme();
  return text ? <Text accessibilityRole="alert" style={[styles.copy, { color: palette.text }]}>{text}</Text> : null;
}

/** Janela para escrever, escolher ou confirmar. O erro aparece nela, e o que foi escrito continua. */
export function Dialog({ title, onClose, busy = false, error = null, actions, children }: PropsWithChildren<{ title: string; onClose(): void; busy?: boolean; error?: string | null; actions: ReactNode }>) {
  const { palette } = useAppTheme(), insets = useSafeAreaInsets();
  const close = () => { if (!busy) onClose(); };
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={[styles.backdrop, { backgroundColor: palette.overlay, paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: palette.panel, borderColor: palette.border }]}>
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.dialogScroll} contentContainerStyle={styles.dialogContent}>
          <Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.text }]}>{title}</Text>
          {children}
          {error ? <Text accessibilityRole="alert" style={[styles.copy, { color: palette.danger }]}>{error}</Text> : null}
        </ScrollView>
        <View style={[styles.dialogActions, { borderTopColor: palette.border }]}>{actions}<Action label="Cancelar" variant="ghost" disabled={busy} onPress={close} /></View>
      </View>
    </View>
  </Modal>;
}

export function Field({ label, value, onChange, busy, multiline = false, maxLength, plain = false, onSubmit }: { label: string; value: string; onChange(value: string): void; busy: boolean; multiline?: boolean; maxLength: number; /** Sem maiúscula nem correção automática (@usuário, código). */ plain?: boolean; onSubmit?(): void }) {
  const { palette } = useAppTheme();
  return <View style={{ gap: 6 }}>
    <Copy>{label}</Copy>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} editable={!busy} multiline={multiline} maxLength={maxLength} onSubmitEditing={onSubmit} {...(plain ? { autoCapitalize: "none" as const, autoCorrect: false } : {})}
      style={[styles.input, { color: palette.text, backgroundColor: palette.input, borderColor: palette.border, minHeight: multiline ? 112 : 48 }]} />
  </View>;
}

/** Uma escolha entre várias: marcada por símbolo e contorno, não por palavras no rótulo. */
export function Choice({ label, detail, selected, disabled = false, onPress }: { label: string; detail?: string; selected: boolean; disabled?: boolean; onPress(): void }) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
    android_ripple={{ color: palette.border }} style={[styles.choice, { borderColor: selected ? palette.accent : palette.border, borderWidth: selected ? 2 : 1, opacity: disabled ? .6 : 1 }]}>
    <View style={[styles.radio, { borderColor: selected ? palette.accent : palette.secondaryText }]}>{selected ? <View style={[styles.radioDot, { backgroundColor: palette.accent }]} /> : null}</View>
    <View style={{ flex: 1, minWidth: 0 }}><Copy>{label}</Copy>{detail ? <Copy secondary>{detail}</Copy> : null}</View>
  </Pressable>;
}

/** Linha que abre outra página. */
export function Row({ title, detail, label, onPress }: { title: string; detail?: string; label?: string; onPress(): void }) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? [title, detail].filter(Boolean).join(". ")} onPress={onPress} android_ripple={{ color: palette.border }}
    style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.border }]}>
    <Text style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>{detail ? <Copy secondary>{detail}</Copy> : null}
  </Pressable>;
}

export function Copy({ children, secondary = false }: PropsWithChildren<{ secondary?: boolean }>) {
  const { palette } = useAppTheme();
  return <Text style={[styles.copy, { color: secondary ? palette.secondaryText : palette.text }]}>{children}</Text>;
}
export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  const { palette } = useAppTheme();
  return <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
    {title && <Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.text }]}>{title}</Text>}{children}
  </View>;
}
export function Action({ label, onPress, disabled = false, variant = "secondary", icon }: { label: string; onPress(): void; disabled?: boolean; variant?: ButtonVariant; icon?: IconName }) {
  return <Button label={label} onPress={onPress} disabled={disabled} variant={variant} icon={icon} />;
}
export function CommunityGate({ children }: PropsWithChildren) {
  const { view, loading, error, refresh } = useCommunity(), { palette } = useAppTheme();
  if (error) return <Card title="Comunidade indisponível"><Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text><Action label="Tentar novamente" onPress={() => void refresh()} /></Card>;
  if (!view) return <View accessibilityLabel="Carregando comunidade" style={{ padding: 24 }}><ActivityIndicator color={palette.text} /></View>;
  return <>{loading && <Copy secondary>Atualizando sua jornada…</Copy>}{children}</>;
}
export function ProfileIdentity({ profile }: { profile: Pick<LiteraryProfile, "displayName" | "username" | "avatar"> }) {
  const { palette } = useAppTheme(), avatar = trustedAvatar(profile.avatar);
  return <View style={styles.identity}>
    {avatar ? <Image source={{ uri: avatar }} accessibilityLabel={`Avatar de ${profile.displayName}`} style={styles.avatar} /> :
      <View style={[styles.avatar, { backgroundColor: palette.surfaceSecondary }]}><Text maxFontSizeMultiplier={1.6} style={{ color: palette.text, fontSize: 24 }}>{profile.displayName[0]?.toUpperCase()}</Text></View>}
    <View style={{ flex: 1, gap: 4 }}><Text style={[styles.name, { color: palette.text }]}>{profile.displayName}</Text><Copy secondary>@{profile.username}</Copy></View>
  </View>;
}
export function Meter({ fraction, label }: { fraction: number; label: string }) {
  const { palette } = useAppTheme();
  return <View style={{ gap: 8 }}><Copy>{label}</Copy><View accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }} style={[styles.track, { backgroundColor: palette.surfaceSecondary }]}>
    <View style={{ height: 6, width: `${Math.round(fraction * 100)}%`, backgroundColor: palette.accent }} />
  </View></View>;
}
export function Stats({ stats }: { stats: ReadingStats }) {
  const { palette } = useAppTheme();
  const values: Array<[string, number | null]> = [["Iniciados", stats.started], ["Lendo agora", stats.reading], ["Concluídos", stats.completed], ["Interrompidos", stats.interrupted], ["Abandonados", stats.abandoned], ["Não iniciados", stats.unread], ["Páginas lidas", stats.pagesRead], ["Dias em sequência", stats.streak]];
  return <View style={styles.stats}>{values.map(([label, value]) => <View key={label} style={styles.stat}>
    <Text style={[styles.statValue, { color: palette.text }]}>{value ?? "—"}</Text><Copy secondary>{label}{value === null ? " · não disponível" : ""}</Copy>
  </View>)}<Copy secondary>Tempo de leitura: {stats.readingSeconds === null ? "não disponível" : `${Math.floor(stats.readingSeconds / 60)} min`}</Copy></View>;
}
export function Timeline({ activities }: { activities: ReadingActivity[] }) {
  return <Card title="Atividade recente">{activities.length ? [...activities].sort((a, b) => b.recordedAt - a.recordedAt || b.id.localeCompare(a.id)).slice(0, 20).map(a =>
    <View key={a.id} style={{ gap: 4, paddingVertical: 6 }}><Copy>{activityText(a)}</Copy><Copy secondary>{a.occurredAt === null ? "Registrado em " : ""}{new Date(a.occurredAt ?? a.recordedAt).toLocaleDateString("pt-BR")}</Copy></View>) : <Copy secondary>{noActivity}</Copy>}</Card>;
}
export const styles = StyleSheet.create({
  page: { alignSelf: "center", width: "100%", maxWidth: 680, paddingHorizontal: 18, paddingBottom: 32, gap: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  tabs: { flexDirection: "row", flexWrap: "wrap", borderBottomWidth: 1 }, tab: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14, borderBottomWidth: 3, marginBottom: -1 },
  footer: { borderTopWidth: 1, paddingHorizontal: 18, paddingVertical: 10 }, footerInner: { width: "100%", maxWidth: 644, alignSelf: "center", gap: 8 },
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  dialog: { width: "100%", maxWidth: 520, maxHeight: "100%", flexShrink: 1, borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  dialogScroll: { flexGrow: 0, flexShrink: 1 }, dialogContent: { padding: 18, gap: 12 },
  dialogActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12, borderTopWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 16, textAlignVertical: "top" },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" }, radioDot: { width: 10, height: 10, borderRadius: 5 },
  row: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 4, minHeight: 64, justifyContent: "center" }, rowTitle: { fontFamily: appUi.title.fontFamily, fontSize: 18, lineHeight: 25, fontWeight: "600" },
  hero: { backgroundColor: brand.night, borderRadius: 18, padding: 20, gap: 10 }, heroTitle: { color: brand.cream, fontFamily: appUi.title.fontFamily, fontSize: 26, lineHeight: 33, fontWeight: "600" },
  heroText: { color: brand.soft, fontSize: 15, lineHeight: 22 }, heroStrong: { color: brand.cream, fontSize: 15, lineHeight: 22, fontWeight: "600" },
  heroAction: { backgroundColor: brand.cream, borderColor: brand.cream, minHeight: 48, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, alignSelf: "flex-start", justifyContent: "center" },
  heroActionText: { color: brand.night, fontSize: 15, fontWeight: "700" },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 18, gap: 10 },
  cardTitle: { fontFamily: appUi.title.fontFamily, fontSize: 19, lineHeight: 26, fontWeight: "600" }, copy: { fontSize: 14, lineHeight: 21 },
  identity: { flexDirection: "row", alignItems: "center", gap: 14 }, avatar: { height: 64, width: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 21, fontWeight: "600" }, track: { height: 6, borderRadius: 3, overflow: "hidden" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 14 }, stat: { width: "45%", minWidth: 110, gap: 4 }, statValue: { fontSize: 24, fontWeight: "600" },
});
