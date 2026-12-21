/**
 * Painel de contas (29/11/2026, pedido do dono): busca, resumo em gráficos que filtram ao toque e a lista. Tocar numa conta abre a
 * visão 360. Resumo e lista vêm do servidor com o mesmo filtro; a tela não calcula nem estima nada.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { numberLabel, planLabel } from '@/src/presentation/i18n/ptBR';
import { AdminSession } from '../domain/contracts';
import { ACCESS_RANGES, ACCOUNT_SORTS, AccountFilters, AccountRow, AccountsPanel, AccountView, BOOK_RANGES, isDefaultAccountView, parseAccountView, SITUATIONS } from '../domain/accounts';
import { AdminError, adminRepository } from '../data/AdminRepository';
import { AdminAccount360 } from './AdminAccount360';
import { Button, dateLabel, Field, Muted, PendingChange, rowStyle } from './components';
import { DataGrid, type GridColumn } from '@/src/presentation/components/DataGrid';
import { SavedViewsBar, useSavedViews } from '@/src/presentation/components/SavedViewsBar';
import { BarFilter, MonthColumns, Panel, SituationBadge } from './panels';

const accountName = (row: AccountRow) => row.display_name || row.username || 'Conta sem nome';

function AccountCell({ row }: { row: AccountRow }) {
  const { palette } = useAppTheme();
  return <View><Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700' }}>{accountName(row)}{row.is_admin ? ' · Administração' : ''}</Text><Text numberOfLines={1} style={{ ...typography.bodySmall, color: palette.secondaryText }}>{[row.username ? `@${row.username}` : '', row.email ?? ''].filter(Boolean).join(' · ')}</Text></View>;
}
function SituationCell({ row }: { row: AccountRow }) {
  const { palette } = useAppTheme();
  return <View style={{ gap: 3 }}><SituationBadge value={row.situation} deleting={row.deleting} />{row.situation === 'paused' ? <Text style={{ ...typography.caption, color: palette.secondaryText }}>{row.until ? `Volta em ${dateLabel(row.until)}` : 'Sem prazo'}</Text> : null}</View>;
}
/** Colunas da grade (Bitlab B2). A ordem é do servidor, pelos botões acima: ordenar só a página enganaria. */
const columns: GridColumn<AccountRow>[] = [
  { id: 'account', label: 'Conta', flex: 3, required: true, text: accountName, render: row => <AccountCell row={row} /> },
  { id: 'situation', label: 'Situação', flex: 2, text: row => row.situation, render: row => <SituationCell row={row} /> },
  { id: 'plan', label: 'Plano', flex: 1, text: row => row.effective_plan ? planLabel(row.effective_plan) : 'Indisponível' },
  { id: 'books', label: 'Livros', flex: 1, text: row => numberLabel(row.books) },
  { id: 'created', label: 'Cadastro', flex: 2, text: row => dateLabel(row.created_at) },
  { id: 'access', label: 'Último login', flex: 2, text: row => row.last_sign_in_at ? dateLabel(row.last_sign_in_at) : 'Nunca entrou' },
];

