/**
 * Painel de contas (29/11/2026, pedido do dono): busca, resumo em gráficos que filtram ao toque e a lista. Tocar numa conta abre a
 * visão 360. Resumo e lista vêm do servidor com o mesmo filtro; a tela não calcula nem estima nada.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { numberLabel, planLabel } from '@/src/presentation/i18n/ptBR';
import { AdminSession } from '../domain/contracts';
import { ACCESS_RANGES, AccountFilters, AccountRow, AccountSort, AccountsPanel, BOOK_RANGES, SITUATIONS } from '../domain/accounts';
import { AdminError, adminRepository } from '../data/AdminRepository';
import { AdminAccount360 } from './AdminAccount360';
import { Button, dateLabel, Field, Muted, PendingChange, rowStyle } from './components';
import { BarFilter, MonthColumns, Panel, SituationBadge } from './panels';

const SORTS: { id: AccountSort; label: string }[] = [
  { id: 'recent', label: 'Mais novas' }, { id: 'oldest', label: 'Mais antigas' }, { id: 'name', label: 'Nome' }, { id: 'access', label: 'Último acesso' }, { id: 'books', label: 'Mais livros' },
];
const accountName = (row: AccountRow) => row.display_name || row.username || 'Conta sem nome';

export function AdminAccounts({ session, ask, reload, onDenied, selected, setSelected }: {
  session: AdminSession; ask: (change: PendingChange) => void; reload: number; onDenied: () => void; selected: string | null; setSelected: (id: string | null) => void;
}) {
  const [filters, setFilters] = useState<AccountFilters>({}), [search, setSearch] = useState('');
  const [data, setData] = useState<AccountsPanel | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const { width } = useWindowDimensions(), { palette } = useAppTheme(), wide = width >= 1200;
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
  if (selected) return <AdminAccount360 key={selected} id={selected} session={session} ask={ask} reload={reload} onDenied={onDenied} onBack={back} />;

  const filtered = !!(filters.search || filters.status || filters.plan || filters.access || filters.books);
  const summary = data?.summary, total = data?.total ?? 0, page = data?.page ?? 0, pages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 25)));
  const plans = summary ? [...new Set(['free', 'pro', ...Object.keys(summary.plan)])] : [];
  const cell = (flex: number) => ({ flex: wide ? flex : undefined, minWidth: 0 });
  return <View style={{ gap: 16 }}>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: palette.success, fontWeight: '700' }}>{notice}</Text> : null}
    <Panel title="Buscar contas" icon="search-outline" basis="100%">
      <View style={[rowStyle, { alignItems: 'flex-end' }]}>
        <View style={{ flexGrow: 1, flexBasis: 240, minWidth: 0 }}><Field label="Nome, usuário, e-mail ou identificador" value={search} onChange={setSearch} /></View>
        <View style={{ paddingBottom: 6 }}><Button title="Pesquisar usuários" icon="search-outline" onPress={() => apply({ search: search.trim() })} /></View>
        {filtered ? <View style={{ paddingBottom: 6 }}><Button title="Limpar filtros" onPress={() => { setSearch(''); setNotice(''); setFilters(current => ({ sort: current.sort })); }} /></View> : null}
      </View>
    </Panel>
    {error ? <Panel title="Consulta indisponível" icon="alert-circle-outline" basis="100%"><Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text><Button title="Tentar de novo" onPress={() => setAttempt(value => value + 1)} /></Panel> : null}
    {!data && loading ? <View accessibilityLabel="Carregando contas" style={{ padding: 32 }}><ActivityIndicator color={palette.accent} /></View> : null}
    {data && summary ? <View style={{ gap: 16, opacity: loading ? 0.6 : 1 }}>
      <View>
        <Text accessibilityRole="header" style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>Resumo</Text>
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
        <View accessibilityLabel="Ordenar contas" style={rowStyle}>{SORTS.map(item => <Button key={item.id} title={item.label} selected={(filters.sort ?? 'recent') === item.id} onPress={() => apply({ sort: item.id })} />)}</View>
        <View>
          {wide && data.rows.length ? <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: palette.surfaceSecondary, borderRadius: 8 }}>
            {([['Conta', 3], ['Situação', 2], ['Plano', 1], ['Livros', 1], ['Cadastro', 2], ['Último login', 2]] as const).map(([label, flex]) => <Text key={label} style={{ flex, color: palette.secondaryText, fontSize: 12, fontWeight: '700' }}>{label}</Text>)}<View style={{ width: 18 }} />
          </View> : null}
          {data.rows.map(row => <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Gerenciar ${row.username || row.id}`} onPress={() => open(row.id)}
            style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: wide ? 12 : 6, paddingHorizontal: 12, paddingVertical: 14, borderBottomWidth: 1, borderColor: palette.border }}>
            <View style={cell(3)}><Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700' }}>{accountName(row)}{row.is_admin ? ' · Administração' : ''}</Text><Text numberOfLines={1} style={{ color: palette.secondaryText, fontSize: 13 }}>{[row.username ? `@${row.username}` : '', row.email ?? ''].filter(Boolean).join(' · ')}</Text></View>
            <View style={[cell(2), { gap: 3 }]}><SituationBadge value={row.situation} deleting={row.deleting} />{row.situation === 'paused' ? <Text style={{ color: palette.secondaryText, fontSize: 12 }}>{row.until ? `Volta em ${dateLabel(row.until)}` : 'Sem prazo'}</Text> : null}</View>
            <View style={cell(1)}><Text style={{ color: palette.text }}>{wide ? '' : 'Plano: '}{row.effective_plan ? planLabel(row.effective_plan) : 'Indisponível'}</Text></View>
            <View style={cell(1)}><Text style={{ color: palette.text }}>{wide ? '' : 'Livros: '}{numberLabel(row.books)}</Text></View>
            <View style={cell(2)}><Text style={{ color: palette.text, fontSize: 13 }}>{wide ? '' : 'Cadastro: '}{dateLabel(row.created_at)}</Text></View>
            <View style={cell(2)}><Text style={{ color: palette.text, fontSize: 13 }}>{wide ? '' : 'Último login: '}{row.last_sign_in_at ? dateLabel(row.last_sign_in_at) : 'Nunca entrou'}</Text></View>
            {wide ? <Ionicons name="chevron-forward" size={18} color={palette.secondaryText} /> : null}
          </Pressable>)}
          {!data.rows.length ? <Muted>Nenhuma conta encontrada. Ajuste ou limpe os filtros.</Muted> : null}
        </View>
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
