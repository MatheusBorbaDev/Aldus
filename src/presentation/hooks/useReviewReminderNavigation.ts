import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";

/** Só rotas internas conhecidas: o conteúdo da notificação nunca escolhe um destino arbitrário. */
const ALLOWED = new Set(["/study"]);
export const reminderRoute = (data: unknown): string | null => {
  const url = (data as { url?: unknown } | null)?.url;
  return typeof url === "string" && ALLOWED.has(url) ? url : null;
};

/**
 * Tocar no lembrete de revisão abre o Estudo (app aberto ou iniciado pela notificação). Onda C2. Com o app fechado (auditoria
 * 08/12/2026, M33), o toque chega antes de a conta carregar e de a navegação existir, e a ida ao Estudo se perdia: o destino fica
 * guardado até `ready` (conta pronta e a primeira tela aberta) e então abre uma vez; a resposta usada é apagada.
 */
export function useReviewReminderNavigation(ready: boolean) {
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    const take = (response: Notifications.NotificationResponse | null) => {
      const route = response ? reminderRoute(response.notification.request.content.data) : null;
      if (active && route) setPending(route);
    };
    void Notifications.getLastNotificationResponseAsync().then(take).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(take);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (!ready || !pending) return;
    setPending(null);
    void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    router.push(pending as never);
  }, [ready, pending]);
}
