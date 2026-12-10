import { useState } from "react";
import { AuthButton, AuthError, AuthForm, AuthInput } from "@/src/presentation/components/AuthForm";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { normalizeUsername, USERNAME_RULE, validUsername } from "@/src/domain/auth/authRules";
import { requireSupabase } from "@/src/data/remote/supabase";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";
import { leaveToAccount } from "@/src/presentation/services/leaveScreen";

/** Editar perfil. Ao salvar, diz que deu certo e oferece a volta, que funciona também no site sem histórico (auditoria 08/12/2026, B35). */
export default function EditProfile() {
  const { user, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [username, setUsername] = useState(profile?.username ?? "");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async () => {
    if (!user) return;
    if (!validUsername(username)) { setError(USERNAME_RULE); return; }
    if (!name.trim()) { setError("Informe seu nome."); return; }
    setBusy(true); setError(null);
    try {
      const result = await requireSupabase().from("profiles").update({ display_name: name.trim().slice(0, 120), username: normalizeUsername(username) }).eq("id", user.id).select("id").single();
      if (result.error) { setError(result.error.code === "23505" ? "Este nome de usuário já está em uso." : "Não foi possível salvar o perfil."); return; }
      await refreshProfile().catch(() => undefined); setDone(true);
    } catch {
      setError("Sem conexão com o servidor. O perfil não foi salvo; tente de novo.");
    } finally { setBusy(false); }
  };
  if (done) return <AuthGuard><AuthForm title="Perfil salvo" subtitle="Seu nome e usuário foram atualizados.">
    <AuthButton title="Voltar à conta" onPress={leaveToAccount} />
  </AuthForm></AuthGuard>;
  return <AuthGuard><AuthForm title="Editar perfil" subtitle="Seu nome e usuário aparecem na conta.">
    <AuthInput label="Nome" value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
    <AuthInput label="Nome de usuário" value={username} onChangeText={setUsername} autoComplete="username" />
    <AuthError message={error} />
    <AuthButton title={busy ? "Aguarde…" : "Salvar perfil"} disabled={busy} onPress={() => void submit()} />
  </AuthForm></AuthGuard>;
}
