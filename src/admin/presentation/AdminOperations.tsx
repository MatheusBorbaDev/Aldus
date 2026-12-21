import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { schoolTeachers } from '@/src/data/schools/SchoolTeacherRepository';
import { failureMessage } from '@/src/domain/errors/failure';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { termLabel } from '@/src/presentation/i18n/ptBR';
import { AdminError, adminRepository } from '../data/AdminRepository';
import type { AccountSituation } from '../domain/accounts';
import { AdminAudit, AdminSection, AdminSession, canAdmin, SECTION_PERMISSION } from '../domain/contracts';
import { OPERATION_ROWS, OperationId, situationTally, SUGGESTION_LIMIT, Tally, tallyLabel } from '../domain/operations';
import { watchProblemTally } from '../domain/vestibularWatch';
import { Button, dateLabel, Label, Muted } from './components';
import { Panel } from './panels';

type State = { tally: Tally | null } | { error: string };

/**
 * O que espera decisão agora e onde decidir (C3). Cada consulta é independente: uma que falha não apaga as outras. Daqui nada é alterado;
 * as ações continuam em cada tela, uma a uma, com motivo, confirmação e auditoria. O servidor confere a permissão de cada consulta.
 */
export function AdminOperations({ session, sections, reload, onOpen, onDenied }: {
  session: AdminSession; sections: readonly AdminSection[]; reload: number; onOpen(section: AdminSection, status?: AccountSituation): void; onDenied(): void;
}) {
  const { palette } = useAppTheme();
  const [states, setStates] = useState<Partial<Record<OperationId, State>>>({});
  const [audit, setAudit] = useState<AdminAudit[] | { error: string } | null>(null);
  const denied = useRef(onDenied); denied.current = onDenied;
  const can = (section: AdminSection) => sections.includes(section) && canAdmin(session, SECTION_PERMISSION[section]);
  const rows = OPERATION_ROWS.filter(row => can(row.section)), seesAudit = can('audit');
  // A fila de denúncias pode trazer conversa privada: o servidor pede o segundo fator recente até para ler.
  const reportsLocked = !session.recentMfa, wanted = rows.map(row => row.id).join();

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, has = (id: OperationId) => wanted.split(',').includes(id);
    setStates({}); setAudit(null);
    const run = (ids: OperationId[], query: () => Promise<(Tally | null)[]>) => {
      if (!ids.some(has)) return;
      query().then(values => { if (!signal.aborted) setStates(current => ({ ...current, ...Object.fromEntries(ids.map((id, index) => [id, { tally: values[index] }])) })); })
        .catch(failure => {
          if (signal.aborted) return;
          const error = failureMessage(failure, 'Consulta indisponível.');
          setStates(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, { error }])) }));
          if (failure instanceof AdminError && failure.code === 'denied') denied.current();
        });
    };
    if (!reportsLocked) run(['reports'], async () => { const found = await adminRepository.communityReports('open', 0, signal); return [{ count: found.rows.length, atLeast: found.more }]; });
    run(['teachers'], async () => [{ count: (await schoolTeachers.adminList('pending')).length, atLeast: false }]);
    run(['suggestions', 'alerts', 'watch'], async () => { const found = await adminRepository.read('vestibular', {}, signal); return [{ count: found.suggestions.length, atLeast: found.suggestions.length >= SUGGESTION_LIMIT }, { count: found.alerts.length, atLeast: false }, watchProblemTally(found, Date.now())]; });
    run(['paused', 'banned'], async () => { const found = await adminRepository.accounts({}, signal); return [situationTally(found, 'paused'), situationTally(found, 'banned')]; });
    if (seesAudit) adminRepository.read('audit', {}, signal).then(found => { if (!signal.aborted) setAudit(found.rows.slice(0, 5)); })
      .catch(failure => { if (!signal.aborted) setAudit({ error: failureMessage(failure, 'Consulta indisponível.') }); });
    return () => controller.abort();
  }, [reload, reportsLocked, seesAudit, wanted]);

  return <View style={styles.page}>
    <Panel title="Para ver agora" icon="file-tray-full-outline" subtitle="Toque para abrir a lista. Nada é alterado aqui." basis="100%">
      <View style={styles.grid}>{rows.map(row => {
        const locked = row.id === 'reports' && reportsLocked, state = states[row.id], failed = !!state && 'error' in state;
        const value = locked ? 'Pede o código' : !state ? 'Consultando…' : failed ? 'Indisponível' : tallyLabel(state.tally);
        const open = !!state && !failed && !!state.tally?.count;
        return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`${row.label}: ${value}. Abrir a lista`} onPress={() => onOpen(row.section, row.status)} android_ripple={{ color: palette.surfaceSecondary }}
          style={[styles.tile, { borderColor: open ? palette.accent : palette.border, backgroundColor: palette.surface }]}>
          <View style={styles.fill}>
            <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>{row.label}</Text>
            <Text accessibilityLiveRegion="polite" style={[locked || !state || failed || !state.tally ? styles.word : styles.number, { color: palette.text }]}>{value}</Text>
            {failed ? <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>{state.error}</Text> : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.secondaryText} />
        </Pressable>;
      })}</View>
    </Panel>
    {seesAudit ? <Panel title="Últimas ações na auditoria" icon="list-outline" subtitle="Últimos 30 dias" basis="100%">
      {audit === null ? <Muted>Consultando…</Muted> : !Array.isArray(audit) ? <Muted>{audit.error}</Muted> : !audit.length ? <Muted>Nenhuma ação no período.</Muted>
        : audit.map((item, index) => <View key={item.id ?? index} style={[styles.event, { borderColor: palette.border }]}><Label>{termLabel(item.action)} · {termLabel(item.outcome)}</Label><Muted>{dateLabel(item.occurred_at)}</Muted></View>)}
      <View style={styles.action}><Button title="Abrir a auditoria" icon="list-outline" onPress={() => onOpen('audit')} /></View>
    </Panel> : null}
  </View>;
}

const styles = StyleSheet.create({
  page: { gap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 220, minWidth: 0, minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 14 },
  fill: { flex: 1, minWidth: 0, gap: 4 },
  number: { ...typography.title, fontWeight: '700' },
  word: { ...typography.body, fontWeight: '600' },
  event: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  action: { flexDirection: 'row', marginTop: 10 },
});
