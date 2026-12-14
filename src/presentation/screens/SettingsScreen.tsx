import { useState } from 'react';
import { router } from 'expo-router';
import { MOTION_CUES_SUPPORTED } from '../components/MotionCuesControl';
import { Linking, StyleSheet, View } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/AppThemeContext';
import { usePublicSettings } from '../contexts/PublicSettingsContext';
import { ReaderSettingsPanel } from '../components/ReaderSettingsPanel';
import { SettingsGroup, SettingsLayout, SettingsLink } from '../components/SettingsLayout';
import { AdminEntry } from '@/src/admin/presentation/AdminEntry';
import { SCHOOL_CLASSES_ENABLED, SCHOOLS_ENABLED } from '@/src/domain/schools/schoolsFeature';
import { getAppMetadata } from '@/src/legal/appMetadata';
import { FIRST_STEPS_KEY, screenTipsStore, tipsKey } from '@/src/data/local/ScreenTipsStore';
import { SCREEN_TIPS } from '@/src/help/screenTips';
import { AppText, ListRow, radius, space } from '@/src/ui';

/** Iniciais para o avatar: só do nome informado; sem nome, um marcador neutro. */
function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
}

/** Aba Conta: perfil no topo e ajustes agrupados por intenção. */
export default function SettingsScreen() {
  const { profile, user } = useAuth(), { palette } = useAppTheme();
  const [readerVisible, setReaderVisible] = useState(false), metadata = getAppMetadata();
  const { communityEnabled, supportUrl } = usePublicSettings().settings;
  const [tips, setTips] = useState<'shown' | 'failed' | null>(null);
  const showTips = () => { setTips(null); void screenTipsStore.reset([FIRST_STEPS_KEY, ...Object.keys(SCREEN_TIPS).map(tipsKey)]).then(() => setTips('shown'), () => setTips('failed')); };
  const go = (path: string) => router.push(path as never);
  const name = profile?.display_name || profile?.username || 'Leitor';
  return <><SettingsLayout title="Conta" back={false} help="account">
    <View style={[styles.profile, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
        <AppText variant="heading" tone="accent" maxFontSizeMultiplier={1.4}>{initials(profile?.display_name || profile?.username)}</AppText>
      </View>
      <View style={styles.profileText}>
        <AppText variant="subheading" numberOfLines={1}>{name}</AppText>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>{profile?.username ? `@${profile.username}` : user ? 'Sua conta Aldus' : 'Leitura no dispositivo'}</AppText>
      </View>
    </View>
    <SettingsGroup title="Conta e plano">
      <SettingsLink title="Minha conta" description="Perfil, e-mail e senha" icon="person-circle-outline" onPress={() => go('/account')} />
      <SettingsLink title="Meu Plano" description="Recursos e franquias" icon="layers-outline" onPress={() => go('/plan')} />
      <SettingsLink title="Sincronização" description="Biblioteca entre dispositivos" icon="cloud-outline" onPress={() => go('/preferences?section=sync')} />
    </SettingsGroup>
    <SettingsGroup title="Leitura e aparência">
      <SettingsLink title="Preferências do leitor" description="Fonte, margens e tema do livro" icon="book-outline" onPress={() => setReaderVisible(true)} />
      <SettingsLink title="Tema do aplicativo" description="Seis paletas; claro, escuro ou do sistema" icon="color-palette-outline" onPress={() => go('/preferences?section=appearance')} />
      {MOTION_CUES_SUPPORTED ? <SettingsLink title="Conforto durante a leitura" icon="leaf-outline" onPress={() => go('/preferences?section=comfort')} /> : null}
    </SettingsGroup>
    <SettingsGroup title="Fontes de livros">
      <SettingsLink title="Minhas bibliotecas" description="Google Drive e bibliotecas por link" icon="albums-outline" onPress={() => go('/sources')} />
    </SettingsGroup>
    {communityEnabled ? <SettingsGroup title="Comunidade"><SettingsLink title="Comunidade literária" icon="people-outline" onPress={() => go('/community')} /></SettingsGroup> : null}
    {SCHOOLS_ENABLED ? <SettingsGroup title="Escolas">{SCHOOL_CLASSES_ENABLED ? <SettingsLink title="Para escolas" description="O que o Aldus oferece à sala de aula" icon="library-outline" onPress={() => go('/schools/about')} /> : null}{SCHOOL_CLASSES_ENABLED ? <SettingsLink title="Turmas" description="Entrar com o código do professor ou abrir as suas turmas" icon="school-outline" onPress={() => go('/schools')} /> : null}<SettingsLink title="Para professores" description="Turmas, livros da sala e campeonatos; grátis para escolas públicas" icon="easel-outline" onPress={() => go('/schools/teacher')} /></SettingsGroup> : null}
    {/* Apoio (03/12/2026, texto aprovado pelo dono): só aparece com o link preenchido no painel. */}
    {supportUrl ? <SettingsGroup title="Apoie o Aldus"><SettingsLink title="Apoie o Aldus" description="O Aldus é independente e gratuito durante o beta. Se ele faz parte das suas leituras, você pode apoiar o projeto com qualquer valor." icon="heart-outline" onPress={() => void Linking.openURL(supportUrl).catch(() => undefined)} /></SettingsGroup> : null}
    <SettingsGroup title="Privacidade e informações">
      <SettingsLink title="Ajuda e feedback" icon="chatbubble-ellipses-outline" onPress={() => go('/support')} />
      <SettingsLink title="Mostrar as dicas de novo" icon="bulb-outline" onPress={showTips}
        description={tips === 'shown' ? 'Pronto. As dicas voltaram.' : tips === 'failed' ? 'Não deu para mostrar de novo. Tente outra vez.' : 'As dicas da Biblioteca, de Descobrir, do Estudo e das anotações voltam a aparecer.'} />
      <SettingsLink title="Diagnóstico" description="Versão, sincronização e espaço, para copiar ao suporte" icon="pulse-outline" onPress={() => go('/diagnostics')} />
      <SettingsLink title="Exportar" description="Grifos e notas, lista da biblioteca, tempo de leitura e organização" icon="download-outline" onPress={() => go('/export')} />
      <SettingsLink title="Privacidade e Dados" description="Exportar ou apagar seus dados" icon="shield-checkmark-outline" onPress={() => go('/legal/data')} />
      <SettingsLink title="O que esperar desta beta" description="Limites desta fase de testes e como nos ajudar" icon="flask-outline" onPress={() => go('/beta')} />
      <SettingsLink title="Legal e informações" description="Sobre o Aldus, termos, privacidade e licenças." icon="information-circle-outline" onPress={() => go('/legal')} />
    </SettingsGroup>
    <AdminEntry compact />
    <ListRow title={`Versão ${metadata.version} · build ${metadata.build}${metadata.revision ? ` · ${metadata.revision}` : ""}`} icon="pricetag-outline" onPress={() => go('/legal/version')} />
  </SettingsLayout><ReaderSettingsPanel visible={readerVisible} panelMode="appearance" onClose={() => setReaderVisible(false)} /></>;
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  profileText: { flex: 1, minWidth: 0, gap: space.xxs },
});
