import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { DeviceBooksScreen } from "@/src/presentation/screens/DeviceBooksScreen";

/** Livros do aparelho: pastas do Android e importação em lote (30/11/2026). */
export default function DeviceBooksRoute() {
  return <AuthGuard><DeviceBooksScreen /></AuthGuard>;
}
