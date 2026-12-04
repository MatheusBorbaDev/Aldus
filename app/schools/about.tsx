import { router } from 'expo-router';
import { SettingsLayout } from '@/src/presentation/components/SettingsLayout';
import { SchoolBox, SchoolButton, SchoolText } from '@/src/presentation/components/schools/SchoolUi';

/** Para escolas (03/12/2026, texto aprovado pelo dono): o que o Aldus oferece à sala de aula e o caminho para ser professor. */
export const FOR_SCHOOLS_TEXT = 'O Aldus leva a leitura para a sala de aula. O professor cria a turma, escolhe os livros, acompanha quanto cada aluno leu e promove campeonatos de flashcards, por período ou ao vivo. Para escolas públicas, é de graça. Os alunos têm 13 anos ou mais, e o professor nunca vê o que cada um grifou ou anotou, só quantas vezes.';

export default function ForSchoolsScreen() {
  return <SettingsLayout title="Para escolas">
    <SchoolBox>
      <SchoolText>{FOR_SCHOOLS_TEXT}</SchoolText>
      <SchoolButton label="Quero ser professor no Aldus" onPress={() => router.push('/schools/teacher' as never)} />
    </SchoolBox>
  </SettingsLayout>;
}
