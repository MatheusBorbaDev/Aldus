import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { FlashcardStudyScreen } from "@/src/presentation/screens/FlashcardStudyScreen";

/** "Hoje" (Estudo 2.0, fase 3): a fila do dia entre decks; com `?bookId=`, só os flashcards de um livro (vindo do Caderno). */
export default function TodayStudy() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <FlashcardStudyScreen today /> : <FeatureDenied />}</AuthGuard>;
}
