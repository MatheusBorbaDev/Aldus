import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { NoticesScreen } from "@/src/presentation/screens/NoticesScreen";

/** Central de avisos (A3 do plano Bitlab, 10/12/2026). */
export default function NoticesRoute() {
  return <AuthGuard><NoticesScreen /></AuthGuard>;
}
