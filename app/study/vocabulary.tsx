import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { VocabularyScreen } from "@/src/presentation/screens/VocabularyScreen";

/** Vocabulário (Estudo 2.0, fase 5): palavras consultadas em "Definir"; com `?bookId=`, só as de um livro (vindo do Caderno). */
export default function Vocabulary() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <VocabularyScreen /> : <FeatureDenied />}</AuthGuard>;
}
