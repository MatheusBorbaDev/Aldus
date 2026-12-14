import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { TodayScreen } from "@/src/presentation/screens/TodayScreen";

/** "Hoje": leitura e revisões do dia (B4 do plano Bitlab, 14/12/2026). A fila de flashcards continua em `/study/today`. */
export default function TodayRoute() {
  return <AuthGuard><TodayScreen /></AuthGuard>;
}
