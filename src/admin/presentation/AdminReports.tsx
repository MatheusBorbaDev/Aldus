import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { newLibraryId } from '@/src/domain/entities/libraryId';
import { termLabel } from '@/src/presentation/i18n/ptBR';
import { AdminError, adminRepository } from '../data/AdminRepository';
import { CommunityReportRow, CommunityReports, reasonLabel, REPORT_ACTIONS, REPORT_FAILURE_TEXT, REPORT_KINDS, ReportAction, ReportStatus } from '../domain/reports';
import { Button, Card, dateLabel, Field, Label, Muted, rowStyle } from './components';
import { failureMessage } from '@/src/domain/errors/failure';

/**
 * Fila de denúncias da Comunidade (30/11/2026). Mostra só o que foi denunciado, nunca quem denunciou. Ler e decidir exigem o segundo
 * fator recente, conferido de novo no servidor. Para agir sobre a pessoa, abre a conta dela em Usuários.
 */
export function AdminReports({ enabled, owner, reload, onDenied, onOpenAccount }: { enabled: boolean; owner: boolean; reload: number; onDenied(): void; onOpenAccount(id: string): void }) {
  const [status, setStatus] = useState<ReportStatus>('open'), [page, setPage] = useState(0), [again, setAgain] = useState(0);
  const [data, setData] = useState<CommunityReports | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [pending, setPending] = useState<{ row: CommunityReportRow; action: ReportAction } | null>(null);
  const denied = useRef(onDenied); denied.current = onDenied;
  useEffect(() => {
    setData(null); setError('');
    if (!enabled) return;
    const controller = new AbortController();
    adminRepository.communityReports(status, page, controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(failure => {
      if (controller.signal.aborted) return;
      setError(failureMessage(failure, 'Consulta indisponível.'));
      if (failure instanceof AdminError && failure.code === 'denied') denied.current();
    });
    return () => controller.abort();
  }, [enabled, status, page, reload, again]);
  const show = (next: ReportStatus) => { setStatus(next); setPage(0); setNotice(''); };
  const close = useCallback((refresh: boolean, revalidate: boolean) => { setPending(null); if (revalidate) denied.current(); else if (refresh) setAgain(value => value + 1); }, []);

  if (!enabled) return <Card title="Confirme o código do autenticador"><Muted>Uma denúncia pode trazer uma conversa privada de clube. Para ler a fila, confirme o código do autenticador acima.</Muted></Card>;
  return <View>
    <View style={[rowStyle, { marginBottom: 12 }]}>
      <Button title="Abertas" selected={status === 'open'} onPress={() => show('open')} />
      <Button title="Encerradas" selected={status === 'closed'} onPress={() => show('closed')} />
    </View>
    {notice ? <Label>{notice}</Label> : null}
    {error ? <Card title="Não foi possível abrir a fila"><Muted>{error}</Muted><Button title="Tentar novamente" onPress={() => setAgain(value => value + 1)} /></Card>
      : !data ? <Muted>Consultando denúncias…</Muted>
      : !data.rows.length ? <Muted>{status === 'open' ? 'Nenhuma denúncia aberta.' : 'Nenhuma denúncia encerrada.'}</Muted>
      : data.rows.map(row => {
        const person = row.author ? `@${row.author.username ?? 'sem_usuario'}` : null, locked = !!row.author?.protected && !owner;
        return <Card key={`${row.kind}:${row.target}`} title={REPORT_KINDS[row.kind]}>
          {row.content ? <>
            {row.content.title ? <Label>{row.content.title}</Label> : null}
            {row.content.body ? <Label>{row.content.body}</Label> : null}
            <Muted>{[person ? `${person} · conta: ${termLabel(row.author!.status)}` : null, row.content.createdAt ? `publicado em ${dateLabel(row.content.createdAt)}` : null].filter(Boolean).join(' · ')}</Muted>
            {row.content.hidden ? <Muted>Oculta pela moderação.</Muted> : null}
            {row.content.removed ? <Muted>Já removida por quem escreveu ou por quem cuida da conversa.</Muted> : null}
          </> : <Muted>Esta publicação não existe mais. Ela foi apagada com a conta, com o clube ou com a turma.</Muted>}
          <Muted>{`${row.total} ${row.total === 1 ? 'denúncia' : 'denúncias'}${row.total > row.reports.length ? `; as ${row.reports.length} mais recentes:` : ':'}`}</Muted>
          {row.reports.map((item, index) => <View key={index}><Label>{reasonLabel(item.reason)}{item.details ? `: ${item.details}` : ''}</Label><Muted>{dateLabel(item.createdAt)}</Muted></View>)}
          {locked ? <Muted>Só o proprietário decide sobre quem é da administração.</Muted> : null}
          <View style={rowStyle}>
            {row.content && row.kind !== 'profile' && !locked ? <Button title={REPORT_ACTIONS[row.content.hidden ? 'restore' : 'hide'].label} onPress={() => { setNotice(''); setPending({ row, action: row.content!.hidden ? 'restore' : 'hide' }); }} /> : null}
            {status === 'open' && !locked ? <Button title={REPORT_ACTIONS.close.label} onPress={() => { setNotice(''); setPending({ row, action: 'close' }); }} /> : null}
            {row.author ? <Button title={`Abrir conta de ${person}`} onPress={() => onOpenAccount(row.author!.id)} /> : null}
          </View>
        </Card>;
      })}
    {data && (page > 0 || data.more) ? <View style={rowStyle}>
      <Button title="Página anterior" disabled={page === 0} onPress={() => setPage(page - 1)} />
      <Button title="Próxima página" disabled={!data.more} onPress={() => setPage(page + 1)} />
    </View> : null}
    {pending ? <Decision key={`${pending.row.kind}:${pending.row.target}:${pending.action}`} row={pending.row} action={pending.action} onClose={close}
      onDone={message => { setPending(null); setNotice(message); setAgain(value => value + 1); }} /> : null}
  </View>;
}

function Decision({ row, action, onClose, onDone }: { row: CommunityReportRow; action: ReportAction; onClose(refresh: boolean, revalidate: boolean): void; onDone(message: string): void }) {
  const { palette } = useAppTheme(), text = REPORT_ACTIONS[action];
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  // Tentar de novo com o mesmo motivo é o mesmo pedido; outro motivo é outro pedido.
  const request = useRef<{ reason: string; id: string } | null>(null), stale = useRef(false), denied = useRef(false), controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const close = () => { if (!busy) onClose(stale.current, denied.current); };
  async function submit() {
    if (request.current?.reason !== reason) request.current = { reason, id: newLibraryId() };
    const run = new AbortController(); controller.current = run;
    setBusy(true); setError('');
    try {
      const result = await adminRepository.communityModerate(request.current.id, row.kind, row.target, action, row.revision, row.latest, reason, run.signal);
      if (run.signal.aborted) return;
      if (result.ok) { onDone(text.done); return; }
      setError(REPORT_FAILURE_TEXT[result.code]);
      if (result.code === 'forbidden_or_mfa') denied.current = true; else if (result.code !== 'rate_limit') stale.current = true;
    } catch {
      if (run.signal.aborted) return;
      stale.current = true;
      setError('O servidor não respondeu, então não dá para saber se a decisão foi gravada. Tentar de novo não repete a ação.');
    }
    if (!run.signal.aborted) setBusy(false);
  }
  return <Modal visible transparent animationType="fade" onRequestClose={close}><View style={styles.scrim}>
    <ScrollView accessibilityViewIsModal keyboardShouldPersistTaps="handled" style={[styles.dialog, { backgroundColor: palette.surface, borderColor: palette.border }]} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={{ ...typography.heading, color: palette.text, fontWeight: '600' }}>{text.label}</Text>
      <Label>{text.detail}</Label>
      <Field label="Motivo interno (mínimo 8 caracteres, só na auditoria)" value={reason} onChange={value => { if (!busy) setReason(value); }} />
      {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, lineHeight: 22 }}>{error}</Text> : null}
      <View style={rowStyle}>
        <Button title={busy ? 'Enviando…' : text.label} accessibilityLabel={`Confirmar: ${text.label}`} danger={action === 'hide'} disabled={busy || reason.trim().length < 8 || reason.length > 500} onPress={() => void submit()} />
        <Button title="Cancelar" disabled={busy} onPress={close} />
      </View>
    </ScrollView>
  </View></Modal>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 560, maxHeight: '92%', flexGrow: 0, borderWidth: 1, borderRadius: 14 },
  content: { padding: 20, gap: 8 },
});
