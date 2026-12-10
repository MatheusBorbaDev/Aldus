import { useCallback, useEffect, useRef, useState } from 'react';
import { Switch, View } from 'react-native';
import { Button, Card, dateLabel, Field, Label, Muted, rowStyle } from './components';
import { schoolTeachers } from '@/src/data/schools/SchoolTeacherRepository';
import { AdminTeacherRequest } from '@/src/domain/schools/teacherRequest';
import { newLibraryId } from '@/src/domain/entities/libraryId';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { failureMessage } from '@/src/domain/errors/failure';

type Filter = 'pending' | 'approved' | 'rejected';
const FILTERS: Array<{ value: Filter; label: string }> = [{ value: 'pending', label: 'Pedidos' }, { value: 'approved', label: 'Aprovados' }, { value: 'rejected', label: 'Recusados' }];

/**
 * Professores (03/12/2026, Escolas etapa 1): o dono aprova quem pede para ser professor e decide se a escola pública ganha o plano grátis.
 * Toda decisão tem motivo e vai para a auditoria; uma mudança feita em outra aba é recusada pela revisão.
 */
export function AdminTeachers({ enabled, reload }: { enabled: boolean; reload: number }) {
  const { palette } = useAppTheme();
  const [filter, setFilter] = useState<Filter>('pending'), [rows, setRows] = useState<AdminTeacherRequest[] | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({}), [publicPlan, setPublicPlan] = useState<Record<string, boolean>>({});
  // Só a consulta mais recente vale (auditoria 08/12/2026, B44): trocar de aba rápido não deixa a lista da aba anterior chegar depois.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const run = ++latest.current;
    setError(''); setRows(null);
    try { const found = await schoolTeachers.adminList(filter); if (run === latest.current) setRows(found); }
    catch (failure) { if (run !== latest.current) return; setRows([]); setError(failureMessage(failure, 'Não foi possível carregar.')); }
  }, [filter]);
  useEffect(() => { void load(); }, [load, reload]);

  const decide = async (row: AdminTeacherRequest, decision: 'approve' | 'reject' | 'revoke') => {
    const reason = (reasons[row.userId] ?? '').trim();
    if (reason.length < 8) { setNotice('Escreva o motivo (pelo menos 8 letras).'); return; }
    setBusy(true); setNotice('');
    try {
      const result = await schoolTeachers.adminDecide({ requestId: newLibraryId(), userId: row.userId, revision: row.revision, decision,
        publicPlan: decision === 'approve' && row.network === 'public' && publicPlan[row.userId] === true, reason });
      setNotice(result.ok ? (decision === 'approve' ? `@${row.username ?? 'conta'} aprovado.` : decision === 'reject' ? 'Pedido recusado.' : 'Aprovação retirada.')
        : result.code === 'conflict' ? 'O pedido mudou em outra janela. Atualize e revise.' : 'O servidor recusou a decisão.');
      await load();
    } catch (failure) { setNotice(failureMessage(failure, 'Não foi possível decidir.')); }
    finally { setBusy(false); }
  };

  return <Card title="Professores">
   <Muted>Só professor aprovado cria turmas. Na aprovação, marque o plano grátis apenas para escola pública. A decisão vai para a auditoria.</Muted>
   <View style={rowStyle}>{FILTERS.map(item => <Button key={item.value} title={item.label} disabled={filter === item.value} onPress={() => setFilter(item.value)} />)}</View>
   {error ? <Muted>{error}</Muted> : null}
   {notice ? <Label>{notice}</Label> : null}
   {rows === null ? <Muted>Carregando…</Muted> : rows.length === 0 ? <Muted>Nada por aqui.</Muted> : rows.map(row => (
    <View key={row.userId} style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: palette.border, gap: 6 }}>
     <Label>{row.fullName} · @{row.username ?? 'sem nome de usuário'}</Label>
     <Muted>{`${row.schoolName} (${row.network === 'public' ? 'pública' : 'particular'}) · ${row.city}/${row.state} · pedido em ${dateLabel(row.requestedAt)}`}</Muted>
     {row.message ? <Muted>{`“${row.message}”`}</Muted> : null}
     {row.status === 'approved' ? <Muted>{row.publicPlan ? 'Com o plano grátis de escola pública.' : 'Sem o plano grátis.'}</Muted> : null}
     <Field label={`Motivo da decisão sobre ${row.fullName}`} value={reasons[row.userId] ?? ''} onChange={value => setReasons(current => ({ ...current, [row.userId]: value }))} />
     {row.status !== 'approved' && row.network === 'public' ? <View style={[rowStyle, { alignItems: 'center' }]}>
      <Switch accessibilityLabel={`Plano grátis de escola pública para ${row.fullName}`} value={publicPlan[row.userId] === true} onValueChange={value => setPublicPlan(current => ({ ...current, [row.userId]: value }))} />
      <Muted>Plano grátis de escola pública</Muted>
     </View> : null}
     <View style={rowStyle}>
      {row.status !== 'approved' ? <Button title={`Aprovar ${row.fullName}`} disabled={!enabled || busy} onPress={() => void decide(row, 'approve')} /> : null}
      {row.status === 'pending' ? <Button title={`Recusar ${row.fullName}`} disabled={!enabled || busy} onPress={() => void decide(row, 'reject')} /> : null}
      {row.status === 'approved' ? <Button title={`Retirar aprovação de ${row.fullName}`} disabled={!enabled || busy} onPress={() => void decide(row, 'revoke')} /> : null}
     </View>
    </View>
   ))}
  </Card>;
}
