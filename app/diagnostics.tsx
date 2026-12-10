import { DiagnosticsScreen } from "@/src/presentation/screens/DiagnosticsScreen";

/** Diagnóstico para o suporte (B5 do plano Bitlab, 10/12/2026). Sem AuthGuard: precisa funcionar sem conta e sem internet. */
export default function DiagnosticsRoute() {
  return <DiagnosticsScreen />;
}
