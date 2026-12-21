/** Peças do painel de contas (29/11/2026): cartão com ícone, selo de situação, barras clicáveis e colunas por mês. */
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { numberLabel } from '@/src/presentation/i18n/ptBR';
import { AccountSituation, situationLabel } from '../domain/accounts';

type Icon = ComponentProps<typeof Ionicons>['name'];

export function Panel({ title, icon, subtitle, basis = 300, action, children }: PropsWithChildren<{ title: string; icon: Icon; subtitle?: string; basis?: number | '100%'; action?: ReactNode }>) {
  const { palette } = useAppTheme();
  return <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }, basis === '100%' ? styles.full : { flexGrow: 1, flexShrink: 1, flexBasis: basis }]}>
    <View style={styles.head}>
      <Ionicons name={icon} size={19} color={palette.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
        {subtitle ? <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
    {children}
  </View>;
}

/** Situação sempre escrita; a cor só reforça. */
export function SituationBadge({ value, deleting = false }: { value: AccountSituation; deleting?: boolean }) {
  const { palette } = useAppTheme();
  const tone = deleting || value === 'banned' ? palette.danger : value === 'active' ? palette.success : palette.secondaryText;
  return <View style={[styles.badge, { borderColor: tone }]}>
    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone }} />
    <Text style={{ ...typography.bodySmall, color: palette.text, fontWeight: '600' }}>{deleting ? 'Exclusão incompleta' : situationLabel(value)}</Text>
  </View>;
}

export interface Bar { id: string; label: string; count: number }
/** Barras com o valor escrito. Tocar filtra; tocar de novo limpa. */
export function BarFilter({ name, bars, total, selected, onSelect }: { name: string; bars: Bar[]; total: number; selected: string; onSelect: (id: string) => void }) {
  const { palette } = useAppTheme();
  const maximum = Math.max(1, ...bars.map(bar => bar.count));
  return <View style={{ gap: 4 }}>{bars.map(bar => {
    const active = selected === bar.id, share = total ? Math.round(bar.count / total * 100) : 0;
    return <Pressable key={bar.id} accessibilityRole="button" accessibilityState={{ selected: active }}
      accessibilityLabel={`${name}: ${bar.label}, ${numberLabel(bar.count)} (${share}%)`} onPress={() => onSelect(active ? '' : bar.id)}
      style={[styles.bar, { backgroundColor: active ? palette.accentSoft : 'transparent', borderColor: active ? palette.accent : 'transparent' }]}>
      <View style={styles.barText}>
        <Text style={{ color: palette.text, flexShrink: 1, fontWeight: active ? '700' : '400' }}>{bar.label}</Text>
        <Text style={{ color: palette.text, fontWeight: '600' }}>{numberLabel(bar.count)} <Text style={{ color: palette.secondaryText, fontWeight: '400' }}>({share}%)</Text></Text>
      </View>
      <View style={[styles.track, { backgroundColor: palette.surfaceSecondary }]}>
        {bar.count ? <View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, bar.count / maximum * 100)}%`, backgroundColor: palette.accent }} /> : null}
      </View>
    </Pressable>;
  })}</View>;
}

const monthName = (month: string, long = false) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' }).replace('.', '');
export function MonthColumns({ months }: { months: { month: string; count: number }[] }) {
  const { palette } = useAppTheme();
  const maximum = Math.max(1, ...months.map(item => item.count));
  return <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, minHeight: 190 }}>{months.map(item =>
    <View key={item.month} accessible accessibilityLabel={`${monthName(item.month, true)}: ${numberLabel(item.count)} cadastros`} style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 4 }}>
      <Text style={{ ...typography.caption, color: palette.text, fontWeight: '600' }}>{item.count ? numberLabel(item.count) : ''}</Text>
      <View style={{ width: '100%', maxWidth: 32, height: Math.max(item.count ? 4 : 1, item.count / maximum * 125), borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: item.count ? palette.accent : palette.border }} />
      <Text numberOfLines={1} style={{ ...typography.overline, color: palette.secondaryText }}>{monthName(item.month)}</Text>
    </View>)}</View>;
}

/** Linha "rótulo: valor" da visão 360. */
export function Fact({ label, children }: PropsWithChildren<{ label: string }>) {
  const { palette } = useAppTheme();
  return <View style={styles.fact}>
    <Text style={{ color: palette.secondaryText, flexShrink: 1 }}>{label}</Text>
    <Text selectable style={{ color: palette.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>{children}</Text>
  </View>;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 14, padding: 18, gap: 14, minWidth: 0 },
  // Sem flexBasis: numa coluna, 100% viraria altura e deixaria o cartão com um vazio embaixo.
  full: { width: '100%' },
  head: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' },
  title: { ...typography.subheading, fontWeight: '700' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  bar: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, gap: 6, justifyContent: 'center' },
  barText: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, paddingVertical: 3 },
});
