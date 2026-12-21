import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { AppAction } from '@/src/presentation/components/AppUi';
import { AppText } from '@/src/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSourceStore } from '@/src/presentation/stores/sourceStore';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { SourceManagerModal, SourceManagerAction } from '@/src/presentation/components/SourceManagerModal';
import { SourceSummaryRow } from '@/src/presentation/components/SourceSummaryRow';
import { sourceVisibleInAccount, useSourceAccountGeneration, useSourceAccountId } from '@/src/presentation/components/sourcePresentation';

export default function Sources() {
  const accountId = useSourceAccountId(), generation = useSourceAccountGeneration();
  return <SourceList key={`${accountId}:${generation}`} accountId={accountId} />;
}
function SourceList({ accountId }: { accountId: string | null }) {
  const params = useLocalSearchParams<{ add?: string }>();
  // `add=1` abre as opções; `add=drive`/`add=link` (vindos do "+" da Biblioteca) vão direto ao fluxo escolhido.
  const [adding, setAdding] = useState(params.add === '1' || params.add === 'drive' || params.add === 'link');
  useEffect(() => { if (params.add === '1') setAdding(true); }, [params.add]);
  const { palette } = useAppTheme(), insets = useSafeAreaInsets();
  const { sources, legacySources, load, loadError, adoptLegacy } = useSourceStore();
  const [manager, setManager] = useState<{ sourceId: string | null; action: SourceManagerAction; initialKind?: 'google-drive' | 'json' } | null>(null);
  const [loading, setLoading] = useState(true), [review, setReview] = useState(false), [adopting, setAdopting] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; void load().finally(() => { if (alive.current) setLoading(false); }); return () => { alive.current = false; }; }, [load]);
  const current = sources.filter(source => sourceVisibleInAccount(source, accountId));
  const drive = current.find(source => source.kind === 'google-drive');
  const legacy = legacySources.filter(source => !source.ownerId && !current.some(item => item.id === source.id));
  const manage = (sourceId: string, action: SourceManagerAction = 'manage') => setManager({ sourceId, action });
  useEffect(() => {
    if (params.add === 'drive') setManager({ sourceId: null, action: 'manage', initialKind: 'google-drive' });
    else if (params.add === 'link') setManager({ sourceId: null, action: 'manage', initialKind: 'json' });
  }, [params.add]);
  const adopt = () => {
    if (!adopting || busy) return;
    setBusy(true); setError(null);
    void adoptLegacy(adopting).then(() => { if (alive.current) setAdopting(null); }).catch(() => { if (alive.current) setError('Não foi possível vincular esta biblioteca. Os dados foram preservados. Tente novamente.'); }).finally(() => { if (alive.current) setBusy(false); });
  };
  const header = <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.canGoBack() ? router.back() : router.replace('/library' as never)} style={styles.back}><AppText variant="label" tone="accent">← Voltar</AppText></Pressable>
    <AppText variant="title">Minhas fontes</AppText>
    <AppText variant="bodySmall" tone="secondary" style={styles.lead}>Conecte suas bibliotecas e encontre seus livros em um só lugar.</AppText>
    {current.length ? <AppAction label={adding ? 'Ocultar opções de conexão' : 'Adicionar fonte'} icon="add-outline" expanded={adding} onPress={() => setAdding(!adding)} /> : null}
    {adding || !current.length ? <>
    <View style={[styles.provider, { backgroundColor: palette.surface, borderColor: palette.border }]}><View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Ionicons name="logo-google" size={28} color={palette.accent} /><AppText variant="heading">Google Drive</AppText></View><AppText variant="bodySmall" tone="secondary">Cole o link de uma pasta do Google Drive e acesse os seus livros. O Aldus não acessa a sua conta Google.</AppText><Pressable accessibilityRole="button" accessibilityLabel={drive ? 'Gerenciar Google Drive' : 'Adicionar pasta do Google Drive'} onPress={() => drive ? manage(drive.id, 'manage') : setManager({ sourceId: null, action: 'manage', initialKind: 'google-drive' })} style={[styles.add, { backgroundColor: palette.accent }]}><AppText variant="label" tone="onAccent">{drive ? 'Gerenciar Google Drive' : 'Adicionar pasta do Google Drive'}</AppText><Ionicons name="arrow-forward" size={18} color={palette.onAccent} /></Pressable>{drive ? <Pressable accessibilityRole="button" accessibilityLabel="Adicionar outra pasta do Google Drive" onPress={() => setManager({ sourceId: null, action: 'manage', initialKind: 'google-drive' })} style={styles.secondary}><AppText variant="label" tone="accent">Adicionar outra pasta</AppText></Pressable> : null}</View>
    <Pressable accessibilityRole="button" accessibilityLabel="Adicionar biblioteca por link" onPress={() => setManager({ sourceId: null, action: 'manage', initialKind: 'json' })} style={[styles.linkCard, { borderColor: palette.border }]}><Ionicons name="link-outline" size={22} color={palette.accent} /><View style={{ flex: 1, gap: 5 }}><AppText variant="label">Adicionar biblioteca por link</AppText><AppText variant="caption" tone="secondary">Adicione uma biblioteca de livros disponível na internet.</AppText></View><Ionicons name="chevron-forward" size={17} color={palette.secondaryText} /></Pressable>
    <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/search' as never)} style={styles.secondary}><AppText variant="label" tone="accent">Ver catálogos públicos em Descobrir →</AppText></Pressable>
    </> : null}
    {current.length ? <AppText variant="heading" style={styles.listTitle}>Bibliotecas adicionadas</AppText> : null}
    {loadError ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{loadError}</AppText> : null}
  </View>;
  const footer = legacy.length ? <View style={[styles.device, { borderColor: palette.border }]}>
    <AppText variant="subheading" accessibilityRole="header">Bibliotecas deste dispositivo</AppText>
    <AppText variant="caption" tone="secondary">{legacy.length.toLocaleString('pt-BR')} {legacy.length === 1 ? 'cadastro antigo disponível' : 'cadastros antigos disponíveis'}</AppText>
    <AppText variant="caption" tone="secondary">Cadastros antigos ainda não estão vinculados a uma conta. Revise apenas se forem seus.</AppText>
    {!review ? <Pressable accessibilityRole="button" accessibilityLabel="Revisar bibliotecas deste dispositivo" onPress={() => setReview(true)} style={styles.secondary}><AppText variant="label" tone="accent">Revisar bibliotecas deste dispositivo</AppText></Pressable> : <>
      {legacy.map(source => <View key={source.id} style={[styles.legacyRow, { borderTopColor: palette.border }]}><AppText variant="label">{source.name}</AppText>{accountId ? <Pressable accessibilityRole="button" accessibilityLabel={`Usar nesta conta: ${source.name}`} disabled={busy} onPress={() => setAdopting(source.id)} style={styles.secondary}><AppText variant="label" tone="accent">Usar nesta conta</AppText></Pressable> : <AppText variant="caption" tone="secondary">Entre em uma conta para vincular este cadastro.</AppText>}</View>)}
      {adopting ? <View style={[styles.confirm, { backgroundColor: palette.surface }]}><AppText variant="label">Vincular esta biblioteca à sua conta?</AppText><AppText variant="bodySmall" tone="secondary">A configuração e seu catálogo local serão preservados. Nenhum livro será baixado, removido ou transferido entre contas. Confirme apenas se este cadastro é seu.</AppText><Pressable accessibilityRole="button" accessibilityLabel="Confirmar uso da biblioteca nesta conta" disabled={busy} onPress={adopt} style={[styles.add, { backgroundColor: palette.accent, opacity: busy ? .5 : 1 }]}><AppText variant="label" tone="onAccent">{busy ? 'Vinculando…' : 'Confirmar uso nesta conta'}</AppText></Pressable><Pressable accessibilityRole="button" disabled={busy} onPress={() => setAdopting(null)} style={styles.secondary}><AppText variant="label" tone="secondary">Cancelar</AppText></Pressable></View> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setReview(false); setAdopting(null); }} style={styles.secondary}><AppText variant="label" tone="secondary">Ocultar cadastros antigos</AppText></Pressable>
    </>}
    {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
  </View> : null;
  return <View style={{ flex: 1, backgroundColor: palette.background, paddingTop: Math.max(insets.top, 12), paddingBottom: insets.bottom }}>
    {loading ? <View style={styles.header}>{header}<ActivityIndicator color={palette.accent} /></View> : <FlatList data={current} keyExtractor={source => source.id} ListHeaderComponent={header} ListFooterComponent={footer} contentContainerStyle={styles.content} renderItem={({ item }) => <SourceSummaryRow source={item} onManage={manage} />} ListEmptyComponent={<View style={[styles.empty, { backgroundColor: palette.surface, borderColor: palette.border }]}><Ionicons name="library-outline" size={35} color={palette.accent} /><AppText variant="heading">Abra espaço para suas leituras.</AppText><AppText variant="bodySmall" tone="secondary">Adicione sua primeira biblioteca para explorar seus livros com calma. Seus livros já importados continuam na Biblioteca do Aldus.</AppText></View>} />}
    <SourceManagerModal visible={manager !== null} sourceId={manager?.sourceId ?? null} action={manager?.action ?? 'manage'} initialKind={manager?.initialKind} onClose={() => setManager(null)} />
  </View>;
}
const styles = StyleSheet.create({ content: { padding: 18, paddingBottom: 35, width: '100%', maxWidth: 1000, alignSelf: 'center' }, header: { gap: 13, marginBottom: 22 }, back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, lead: { maxWidth: 560 }, listTitle: { marginTop: 10 }, provider: { borderWidth: 1, borderRadius: 13, padding: 18, gap: 14 }, linkCard: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderWidth: 1, borderRadius: 11 }, add: { minHeight: 49, paddingHorizontal: 17, paddingVertical: 12, borderRadius: 9, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }, secondary: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: 8 }, empty: { padding: 23, borderRadius: 13, borderWidth: 1, gap: 13 }, device: { marginTop: 18, padding: 17, borderWidth: 1, borderRadius: 11, gap: 10 }, legacyRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 13, gap: 5 }, confirm: { padding: 15, borderRadius: 10, gap: 13 } });
