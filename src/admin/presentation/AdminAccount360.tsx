/**
 * Visão 360 de uma conta (29/11/2026): situação e ações no topo, depois acesso, plano, biblioteca, sincronização e histórico em
 * cartões. Só metadados e contagens; nenhum título, nota ou arquivo da pessoa.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { dateTimeInputFromIso, dateTimeInputToIso, numberLabel, planLabel, termLabel } from '@/src/presentation/i18n/ptBR';
import { appUi } from '@/src/theme/appUi';
import { AdminSession, AdminUserDetail, canAdmin } from '../domain/contracts';
import { AccountAction, accountActions, AccountOverview } from '../domain/accounts';
import { AdminError, adminRepository } from '../data/AdminRepository';
import { AccountActionDialog, ACTION_TEXT } from './AccountActionDialog';
import { Button, bytes, dateLabel, Field, Label, Muted, PendingChange, rowStyle } from './components';
import { Fact, Panel, SituationBadge } from './panels';

const LIBRARY_KINDS: [string, string][] = [['book', 'Livros'], ['progress', 'Registros de progresso'], ['highlight', 'Grifos'], ['bookmark', 'Marcadores'], ['organization', 'Registros de organização']];

export function AdminAccount360({ id, session, ask, reload, onDenied, onBack }: {
  id: string; session: AdminSession; ask: (change: PendingChange) => void; reload: number; onDenied: () => void; onBack: (message?: string) => void;
}) {
  const { palette } = useAppTheme();
  const [loaded, setLoaded] = useState<{ detail: AdminUserDetail; overview: AccountOverview } | null>(null);
  const [error, setError] = useState(''), [attempt, setAttempt] = useState(0), [notice, setNotice] = useState('');
  // As ações só valem para os dados desta consulta. Calculado no desenho da tela: um efeito deixaria um instante com a revisão antiga.
  const [settled, setSettled] = useState(''), query = `${id}:${reload}:${attempt}`;
  const [action, setAction] = useState<AccountAction | null>(null), [more, setMore] = useState(false);
  const [endsAt, setEndsAt] = useState(() => dateTimeInputFromIso(new Date(Date.now() + 30 * 86400000).toISOString())), [feature, setFeature] = useState('premium_future'), [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const controller = new AbortController(); setError('');
    void Promise.all([adminRepository.read('user', { id }, controller.signal), adminRepository.accountOverview(id, controller.signal)]).then(([detail, overview]) => {
      if (controller.signal.aborted) return;
      if (detail) setLoaded({ detail, overview }); else { setLoaded(null); setError('Conta não encontrada.'); }
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setLoaded(null); setError(failure instanceof AdminError ? failure.message : 'Não foi possível abrir esta conta.');
      if (failure instanceof AdminError && failure.code === 'denied') onDenied();
    }).finally(() => { if (!controller.signal.aborted) setSettled(query); });
    return () => controller.abort();
  }, [id, reload, attempt, query, onDenied]);
  const back = <View style={{ alignSelf: 'flex-start' }}><Button title="Voltar para a lista" icon="arrow-back-outline" onPress={() => onBack()} /></View>;
  if (!loaded) return <View style={{ gap: 16 }}>{back}{error
    ? <Panel title="Conta indisponível" icon="alert-circle-outline" basis="100%"><Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text><Button title="Tentar de novo" onPress={() => setAttempt(value => value + 1)} /></Panel>
    : <View accessibilityLabel="Carregando conta" style={{ padding: 32 }}><ActivityIndicator color={palette.accent} /></View>}</View>;

  const { detail, overview } = loaded, account = detail.account, name = account.displayName || account.username || 'Conta sem nome';
  const actions = accountActions(session, overview), expiry = dateTimeInputToIso(endsAt), validExpiry = !!expiry && Date.parse(expiry) > Date.now(), locked = settled !== query || !session.recentMfa;
  const request = (title: string, description: string, command: PendingChange['command']) => ask({ title, description, target: id, revision: detail.revision, command });
  const buttonText = (item: AccountAction) => item === 'pause' && overview.situation === 'paused' ? 'Alterar pausa' : item === 'delete' && overview.deleting ? 'Concluir exclusão' : ACTION_TEXT[item].button;
  return <View style={{ gap: 16 }}>
    {back}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.success, fontWeight: '700' }}>{notice}</Text> : null}
    <Panel title="Visão 360" icon="person-circle-outline" basis="100%">
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={[appUi.title, { color: palette.text }]}>{name}</Text>
        <Muted>{[account.username ? `@${account.username}` : 'Sem nome de usuário', account.email].filter(Boolean).join(' · ')}</Muted>
      </View>
      <View style={rowStyle}><SituationBadge value={overview.situation} deleting={overview.deleting} />
        {overview.situation === 'paused' ? <Muted>{overview.until ? `Volta em ${dateLabel(overview.until)}` : 'Sem prazo para voltar'}</Muted> : null}</View>
      {overview.restrictedAt ? <Muted>Desde {dateLabel(overview.restrictedAt)} · Mensagem para a pessoa: {overview.message || 'nenhuma'}</Muted> : null}
      {overview.deleting ? <Text accessibilityRole="alert" style={{ color: palette.danger, lineHeight: 22 }}>A exclusão começou e não terminou. Parte dos dados pode já ter sido apagada. A conta segue bloqueada e só o proprietário pode concluir.</Text> : null}
      {actions.length ? <View style={rowStyle}>{actions.map(item => <Button key={item} title={buttonText(item)} danger={item === 'ban' || item === 'delete'} disabled={locked} onPress={() => { setNotice(''); setAction(item); }} />)}</View>
        : <Muted>{overview.protected ? 'Conta da administração ou a sua própria: ações bloqueadas.' : 'Você não tem permissão para alterar esta conta.'}</Muted>}
      {actions.length && !session.recentMfa ? <Muted>Confirme o código de segurança no alto da página para liberar as ações.</Muted> : null}
      {session.role === 'OWNER' && !overview.protected && (overview.situation === 'active' || overview.situation === 'disabled') ? <Muted>Para excluir, primeiro pause ou bana a conta.</Muted> : null}
    </Panel>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
      <Panel title="Acesso" icon="log-in-outline"><Fact label="E-mail">{account.emailVerified ? 'Verificado' : 'Não verificado'}</Fact><Fact label="Cadastro">{dateLabel(account.createdAt)}</Fact><Fact label="Último login">{account.lastSignInAt ? dateLabel(account.lastSignInAt) : 'Nunca entrou'}</Fact><Muted>Identificador: {id}</Muted></Panel>
      <Panel title="Plano" icon="card-outline"><Fact label="Plano atual">{detail.effectivePlan ? planLabel(detail.effectivePlan.id, detail.effectivePlan.name) : 'Indisponível'}</Fact><Fact label="Assinatura">{detail.subscription ? `${planLabel(detail.subscription.plan_id)} · ${termLabel(detail.subscription.status)}` : 'Indisponível'}</Fact><Fact label="Origem">{termLabel(detail.subscription?.grant_source)}</Fact><Fact label="Vence em">{detail.subscription ? detail.subscription.ends_at ? dateLabel(detail.subscription.ends_at) : 'Sem vencimento' : 'Indisponível'}</Fact></Panel>
      <Panel title="Biblioteca" icon="library-outline" subtitle="Só quantidades; o conteúdo é privado.">{LIBRARY_KINDS.map(([kind, label]) => <Fact key={kind} label={label}>{numberLabel(overview.library[kind] ?? 0)}</Fact>)}</Panel>
      <Panel title="Armazenamento e sincronização" icon="cloud-outline"><Fact label="Espaço usado">{bytes(detail.usage.storageBytes)}</Fact>{detail.effectivePlan ? <Fact label="Limite do plano">{`${bytes(detail.effectivePlan.storage_bytes)} · ${numberLabel(detail.effectivePlan.synced_books)} livros`}</Fact> : null}<Fact label="Arquivos">{numberLabel(detail.usage.objects)}</Fact><Fact label="Última sincronização">{detail.sync.lastAcceptedAt ? dateLabel(detail.sync.lastAcceptedAt) : 'Nenhuma'}</Fact><Muted>Falhas de sincronização não são medidas.</Muted></Panel>
    </View>
    <Panel title="Histórico da administração" icon="list-outline" basis="100%">{detail.history.length ? detail.history.map((item, index) => <View key={index} style={{ borderLeftWidth: 3, borderColor: item.outcome === 'success' ? palette.accent : palette.border, paddingLeft: 12, paddingVertical: 4 }}><Label>{termLabel(item.action)} · {termLabel(item.outcome)}</Label><Muted>{dateLabel(item.occurred_at)}{item.reason ? ` · ${item.reason}` : ''}</Muted></View>) : <Muted>Nenhuma ação registrada para esta conta.</Muted>}</Panel>
    {canAdmin(session, 'subscriptions.manage') && overview.situation === 'active' ? <Panel title="Benefícios" icon="gift-outline" basis="100%" action={<Button title={more ? 'Ocultar benefícios' : 'Gerenciar benefícios'} expanded={more} onPress={() => setMore(value => !value)} />}>
      {more ? <>
        <Muted>Concessões manuais não são vendas. Reduzir o plano não apaga livros nem progresso.</Muted>
        <Field label="Expiração do benefício (DD/MM/AAAA HH:mm, UTC)" value={endsAt} onChange={setEndsAt} />
        <View style={rowStyle}>
          <Button title="Conceder Pro temporário" disabled={locked || !validExpiry} onPress={() => request('Concessão manual de Pro', 'Benefício temporário sem cobrança. O servidor confirmará a conta ativa e a expiração.', { action: 'benefit', payload: { mode: 'grant', endsAt: expiry ?? '' } })} />
          <Button title="Revogar benefício Pro" disabled={locked} onPress={() => request('Revogar benefício', 'O plano efetivo retorna ao Gratuito. Leitura local, sincronização básica e dados históricos são preservados.', { action: 'benefit', payload: { mode: 'revoke' } })} />
        </View>
        <Field label="Permissão adicional (prefixo premium_)" value={feature} onChange={setFeature} />
        <View style={rowStyle}><Button title={enabled ? 'Permissão: permitir' : 'Permissão: revogar'} onPress={() => setEnabled(value => !value)} />
          <Button title="Preparar concessão premium" disabled={locked || !validExpiry || !/^premium_[a-z0-9_]+$/.test(feature)} onPress={() => request('Alterar permissão adicional', 'A concessão não altera direitos básicos gratuitos e não implementa o recurso premium por si só.', { action: 'entitlement', payload: { feature, enabled, endsAt: expiry ?? '' } })} /></View>
        {Object.entries(detail.features).map(([key, value]) => <Muted key={key}>{termLabel(key)}: {value ? 'permitido' : 'desligado'}</Muted>)}
        {detail.entitlements.map(item => <Muted key={item.feature}>{termLabel(item.feature)}: {item.enabled ? 'permitido' : 'revogado'} · {dateLabel(item.endsAt)}</Muted>)}
      </> : null}
    </Panel> : null}
    {action ? <AccountActionDialog key={action} action={action} account={overview} revision={detail.revision} onClose={() => setAction(null)} onStale={() => setAttempt(value => value + 1)} onDenied={onDenied}
      onDone={(message, deleted) => { setAction(null); if (deleted) onBack(message); else { setNotice(message); setAttempt(value => value + 1); } }} /> : null}
  </View>;
}
