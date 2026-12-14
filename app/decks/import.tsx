import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { DeckImportScreen } from "@/src/presentation/screens/DeckImportScreen";

/** Importar flashcards de uma planilha, do Anki ou do Quizlet, com revisão (14/12/2026). */
export default function DeckImportRoute() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <DeckImportScreen /> : <FeatureDenied />}</AuthGuard>;
}
