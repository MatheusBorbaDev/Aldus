import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useOptionalAppPalette } from "@/src/presentation/contexts/AppThemeContext";
import type { PdfPasswordRequest } from "@/src/presentation/services/pdfPasswords";

/**
 * Pergunta a senha de um PDF protegido (14/12/2026), com o mesmo papel dos outros avisos do visualizador. A senha abre o arquivo neste
 * aparelho e não é gravada nem enviada. `onOutside`: no PDF Original, tocar fora mostra os controles do leitor; `onCancel`: na Leitura
 * Livre, volta ao PDF Original. Segue o tema do app (18/12/2026): no escuro, não abre um clarão creme por cima do livro; fora do provedor,
 * usa as cores claras próprias.
 */
export function PdfPasswordPrompt({ request, onOutside, onCancel }: { request: PdfPasswordRequest; onOutside?: () => void; onCancel?: () => void }) {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const submit = () => { if (password) request.answer(password); };
  const refused = request.incorrect && !password;
  const p = useOptionalAppPalette();
  return (
    <View style={[styles.cover, p && { backgroundColor: p.background }]}>
      {onOutside ? <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onOutside} /> : null}
      <View style={[styles.card, p && { backgroundColor: p.surface, borderColor: p.border }]}>
        <Text accessibilityRole="header" style={[styles.title, p && { color: p.text }]}>Este PDF tem senha</Text>
        <Text style={[styles.text, p && { color: p.secondaryText }]}>Digite a senha do arquivo. O Aldus não guarda nem envia essa senha: ao fechar o app, você digita de novo.</Text>
        <View style={[styles.field, p && { backgroundColor: p.input, borderColor: p.secondaryText }, refused && (p ? { borderColor: p.danger } : styles.refused)]}>
          <TextInput accessibilityLabel="Senha do PDF" value={password} onChangeText={setPassword} onSubmitEditing={submit} secureTextEntry={!shown}
            autoFocus autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="go" aria-invalid={refused} placeholderTextColor={p?.secondaryText} style={[styles.input, p && { color: p.text }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? "Ocultar senha" : "Mostrar senha"} onPress={() => setShown(!shown)} style={styles.reveal}>
            <Text style={[styles.revealText, p && { color: p.text }]}>{shown ? "Ocultar" : "Mostrar"}</Text>
          </Pressable>
        </View>
        {refused ? <Text accessibilityRole="alert" style={[styles.error, p && { color: p.danger }]}>Senha incorreta. Confira e tente de novo.</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !password }} disabled={!password} onPress={submit} style={[styles.button, styles.primary, p && { backgroundColor: p.accent, borderColor: p.accent }, !password && styles.disabled]}>
            <Text style={[styles.primaryText, p && { color: p.onAccent }]}>Abrir PDF</Text>
          </Pressable>
          {onCancel ? <Pressable accessibilityRole="button" onPress={onCancel} style={[styles.button, p && { borderColor: p.text }]}><Text style={[styles.buttonText, p && { color: p.text }]}>Cancelar</Text></Pressable> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "#F4F1EA" },
  card: { width: "100%", maxWidth: 420, gap: 14, padding: 20, borderWidth: 1, borderColor: "#D8D2C4", borderRadius: 12, backgroundColor: "#FFFFFF" },
  title: { ...typography.heading, fontWeight: "700", color: "#2B2B2B" },
  text: { ...typography.body, color: "#4A4A4A" },
  field: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#8A8578", borderRadius: 8, backgroundColor: "#FFFFFF" },
  refused: { borderColor: "#B42318" },
  input: { ...typography.body, flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 12, color: "#2B2B2B" },
  reveal: { minHeight: 44, minWidth: 76, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  revealText: { ...typography.bodySmall, fontWeight: "700", color: "#3A3A3A" },
  error: { ...typography.body, color: "#B42318" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  button: { minHeight: 48, paddingHorizontal: 20, borderRadius: 8, borderWidth: 1, borderColor: "#3A3A3A", alignItems: "center", justifyContent: "center" },
  primary: { flexGrow: 1, backgroundColor: "#3A3A3A" },
  disabled: { opacity: 0.5 },
  primaryText: { ...typography.body, fontWeight: "700", color: "#FFFFFF" },
  buttonText: { ...typography.body, fontWeight: "700", color: "#3A3A3A" },
});