export function AdminAccounts({ session, ask, reload, onDenied, selected, setSelected, initialStatus }: {
  session: AdminSession; ask: (change: PendingChange) => void; reload: number; onDenied: () => void; selected: string | null; setSelected: (id: string | null) => void;
  /** Aberta por um contador da aba Operação: a lista já vem com esta situação. */
  initialStatus?: AccountFilters['status'];
}) {
  const [filters, setFilters] = useState<AccountFilters>(() => initialStatus ? { status: initialStatus } : {}), [search, setSearch] = useState('');
  const [data, setData] = useState<AccountsPanel | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const { palette } = useAppTheme();
  useEffect(() => {
    if (selected) return;
    const controller = new AbortController(); setLoading(true); setError('');
    void adminRepository.accounts(filters, controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(failure => {
      if (controller.signal.aborted) return;
      setData(null); setError(failure instanceof AdminError ? failure.message : 'Não foi possível consultar as contas.');
      if (failure instanceof AdminError && failure.code === 'denied') onDenied();
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, reload, attempt, selected, onDenied]);
  const apply = (patch: AccountFilters) => { setNotice(''); setFilters(current => ({ ...current, ...patch, page: 0 })); };
  const open = (id: string) => { setNotice(''); setSelected(id); };
  const back = useCallback((message?: string) => { setNotice(message ?? ''); setSelected(null); }, [setSelected]);
  // Vistas salvas: com uma busca digitada nada vira vista. Aberta por um contador, a tela fica no que o contador pediu.
  const view = useMemo(() => filters.search ? null : parseAccountView(filters), [filters]);
  const views = useSavedViews('admin-accounts', parseAccountView, view, useCallback((next: AccountView) => { setSearch(''); setNotice(''); setFilters({ ...next, page: 0 }); return null; }, []), !initialStatus);
  if (selected) return <AdminAccount360 key={selected} id={selected} session={session} ask={ask} reload={reload} onDenied={onDenied} onBack={back} />;

  const filtered = !!(filters.search || filters.status || filters.plan || filters.access || filters.books);
  const summary = data?.summary, total = data?.total ?? 0, page = data?.page ?? 0, pages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 25)));
  const plans = summary ? [...new Set(['free', 'pro', ...Object.keys(summary.plan), ...(filters.plan ? [filters.plan] : [])])] : [];
  return <View style={{ gap: 16 }}>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.success, fontWeight: '700' }}>{notice}</Text> : null}
    <Panel title="Buscar contas" icon="search-outline" basis="100%">
      <View style={[rowStyle, { alignItems: 'flex-end' }]}>
        <View style={{ flexGrow: 1, flexBasis: 240, minWidth: 0 }}><Field label="Nome, usuário, e-mail ou identificador" value={search} onChange={setSearch} /></View>
        <View style={{ paddingBottom: 6 }}><Button title="Pesquisar usuários" icon="search-outline" onPress={() => apply({ search: search.trim() })} /></View>
        {filtered ? <View style={{ paddingBottom: 6 }}><Button title="Limpar filtros" onPress={() => { setSearch(''); setNotice(''); setFilters(current => ({ sort: current.sort })); }} /></View> : null}
      </View>
      <SavedViewsBar state={views} count={data && !loading ? `${numberLabel(total)} ${total === 1 ? 'conta' : 'contas'}` : null} canSave={view !== null && !isDefaultAccountView(view)} />
    </Panel>
    {error ? <Panel title="Consulta indisponível" icon="alert-circle-outline" basis="100%"><Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text><Button title="Tentar de novo" onPress={() => setAttempt(value => value + 1)} /></Panel> : null}
    {!data && loading ? <View accessibilityLabel="Carregando contas" style={{ padding: 32 }}><ActivityIndicator color={palette.accent} /></View> : null}
    {data && summary ? <View style={{ gap: 16, opacity: loading ? 0.6 : 1 }}>
      <View>
        <Text accessibilityRole="header" style={{ ...typography.heading, color: palette.text, fontWeight: '700' }}>Resumo</Text>
        <Muted>{numberLabel(total)} {total === 1 ? 'conta' : 'contas'} {filtered ? 'com os filtros aplicados' : 'no total'}. Toque numa barra para filtrar; toque de novo para limpar.</Muted>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <Panel title="Situação" icon="shield-outline"><BarFilter name="Situação" total={total} selected={filters.status ?? ''} onSelect={id => apply({ status: id as AccountFilters['status'] })} bars={SITUATIONS.map(item => ({ id: item.id, label: item.plural, count: summary.status[item.id] ?? 0 }))} /></Panel>
        <Panel title="Plano" icon="layers-outline"><BarFilter name="Plano" total={total} selected={filters.plan ?? ''} onSelect={id => apply({ plan: id })} bars={plans.map(id => ({ id, label: planLabel(id), count: summary.plan[id] ?? 0 }))} /></Panel>
        <Panel title="Último login" icon="time-outline"><BarFilter name="Último login" total={total} selected={filters.access ?? ''} onSelect={id => apply({ access: id as AccountFilters['access'] })} bars={ACCESS_RANGES.map(item => ({ ...item, count: summary.access[item.id] ?? 0 }))} /></Panel>
        <Panel title="Livros na conta" icon="library-outline"><BarFilter name="Livros na conta" total={total} selected={filters.books ?? ''} onSelect={id => apply({ books: id as AccountFilters['books'] })} bars={BOOK_RANGES.map(item => ({ ...item, count: summary.books[item.id] ?? 0 }))} /></Panel>
        <Panel title="Cadastros por mês" icon="bar-chart-outline" subtitle="Últimos 12 meses"><MonthColumns months={summary.months} /></Panel>
        <Panel title="Contas com mais livros" icon="trophy-outline" subtitle="Toque para abrir a conta">
          {summary.topBooks.length ? summary.topBooks.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Abrir ${item.name}, ${numberLabel(item.books)} livros`} onPress={() => open(item.id)} style={{ minHeight: 44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <Text numberOfLines={1} style={{ color: palette.accent, fontWeight: '600', flexShrink: 1 }}>{item.name}</Text><Text style={{ color: palette.text }}>{numberLabel(item.books)}</Text>
          </Pressable>) : <Muted>Nenhuma conta com livros sincronizados.</Muted>}
        </Panel>
      </View>
      <Panel title="Usuários" icon="people-outline" basis="100%" subtitle="Toque numa conta para abrir a visão 360.">
        <View accessibilityLabel="Ordenar contas" style={rowStyle}>{ACCOUNT_SORTS.map(item => <Button key={item.id} title={item.label} selected={(filters.sort ?? 'recent') === item.id} onPress={() => apply({ sort: item.id })} />)}</View>
        {data.rows.length ? <DataGrid screen="admin-accounts" columns={columns} rows={data.rows} noun={['conta', 'contas']} pageSize={data.rows.length} countText={`${numberLabel(data.rows.length)} nesta página`}
          keyOf={row => row.id} labelOf={row => `Gerenciar ${row.username || row.id}`} onOpen={row => open(row.id)} /> : <Muted>Nenhuma conta encontrada. Ajuste ou limpe os filtros.</Muted>}
        <View style={[rowStyle, { justifyContent: 'space-between' }]}>
          <Muted>Página {numberLabel(page + 1)} de {numberLabel(pages)}</Muted>
          <View style={rowStyle}>
            <Button title="Anterior" accessibilityLabel="Usuários: página anterior" disabled={loading || page === 0} onPress={() => setFilters(current => ({ ...current, page: page - 1 }))} />
            <Button title="Próxima" accessibilityLabel="Usuários: próxima página" disabled={loading || page + 1 >= pages} onPress={() => setFilters(current => ({ ...current, page: page + 1 }))} />
          </View>
        </View>
      </Panel>
    </View> : null}
  </View>;
}
