import { ReactNode, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { typography } from '@/src/ui/tokens';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';

/** Peças das telas de turma (03/12/2026): campo, botão, caixa e escolha, com alvo de toque de 44 px e rótulos acessíveis. */
export function SchoolField({ label, value, onChange, multiline = false, maxLength, placeholder, editable = true }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; maxLength?: number; placeholder?: string; editable?: boolean }) {
  const { palette } = useAppTheme();
  return <View style={{ gap: 6 }}><Text style={{ color: palette.text }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} multiline={multiline} maxLength={maxLength} placeholder={placeholder} editable={editable}
      placeholderTextColor={palette.secondaryText} style={{ color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, minHeight: multiline ? 88 : 44, fontSize: typography.body.fontSize, textAlignVertical: multiline ? 'top' : 'center' }} /></View>;
}

export function SchoolButton({ label, onPress, disabled = false, kind = 'primary' }: { label: string; onPress: () => void; disabled?: boolean; kind?: 'primary' | 'secondary' | 'danger' }) {
  const { palette } = useAppTheme();
  const background = disabled ? palette.border : kind === 'primary' ? palette.accent : 'transparent';
  const color = disabled ? palette.secondaryText : kind === 'primary' ? palette.onAccent : kind === 'danger' ? palette.danger : palette.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ minHeight: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: background, borderWidth: kind === 'primary' ? 0 : 1, borderColor: palette.border }}>
    <Text style={{ color, fontWeight: '700' }}>{label}</Text></Pressable>;
}

/**
 * Botão que apaga dados (auditoria 08/12/2026, G5): o primeiro toque só mostra, no lugar do botão, o aviso do que sai, com "Sim" e
 * "Cancelar"; nada é apagado sem o segundo toque. Sem janela por cima: o aviso fica na ordem de leitura da tela.
 */
export function SchoolConfirmButton({ label, warning, confirmLabel, onConfirm, disabled = false, kind = 'danger' }: { label: string; warning: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean; kind?: 'secondary' | 'danger' }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <SchoolButton label={label} kind={kind} disabled={disabled} onPress={() => setAsking(true)} />;
  return <View style={{ gap: 8 }}>
    <SchoolText role="alert">{warning}</SchoolText>
    <SchoolButton label={confirmLabel} kind="danger" disabled={disabled} onPress={() => { setAsking(false); onConfirm(); }} />
    <SchoolButton label="Cancelar" kind="secondary" onPress={() => setAsking(false)} />
  </View>;
}

export function SchoolBox({ title, children }: { title?: string; children: ReactNode }) {
  const { palette } = useAppTheme();
  return <View style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, gap: 8 }}>
    {title ? <Text accessibilityRole="header" style={{ ...typography.body, color: palette.text, fontWeight: '700' }}>{title}</Text> : null}{children}</View>;
}

export function SchoolText({ children, muted = false, role }: { children: ReactNode; muted?: boolean; role?: 'alert' }) {
  const { palette } = useAppTheme();
  return <Text accessibilityRole={role} style={{ color: role === 'alert' ? palette.danger : muted ? palette.secondaryText : palette.text, fontSize: muted ? 13 : 15 }}>{children}</Text>;
}

export function SchoolChoice<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<readonly [T, string]>; value: T | null; onChange: (value: T) => void }) {
  const { palette } = useAppTheme();
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {options.map(([option, text]) => <Pressable key={option} accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: value === option }} onPress={() => onChange(option)}
      style={{ minHeight: 44, maxWidth: '100%', paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: value === option ? palette.accent : palette.border, backgroundColor: value === option ? palette.accentSoft : 'transparent' }}>
      <Text style={{ color: palette.text }}>{text}</Text></Pressable>)}
  </View>;
}

export function SchoolCheck({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', minHeight: 44, paddingVertical: 6 }}>
    <Text style={{ ...typography.subheading, color: value ? palette.accent : palette.secondaryText }}>{value ? '☑' : '☐'}</Text>
    <Text style={{ color: palette.text, flex: 1 }}>{label}</Text></Pressable>;
}
