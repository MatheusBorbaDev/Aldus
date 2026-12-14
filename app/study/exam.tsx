import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { MockExamScreen } from "@/src/presentation/screens/MockExamScreen";

/** Simulado (Estudo 2.0, fase 9); com `?deckId=`, já vem com o deck escolhido. */
export default function Exam() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <MockExamScreen /> : <FeatureDenied />}</AuthGuard>;
}
