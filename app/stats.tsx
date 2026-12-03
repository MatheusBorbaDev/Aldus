import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { ReadingStatsScreen } from "@/src/presentation/screens/ReadingStatsScreen";

/** Estatísticas de leitura (03/12/2026; Pro, liberado para todos no beta). */
export default function StatsRoute() {
  return <AuthGuard><ReadingStatsScreen /></AuthGuard>;
}
