/**
 * Pausar, banir, reativar, desfazer banimento e excluir (29/11/2026). Mostra a consequência, pede o motivo interno e, nas ações sem
 * volta simples, o nome da conta digitado. O servidor confere tudo de novo. Tentar de novo com os mesmos dados usa o mesmo
 * identificador; mudar qualquer campo cria outro.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { newLibraryId } from '@/src/domain/entities/libraryId';
import { appUi } from '@/src/theme/appUi';
import { AccountAction, AccountOverview, ACCOUNT_FAILURE_TEXT, accountConfirmation, PauseLength, pauseUntil } from '../domain/accounts';
import { adminRepository } from '../data/AdminRepository';
import { Button, Field, Label, Muted, rowStyle } from './components';

export const ACTION_TEXT: Record<AccountAction, { button: string; title: string; confirm: string; detail: string; done: string }> = {
  pause: { button: 'Pausar conta', title: 'Pausar conta', confirm: 'Pausar conta', done: 'Conta pausada.', detail: 'A pessoa perde o acesso até o fim do prazo ou até alguém reativar. Nada é apagado. Livros já abertos sem internet podem continuar no aparelho até ele se conectar.' },
  ban: { button: 'Banir conta', title: 'Banir conta', confirm: 'Banir conta', done: 'Conta banida.', detail: 'A pessoa perde o acesso sem prazo para voltar. Nada é apagado. Só o proprietário pode desfazer. O e-mail fica ocupado enquanto a conta existir.' },
  reactivate: { button: 'Reativar conta', title: 'Reativar conta', confirm: 'Reativar conta', done: 'Conta reativada.', detail: 'A pessoa volta a usar o Aldus com tudo o que tinha.' },
  unban: { button: 'Desfazer banimento', title: 'Desfazer banimento', confirm: 'Desfazer banimento', done: 'Banimento desfeito.', detail: 'A pessoa volta a usar o Aldus com tudo o que tinha.' },
  delete: { button: 'Excluir conta', title: 'Excluir conta para sempre', confirm: 'Excluir para sempre', done: 'Conta excluída.', detail: 'Apaga do servidor o login, os livros, as notas, os grifos e o progresso. Não dá para desfazer. Cópias no aparelho da pessoa continuam lá. O mesmo e-mail poderá criar uma conta nova. O registro na auditoria permanece.' },
};
const LENGTHS: { id: PauseLength; label: string }[] = [{ id: '7', label: '7 dias' }, { id: '30', label: '30 dias' }, { id: 'date', label: 'Escolher data' }, { id: 'none', label: 'Sem prazo' }];

export function AccountActionDialog({ action, account, revision, onClose, onDone, onStale, onDenied }: {
  action: AccountAction; account: AccountOverview; revision: number; onClose: () => void;
  onDone: (message: string, deleted: boolean) => void; onStale: () => void; onDenied: () => void;
}) {
  const { palette } = useAppTheme();
  const text = ACTION_TEXT[action], expected = accountConfirmation(action, account.handle), writes = action === 'pause' || action === 'ban';
  const [length, setLength] = useState<PauseLength>('7'), [day, setDay] = useState('');
  const [message, setMessage] = useState(writes ? account.message : ''), [reason, setReason] = useState(''), [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // O prazo "7 dias" é fixado no primeiro envio: repetir com outro horário seria outro pedido.
  const pending = useRef<{ key: string; id: string; until: string | null } | null>(null);
  const controller = useRef<AbortController | null>(null), stale = useRef(false), denied = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  const until = action === 'pause' ? pauseUntil(length, day) : null;
  const ready = reason.trim().length >= 8 && reason.length <= 500 && message.length <= 500 && typed === expected && until !== undefined;
  const close = () => { if (busy) return; onClose(); if (denied.current) onDenied(); else if (stale.current) onStale(); };
  async function submit() {
    if (busy || !ready || until === undefined) return;
    const key = JSON.stringify([length, day, message, reason]);
    if (pending.current?.key !== key) pending.current = { key, id: newLibraryId(), until };
    const request = pending.current, run = new AbortController(); controller.current = run;
    setBusy(true); setError('');
    try {
      const result = action === 'delete'
        ? await adminRepository.deleteAccount(request.id, account.id, revision, reason, typed, run.signal)
        : await adminRepository.moderate(request.id, action, account.id, revision, request.until, writes ? message : '', reason, typed, run.signal);
      if (run.signal.aborted) return;
      if (result.ok) { onDone(text.done, action === 'delete'); return; }
      setError(ACCOUNT_FAILURE_TEXT[result.code]);
      if (['conflict', 'state', 'deleting', 'incomplete'].includes(result.code)) stale.current = true;
      // Revalidar agora desmontaria o painel e apagaria o que foi escrito: fica para quando a janela fechar.
      if (result.code === 'forbidden_or_mfa') denied.current = true;
    } catch {
      if (run.signal.aborted) return;
      stale.current = true;
      setError('O servidor não respondeu, então não dá para saber se a ação foi concluída. Tentar de novo não repete a ação.');
    } finally { if (!run.signal.aborted) setBusy(false); }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={close}><View style={styles.scrim}>
    <ScrollView accessibilityViewIsModal keyboardShouldPersistTaps="handled" style={[styles.dialog, { backgroundColor: palette.surface, borderColor: palette.border }]} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={[appUi.sectionTitle, { color: palette.text }]}>{text.title}</Text>
      <Label>Conta: {account.handle}</Label>
      <Text style={{ color: action === 'delete' ? palette.danger : palette.text, lineHeight: 22 }}>{text.detail}</Text>
      {action === 'pause' ? <><Label>Duração da pausa</Label><View style={rowStyle}>{LENGTHS.map(item => <Button key={item.id} title={item.label} selected={length === item.id} disabled={busy} onPress={() => setLength(item.id)} />)}</View>
        {length === 'date' ? <><Field label="Último dia da pausa (DD/MM/AAAA)" value={day} onChange={setDay} />{day.length >= 10 && until === undefined ? <Muted>Use uma data futura válida, em até 5 anos.</Muted> : null}</> : null}</> : null}
      {writes ? <><Field label="Mensagem para a pessoa (opcional, ela vai ler)" value={message} onChange={setMessage} multiline /><Muted>{message.length} de 500 caracteres.</Muted></> : null}
      <Field label="Motivo interno (mínimo 8 caracteres, só na auditoria)" value={reason} onChange={setReason} />
      {expected ? <Field label={`Para confirmar, digite: ${expected}`} value={typed} onChange={setTyped} /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, lineHeight: 22 }}>{error}</Text> : null}
      <View style={rowStyle}><Button title={busy ? 'Enviando…' : text.confirm} accessibilityLabel={`Confirmar: ${text.confirm}`} danger={action === 'ban' || action === 'delete'} disabled={busy || !ready} onPress={() => void submit()} /><Button title="Voltar" disabled={busy} onPress={close} /></View>
    </ScrollView>
  </View></Modal>;
}
const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 600, maxHeight: '92%', flexGrow: 0, borderWidth: 1, borderRadius: 14 },
  content: { padding: 20, gap: 8 },
});
