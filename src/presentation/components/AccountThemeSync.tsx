import { useEffect, useRef } from "react";
import { supabase } from "@/src/data/remote/supabase";
import { ACCOUNT_THEME_FIELD, readAccountTheme, syncTheme } from "@/src/domain/theme/accountTheme";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";

/**
 * Leva o tema do aplicativo para a conta e o traz dela (pedido do dono em 02/12/2026). Sem conta, ou sem internet, o tema continua no aparelho;
 * a escolha feita sem internet sobe quando der. Não desenha nada.
 *
 * A sessão guardada no aparelho pode ter uma cópia antiga da conta (outro aparelho escolheu depois). Por isso, ao abrir a conta, a cada
 * atualização dela e a cada escolha, a conta é lida de novo antes de decidir; a cópia da sessão só serve para mostrar o tema mais cedo.
 */
export function AccountThemeSync() {
  const { user } = useAuth();
  const { choice, bindAccount, applyAccountTheme } = useAppTheme();
  const userId = user?.id ?? null, cached = readAccountTheme(user?.user_metadata);
  const saved = useRef("");

  useEffect(() => { bindAccount?.(userId); }, [bindAccount, userId]);

  useEffect(() => {
    if (!userId || choice === undefined || !supabase) return;
    // A cópia da sessão, se for mais nova que a escolha daqui, já pode aparecer; nada é enviado com base nela.
    if (cached && syncTheme(choice, cached, userId) === "apply") applyAccountTheme?.(cached, userId);
    const client = supabase;
    let active = true;
    // Espera um pouco: vários toques seguidos, ou avisos da conta, viram uma consulta e um envio só.
    const timer = setTimeout(() => {
      void (async () => {
        const { data, error } = await client.auth.getUser();
        if (!active || error || data.user?.id !== userId) return;
        const latest = readAccountTheme(data.user.user_metadata), decision = syncTheme(choice, latest, userId);
        if (decision === "apply" && latest) { applyAccountTheme?.(latest, userId); return; }
        if (decision !== "save" || !choice) return;
        const value = { palette: choice.palette, mode: choice.mode, at: choice.at }, key = `${userId}|${value.palette}|${value.mode}|${value.at}`;
        if (saved.current === key) return;
        saved.current = key;
        const { error: saveError } = await client.auth.updateUser({ data: { [ACCOUNT_THEME_FIELD]: value } });
        // Sem salvar, tenta de novo na próxima vez que a conta for atualizada (`user` novo) ou numa escolha nova.
        if (saveError && saved.current === key) saved.current = "";
      })().catch(() => { saved.current = ""; });
    }, 600);
    return () => { active = false; clearTimeout(timer); };
    // `cached` muda junto com `user`: um objeto novo a cada atualização da conta (entrar, acesso renovado).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, userId, choice, applyAccountTheme]);

  return null;
}
