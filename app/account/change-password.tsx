import { useState } from "react";
import { AuthButton, AuthError, AuthForm, AuthInput } from "@/src/presentation/components/AuthForm";
import { requireSupabase } from "@/src/data/remote/supabase";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { leaveToAccount } from "@/src/presentation/services/leaveScreen";

/** Alterar senha. Ao salvar, diz que deu certo e oferece a volta, que funciona também no site sem histórico (auditoria 08/12/2026, B35). */
export default function ChangePassword() {
  const [password, setPassword] = useState(""); const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async () => {
    if (password.length < 8) { setError("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (password !== confirmation) { setError("As senhas não coincidem."); return; }
    setBusy(true); setError(null);
    try {
      const result = await requireSupabase().auth.updateUser({ password });
      if (result.error) { setError("Não foi possível alterar a senha. Tente novamente ou use a recuperação de senha."); return; }
      setPassword(""); setConfirmation(""); setDone(true);
    } catch {
      setError("Sem conexão com o servidor. A senha não foi alterada; tente de novo.");
    } finally { setBusy(false); }
  };
  if (done) return <AuthGuard><AuthForm title="Senha alterada" subtitle="Use a nova senha da próxima vez que entrar.">
    <AuthButton title="Voltar à conta" onPress={leaveToAccount} />
  </AuthForm></AuthGuard>;
  return <AuthGuard><AuthForm title="Alterar senha" subtitle="Escolha uma senha com pelo menos 8 caracteres.">
    <AuthInput label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
    <AuthInput label="Confirmar nova senha" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoComplete="new-password" />
    <AuthError message={error} />
    <AuthButton title={busy ? "Aguarde…" : "Salvar senha"} disabled={busy} onPress={() => void submit()} />
  </AuthForm></AuthGuard>;
}
