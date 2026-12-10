import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AuthGuard } from '@/src/presentation/components/AuthGuard';
import { SettingsLayout } from '@/src/presentation/components/SettingsLayout';
import { SchoolBox, SchoolButton, SchoolCheck, SchoolChoice, SchoolField, SchoolText } from '@/src/presentation/components/schools/SchoolUi';
import { schoolClasses } from '@/src/data/schools/SchoolClassRepository';
import { schoolTeachers } from '@/src/data/schools/SchoolTeacherRepository';
import { AgeGroup, ClassSummary, joinProblem, STUDENT_SHARE_TEXT } from '@/src/domain/schools/classes';
import { SCHOOL_CLASSES_ENABLED } from '@/src/domain/schools/schoolsFeature';
import { failureMessage } from '@/src/domain/errors/failure';

/** Turmas (03/12/2026): entrar por código (13 anos ou mais, com consentimento), criar turma (professor aprovado) e a lista. */
export function ClassesScreen() {
  const [classes, setClasses] = useState<ClassSummary[] | null>(null), [teacher, setTeacher] = useState(false), [error, setError] = useState('');
  const [code, setCode] = useState(''), [age, setAge] = useState<AgeGroup | null>(null), [guardian, setGuardian] = useState(false), [consent, setConsent] = useState(false);
  const [name, setName] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      const [mine, request] = await Promise.all([schoolClasses.mine(), schoolTeachers.mine().catch(() => null)]);
      setClasses(mine); setTeacher(request?.status === 'approved');
    } catch (failure) { setClasses([]); setError(failureMessage(failure, 'Não foi possível carregar.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (work: () => Promise<string | void>) => {
    setBusy(true); setError('');
    try { const target = await work(); if (target) router.push(`/schools/class/${target}` as never); await load(); }
    catch (failure) { setError(failureMessage(failure, 'Não foi possível concluir.')); }
    finally { setBusy(false); }
  };
  const problem = joinProblem(code, age, guardian, consent);
  return <SettingsLayout title="Turmas">
    {error ? <SchoolText role="alert">{error}</SchoolText> : null}
    {classes === null ? <SchoolText muted>Carregando…</SchoolText> : null}
    {classes?.map(item => <SchoolBox key={item.id} title={item.name}>
      <SchoolText muted>{item.role === 'teacher' ? `Você é o professor · ${item.members ?? 0} ${item.members === 1 ? 'aluno' : 'alunos'} · código ${item.inviteCode}` : `Professor: ${item.teacher}`}</SchoolText>
      <SchoolButton label={`Abrir ${item.name}`} kind="secondary" onPress={() => router.push(`/schools/class/${item.id}` as never)} />
    </SchoolBox>)}
    <SchoolBox title="Entrar numa turma">
      <SchoolField label="Código da turma" value={code} onChange={value => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} placeholder="8 letras e números" />
      <SchoolChoice<AgeGroup> label="Sua idade" value={age} onChange={setAge} options={[['13-17', 'De 13 a 17 anos'], ['18+', '18 anos ou mais']]} />
      <SchoolText muted>Turmas são para quem tem 13 anos ou mais.</SchoolText>
      {age === '13-17' ? <SchoolCheck label="Meu responsável sabe que estou entrando nesta turma." value={guardian} onChange={setGuardian} /> : null}
      <SchoolText muted>{STUDENT_SHARE_TEXT}</SchoolText>
      <SchoolCheck label="Entendi e aceito." value={consent} onChange={setConsent} />
      {problem && code ? <SchoolText muted>{problem}</SchoolText> : null}
      <SchoolButton label="Entrar na turma" disabled={!!problem || busy} onPress={() => void run(() => schoolClasses.join(code, age as AgeGroup, guardian))} />
    </SchoolBox>
    {teacher ? <SchoolBox title="Criar turma">
      <SchoolField label="Nome da turma" value={name} onChange={setName} maxLength={80} placeholder="Por exemplo, 8º ano A — Literatura" />
      <SchoolButton label="Criar turma" disabled={name.trim().length < 3 || busy} onPress={() => void run(async () => (await schoolClasses.create(name.trim())).id)} />
    </SchoolBox> : <View />}
  </SettingsLayout>;
}

export default function ClassesRoute() {
  return <AuthGuard>{SCHOOL_CLASSES_ENABLED ? <ClassesScreen /> : <SettingsLayout title="Turmas"><SchoolText>As turmas estão chegando ao Aldus.</SchoolText></SettingsLayout>}</AuthGuard>;
}
