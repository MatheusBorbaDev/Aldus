import { Platform } from "react-native";
import { useState } from "react";
import { Redirect, router } from "expo-router";
import { AuthButton, AuthError, AuthForm, AuthInput, AuthLegalNotice, AuthLink } from "@/src/presentation/components/AuthForm";
import { loginWithGoogle, registerAccount } from "@/src/data/remote/authService";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { signupFieldErrors, SignupField, usernameAsTyped, validUsername } from "@/src/domain/auth/authRules";
import { authDiagnostic, beginAuthDiagnostic, finishAuthDiagnostic } from "@/src/utils/authDiagnostics";
import { homeAfterAuth } from "@/src/presentation/services/publicWebRoutes";
import { failureMessage } from "@/src/domain/errors/failure";

export const SIGNUP_SENT_TEXT = "Se este e-mail ainda não tem conta, enviamos um link para confirmá-la; depois, volte ao aplicativo. Se ele já tem conta, nenhum link novo é enviado: entre com ele ou recupere a senha.";

export default function Signup() {
  const { session, profile } = useAuth();
  const [name, setName] = useState(""); const [username, setUsername] = useState("");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false); const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<SignupField, string>>>({});
  if (session && profile) return <Redirect href={homeAfterAuth(Platform.OS) as never} />;
  const submit = async () => {
    const operationId = beginAuthDiagnostic();
    authDiagnostic("SIGNUP_STARTED", { operationId, result: "started", passwordLength: password.length,
      confirmationSameLength: password.length === confirmation.length, confirmationMatches: password === confirmation,
      usernameValid: validUsername(username), emailValid: /^\S+@\S+\.\S+$/.test(email.trim()) });
    const problems = signupFieldErrors({ name, username, email, password, confirmation });
    setFieldErrors(problems);
    if (Object.keys(problems).length) {
      setError("Confira o campo marcado em vermelho.");
      authDiagnostic("SIGNUP_UI_RESULT", { operationId, result: "error", stage: "validation", errorShown: true, navigationExecuted: false });
      finishAuthDiagnostic(operationId); return;
    }
    setBusy(true); setError(null);
    try {
      const result = await registerAccount(name, username, email, password, operationId);
      if (result.needsEmailConfirmation) setSent(true); else router.replace(homeAfterAuth(Platform.OS) as never);
      authDiagnostic("SIGNUP_UI_RESULT", { operationId, result: "success", stage: result.needsEmailConfirmation ? "confirmation" : "navigation", errorShown: false, navigationExecuted: !result.needsEmailConfirmation });
    } catch (failure) {
      setError(failureMessage(failure, "Não foi possível criar a conta."));
      authDiagnostic("SIGNUP_UI_RESULT", { operationId, result: "error", errorShown: true, navigationExecuted: false });
      finishAuthDiagnostic(operationId);
    }
    finally { setBusy(false); }
  };
  const google = async () => {
    setBusy(true); setError(null);
    try { await loginWithGoogle(); }
    catch (failure) { setError(failureMessage(failure, "Google indisponível.")); }
    finally { setBusy(false); }
  };
  // Email que já tem conta: o servidor responde igual e não envia nada, para não revelar quem tem conta (auditoria 08/12/2026, B33).
  // A tela diz isso e leva a entrar ou recuperar a senha, sem afirmar que o link certamente chegou.
  if (sent) return <AuthForm title="Verifique seu e-mail" subtitle={SIGNUP_SENT_TEXT}><AuthLink title="Voltar para entrar" href="/auth/login" /><AuthLink title="Esqueceu sua senha?" href="/auth/forgot-password" /></AuthForm>;
  return <AuthForm title="Criar conta" subtitle="Sua biblioteca local continuará neste dispositivo.">
    <AuthInput label="Nome" value={name} onChangeText={setName} error={fieldErrors.name} autoCapitalize="words" autoComplete="name" />
    <AuthInput label="Nome de usuário" value={username} onChangeText={text => setUsername(usernameAsTyped(text))} error={fieldErrors.username} autoComplete="username-new" hint="3 a 24 caracteres, começando por letra. Use letras, números e _." />
    <AuthInput label="E-mail" value={email} onChangeText={setEmail} error={fieldErrors.email} keyboardType="email-address" autoComplete="email" />
    <AuthInput label="Senha" value={password} onChangeText={setPassword} error={fieldErrors.password} secureTextEntry autoComplete="new-password" />
    <AuthInput label="Confirmar senha" value={confirmation} onChangeText={setConfirmation} error={fieldErrors.confirmation} secureTextEntry autoComplete="new-password" />
    <AuthError message={error} />
    <AuthLegalNotice intro="Ao criar uma conta, você declara que leu" />
    <AuthButton title={busy ? "Aguarde…" : "Criar conta"} disabled={busy} onPress={() => void submit()} />
    <AuthButton title="Continuar com Google" icon="logo-google" secondary disabled={busy} onPress={() => void google()} />
    <AuthLink title="Já tem conta? Entrar" href="/auth/login" />
  </AuthForm>;
}
