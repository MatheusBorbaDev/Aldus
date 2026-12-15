import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { FeatureDenied } from "@/src/presentation/components/FeatureDenied";
import { useFeatureAccess } from "@/src/presentation/contexts/AuthContext";
import { BookEntitiesScreen } from "@/src/presentation/screens/BookEntitiesScreen";

/** Personagens e conceitos (Estudo 2.0, ideia L2): fichas do leitor sobre os livros; com `?bookId=`, as de um livro (vindo do Caderno). */
export default function Entities() {
  const { allowed } = useFeatureAccess("flashcards");
  return <AuthGuard>{allowed ? <BookEntitiesScreen /> : <FeatureDenied />}</AuthGuard>;
}
