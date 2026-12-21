import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import { AuthGuard } from '@/src/presentation/components/AuthGuard';
import { SettingsGroup, SettingsLayout } from '@/src/presentation/components/SettingsLayout';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { schoolTeachers } from '@/src/data/schools/SchoolTeacherRepository';
import { SchoolNetwork, TEACHER_STATUS_TEXT, TeacherRequest, teacherRequestProblem } from '@/src/domain/schools/teacherRequest';
import { SCHOOL_CLASSES_ENABLED, SCHOOLS_ENABLED } from '@/src/domain/schools/schoolsFeature';
import { router } from 'expo-router';
import { failureMessage } from '@/src/domain/errors/failure';

/** Para professores (03/12/2026, Escolas etapa 1): pedido para criar turmas, aprovado pelo Aldus. Escola pública pode ganhar o plano grátis. */
function TeacherRequestScreen() {
  const { palette } = useAppTheme();
  const [current, setCurrent] = useState<TeacherRequest | null | undefined>(undefined), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState(''), [schoolName, setSchoolName] = useState(''), [network, setNetwork] = useState<SchoolNetwork>('public');
  const [city, setCity] = useState(''), [state, setState] = useState(''), [message, setMessage] = useState('');
  useEffect(() => {
    let live = true;
    schoolTeachers.mine().then(found => {
      if (!live) return;
      setCurrent(found);
      if (found) { setFullName(found.fullName); setSchoolName(found.schoolName); setNetwork(found.network); setCity(found.city); setState(found.state); setMessage(found.message); }
    }).catch(failure => { if (live) { setCurrent(null); setError(failureMessage(failure, 'Não foi possível carregar.')); } });
    return () => { live = false; };
  }, []);
  const form = { fullName, schoolName, network, city, state, message }, problem = teacherRequestProblem(form);
  const send = async () => {
    if (problem || busy) return;
    setBusy(true); setError('');
    try { setCurrent(await schoolTeachers.request(form)); } catch (failure) { setError(failureMessage(failure, 'Não foi possível enviar.')); }
    finally { setBusy(false); }
  };
  const input = { color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, minHeight: 44, fontSize: typography.body.fontSize };
  const field = (label: string, value: string, onChange: (value: string) => void, extra: object = {}) => (
    <View style={{ gap: 6 }}><Text style={{ color: palette.text }}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} editable={!busy && current?.status !== 'approved'} style={input} placeholderTextColor={palette.secondaryText} {...extra} /></View>);
  return <SettingsLayout title="Para professores">
    <Text style={{ color: palette.text }}>Professores aprovados criam turmas, enviam livros, acompanham a leitura da sala e promovem campeonatos de flashcards. Escolas públicas aprovadas usam o Aldus de graça.</Text>
    {current === undefined ? <Text style={{ color: palette.secondaryText }}>Carregando…</Text> : null}
    {current ? <View accessibilityRole="summary" style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, gap: 4 }}>
      <Text style={{ color: palette.text, fontWeight: '700' }}>{TEACHER_STATUS_TEXT[current.status]}</Text>
      {current.status === 'approved' && current.publicPlan ? <Text style={{ color: palette.secondaryText }}>Escola pública: plano grátis liberado.</Text> : null}
      {current.status === 'approved' && SCHOOL_CLASSES_ENABLED ? <Pressable accessibilityRole="button" accessibilityLabel="Ir para as turmas" onPress={() => router.push('/schools' as never)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: palette.accent, fontWeight: '700' }}>Ir para as turmas</Text></Pressable> : null}
    </View> : null}
    {current !== undefined && current?.status !== 'approved' ? <SettingsGroup title={current ? 'Corrigir e pedir de novo' : 'Pedir para ser professor'}>
      <View style={{ gap: 12, paddingVertical: 12 }}>
        {field('Seu nome completo', fullName, setFullName, { maxLength: 120, autoComplete: 'name' })}
        {field('Nome da escola', schoolName, setSchoolName, { maxLength: 160 })}
        <View accessibilityRole="radiogroup" accessibilityLabel="Rede da escola" style={{ flexDirection: 'row', gap: 8 }}>
          {([['public', 'Pública'], ['private', 'Particular']] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: network === value }}
            onPress={() => setNetwork(value)} style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: network === value ? palette.accent : palette.border, backgroundColor: network === value ? palette.accentSoft : 'transparent' }}>
            <Text style={{ color: palette.text }}>{label}</Text></Pressable>)}
        </View>
        {field('Cidade da escola', city, setCity, { maxLength: 80 })}
        {field('Estado (UF)', state, value => setState(value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)), { autoCapitalize: 'characters', placeholder: 'Por exemplo, SC' })}
        {field('Mensagem (opcional): turmas, disciplina, o que pretende ler', message, setMessage, { maxLength: 600, multiline: true, style: { ...input, minHeight: 88, textAlignVertical: 'top' } })}
        <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>Seu nome, escola, cidade e mensagem são vistos só pela equipe do Aldus para aprovar o pedido.</Text>
        {problem && (fullName || schoolName || city || state) ? <Text style={{ color: palette.secondaryText }}>{problem}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Enviar pedido" accessibilityState={{ disabled: !!problem || busy }} disabled={!!problem || busy} onPress={() => void send()}
          style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: problem || busy ? palette.border : palette.accent }}>
          <Text style={{ color: problem || busy ? palette.secondaryText : palette.onAccent, fontWeight: '700' }}>{busy ? 'Enviando…' : 'Enviar pedido'}</Text>
        </Pressable>
      </View>
    </SettingsGroup> : null}
  </SettingsLayout>;
}

function SchoolsSoon() {
  const { palette } = useAppTheme();
  return <SettingsLayout title="Para professores"><Text style={{ color: palette.text }}>As turmas para professores estão chegando ao Aldus.</Text></SettingsLayout>;
}

export default function TeacherRoute() {
  return <AuthGuard>{SCHOOLS_ENABLED ? <TeacherRequestScreen /> : <SchoolsSoon />}</AuthGuard>;
}
