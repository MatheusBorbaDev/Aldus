import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { READER_SHORTCUT_HELP } from "@/src/domain/reader/readerShortcuts";
import { ReaderPalette } from "@/src/theme/tokens";

/** Lista de atalhos do PC (30/11/2026), gerada da mesma tabela que o teclado usa, com a opção de desligar os de uma letra. */
export function ReaderShortcutsModal({ palette, text, letters, onLettersChange, onClose }: {
  palette: ReaderPalette;
  /** EPUB e Leitura Livre; no PDF Original não há busca nem grifo. */
  text: boolean;
  letters: boolean;
  onLettersChange: (value: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Fechar a lista de atalhos" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" focusable={false} tabIndex={-1} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityLabel="Atalhos do teclado" style={[styles.panel, { backgroundColor: palette.panel, borderColor: palette.separator }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>Atalhos do teclado</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar atalhos" onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={22} color={palette.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {READER_SHORTCUT_HELP.map(group => {
              const items = group.items.filter(item => (text || !item.onlyText) && (letters || !item.letter));
              return items.length ? <View key={group.title} style={styles.group}>
                <Text accessibilityRole="header" style={[styles.groupTitle, { color: palette.text }]}>{group.title}</Text>
                {items.map(item => <View key={item.keys.join() + item.text} style={styles.row}>
                  <View style={styles.keys}>
                    {item.keys.map(key => <Text key={key} style={[styles.key, { color: palette.text, borderColor: palette.secondaryText, backgroundColor: palette.background }]}>{key}</Text>)}
                  </View>
                  <Text style={[styles.text, { color: palette.text }]}>{item.text}</Text>
                </View>)}
              </View> : null;
            })}
            <View style={styles.group}>
              <Text accessibilityRole="header" style={[styles.groupTitle, { color: palette.text }]}>Mouse</Text>
              <Text style={[styles.text, { color: palette.text }]}>Clique nas laterais para virar a página e no meio para ver os menus. A roda também vira a página; na rolagem e na página ampliada, ela move o texto.</Text>
              {text
                ? <Text style={[styles.text, { color: palette.text }]}>Para grifar, definir ou traduzir, arraste sobre o texto ou dê dois cliques numa palavra.</Text>
                : <Text style={[styles.text, { color: palette.text }]}>Para definir ou traduzir, mantenha o botão pressionado sobre uma palavra.</Text>}
            </View>
            <View style={[styles.setting, { borderTopColor: palette.separator }]}>
              <View style={styles.settingText}>
                <Text style={[styles.settingTitle, { color: palette.text }]}>Atalhos de uma letra</Text>
                <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>Também números e sinais. Desligue se você usa comando de voz ou aperta teclas sem querer. Os outros atalhos continuam valendo.</Text>
              </View>
              <Switch accessibilityLabel="Atalhos de uma letra" value={letters} onValueChange={onLettersChange} trackColor={{ true: palette.accent, false: palette.separator }} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "rgba(0, 0, 0, 0.45)" },
  panel: { width: "100%", maxWidth: 620, maxHeight: "92%", borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: 24, paddingRight: 12, paddingTop: 14, paddingBottom: 6 },
  title: { ...typography.heading, flex: 1, fontWeight: "700" },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 18 },
  group: { gap: 8 },
  groupTitle: { ...typography.body, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  keys: { width: 250, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  key: { ...typography.bodySmall, fontWeight: "600", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  text: { ...typography.body, flex: 1 },
  setting: { flexDirection: "row", alignItems: "center", gap: 16, borderTopWidth: 1, paddingTop: 16 },
  settingText: { flex: 1, gap: 2 },
  settingTitle: { ...typography.body, fontWeight: "600" },
});
