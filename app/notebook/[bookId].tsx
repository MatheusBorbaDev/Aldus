import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { BookNotebookScreen } from "@/src/presentation/screens/BookNotebookScreen";

/** Caderno do livro (Estudo 2.0, fase 3). */
export default function BookNotebookRoute() {
  return <AuthGuard><BookNotebookScreen /></AuthGuard>;
}
