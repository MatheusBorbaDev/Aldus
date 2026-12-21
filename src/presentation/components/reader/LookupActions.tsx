/**
 * "Definir" e "Traduzir" do texto selecionado (30/11/2026), dentro do pop-up do grifo e do pop-up do PDF Original. Só lê o texto: não
 * mexe na âncora, no grifo nem no card. Definir abre o Wikcionário. Traduzir mostra o resultado aqui no Android e abre outra aba no
 * site. Os idiomas escolhidos aqui valem só para este trecho; o padrão fica em Ajustes → Conforto.
 */
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { definitionText, definitionUrl, guessLanguage, LOOKUP_LANGUAGES, LookupLanguage, lookupLanguageLabel, sourceLanguage, translationText, translationUrl } from "@/src/domain/reader/textLookup";
import { deviceTranslator, isOnline, openLookupPage } from "@/src/presentation/services/textLookup";
import { ReaderPalette } from "@/src/theme/tokens";

const OFFLINE = "Sem internet. Conecte-se e tente de novo.";
const OFFLINE_MODEL = "Sem internet, e este idioma ainda não foi baixado neste aparelho. Conecte-se uma vez para baixar; depois a tradução funciona sem internet.";
const FAILED = "Não foi possível traduzir agora. Tente de novo.";
/** O download continua no sistema; a tela só para de esperar. */
const DOWNLOAD_WAIT_MS = 180000;

type Translation = { source: LookupLanguage; target: LookupLanguage } & (
  | { step: "working" | "downloading" | "ask" | "same" }
  | { step: "done"; text: string }
  | { step: "failed"; message: string });

export function LookupActions({ text, context, target, busy, palette, onDefine }: {
  text: string;
  /** Texto em volta da seleção, usado só aqui para adivinhar o idioma. Nunca sai do app. */
  context: string;
  target: LookupLanguage;
  busy: boolean;
  palette: ReaderPalette;
  /** Vocabulário: guarda a palavra definida e diz se guardou. Ausente = sem Vocabulário. */
  onDefine?: (word: string) => Promise<boolean>;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [translation, setTranslation] = useState<Translation | null>(null);
  // Resposta antiga (outro texto, outro idioma ou pop-up fechado) é ignorada.
  const run = useRef(0);
  const textNow = useRef<string | null>(text); textNow.current = text;
  useEffect(() => { setMessage(null); setKept(false); setTranslation(null); return () => { run.current += 1; }; }, [text]);
  useEffect(() => () => { textNow.current = null; }, []);

  const open = async (url: string) => {
    const current = ++run.current;
    setMessage(null); setTranslation(null);
    try {
      if (await openLookupPage(url) === "offline" && run.current === current) setMessage(OFFLINE);
    } catch {
      if (run.current === current) setMessage("Não foi possível abrir o navegador.");
    }
  };
  const define = () => {
    const word = definitionText(text);
    if (!word.ok) { run.current += 1; setTranslation(null); setMessage(word.message); return; }
    // Abrir vem antes: no site, o navegador só libera a aba dentro do clique.
    void open(definitionUrl(word.text));
    const shown = text;
    void onDefine?.(word.text).then(saved => { if (saved && textNow.current === shown) setKept(true); }, () => undefined);
  };
  const translateTo = async (source: LookupLanguage, to: LookupLanguage, download = false) => {
    const value = translationText(text);
    const current = ++run.current;
    setMessage(null);
    if (!value.ok) { setTranslation(null); setMessage(value.message); return; }
    const pair = { source, target: to };
    if (source === to) { setTranslation({ ...pair, step: "same" }); return; }
    if (!deviceTranslator) { void open(translationUrl(value.text, to)); return; }
    const show = (next: Translation) => { if (run.current === current) setTranslation(next); };
    try {
      setTranslation({ ...pair, step: download ? "downloading" : "working" });
      let ready = await deviceTranslator.isReady(source, to);
      if (run.current !== current) return;
      if (!ready) {
        if (!(await isOnline())) { show({ ...pair, step: "failed", message: OFFLINE_MODEL }); return; }
        if (run.current !== current) return;
        if (!download) { show({ ...pair, step: "ask" }); return; }
        ready = await waitFor(deviceTranslator.download(source, to), DOWNLOAD_WAIT_MS);
        if (!ready) { show({ ...pair, step: "failed", message: "O download está demorando. Ele pode continuar em segundo plano; tente de novo daqui a pouco." }); return; }
        if (run.current !== current) return;
      }
      show({ ...pair, step: "done", text: await deviceTranslator.translate(value.text, source, to) });
    } catch {
      show({ ...pair, step: "failed", message: download ? "Não foi possível baixar o idioma. Confira a internet e o espaço livre e tente de novo." : FAILED });
    }
  };
  const translate = () => {
    if (deviceTranslator) { void translateTo(sourceLanguage(context, target), target); return; }
    // Site: o Google Tradutor descobre o idioma; só paramos se o texto já parece estar no idioma de destino.
    const value = translationText(text);
    if (value.ok && guessLanguage(context) === target) { run.current += 1; setMessage(null); setTranslation({ source: target, target, step: "same" }); return; }
    if (value.ok) void open(translationUrl(value.text, target)); else { run.current += 1; setTranslation(null); setMessage(value.message); }
  };
  const chooseTarget = (to: LookupLanguage) => {
    if (!translation) return;
    const value = translationText(text);
    // No site o palpite pode errar: escolher o mesmo idioma abre mesmo assim.
    if (!deviceTranslator) { if (value.ok) void open(translationUrl(value.text, to)); return; }
    void translateTo(translation.source, to);
  };

  const action = (label: string, icon: ComponentProps<typeof Ionicons>["name"], title: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress}
      android_ripple={{ color: palette.separator }} style={[styles.action, { borderColor: palette.separator, opacity: busy ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={17} color={palette.text} />
      <Text numberOfLines={1} style={{ ...typography.bodySmall, color: palette.text, fontWeight: "500" }}>{title}</Text>
    </Pressable>
  );
  const languages = (title: string, selected: LookupLanguage | null, onSelect: (value: LookupLanguage) => void) => (
    <View style={styles.languages}>
      <Text style={[styles.languageTitle, { color: palette.secondaryText }]}>{title}</Text>
      {LOOKUP_LANGUAGES.map(item => {
        const active = selected === item.value;
        return <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={`${title} ${item.label}`} accessibilityState={{ selected: active }} aria-pressed={active}
          onPress={() => onSelect(item.value)} android_ripple={{ color: palette.separator }} style={[styles.language, { borderColor: active ? palette.accent : palette.separator, borderWidth: active ? 2 : 1 }]}>
          <Text style={{ ...typography.bodySmall, color: palette.text, fontWeight: active ? "700" : "400" }}>{item.label}</Text>
        </Pressable>;
      })}
    </View>
  );
  const note = (value: string, alert = false) => <Text accessibilityRole={alert ? "alert" : undefined} accessibilityLiveRegion="polite" style={[styles.note, { color: palette.text }]}>{value}</Text>;

  return (
    <View style={styles.root}>
      <View style={styles.actions}>
        {action("Definir no Wikcionário (abre o navegador)", "book-outline", "Definir", define)}
        {action(deviceTranslator ? "Traduzir neste aparelho" : "Traduzir no Google Tradutor (abre outra aba)", "language-outline", "Traduzir", translate)}
      </View>
      {message ? note(message, true) : null}
      {kept ? note("Guardada no Vocabulário, em Estudo.") : null}
      {translation ? <ScrollView style={styles.result} contentContainerStyle={styles.resultContent} keyboardShouldPersistTaps="handled">
        {translation.step === "working" ? note("Traduzindo…") : null}
        {translation.step === "downloading" ? note("Baixando o idioma… Você pode fechar e continuar lendo.") : null}
        {translation.step === "failed" ? note(translation.message, true) : null}
        {translation.step === "same" ? note(`Este texto parece estar em ${lookupLanguageLabel(translation.source).toLowerCase()}. Escolha para qual idioma traduzir.`) : null}
        {translation.step === "done" ? <Text selectable accessibilityLiveRegion="polite" accessibilityLabel={`Tradução: ${translation.text}`} style={[styles.translated, { color: palette.text }]}>{translation.text}</Text> : null}
        {translation.step === "ask" ? <>
          {note("Para traduzir no aparelho, baixe o idioma uma vez (cerca de 30 MB por idioma). Depois funciona sem internet.")}
          <Pressable accessibilityRole="button" accessibilityLabel="Baixar idioma e traduzir" onPress={() => void translateTo(translation.source, translation.target, true)}
            android_ripple={{ color: palette.separator }} style={[styles.download, { borderColor: palette.accent }]}>
            <Text style={{ color: palette.accent, fontWeight: "700" }}>Baixar e traduzir</Text>
          </Pressable>
        </> : null}
        {deviceTranslator ? languages("De", translation.source, value => void translateTo(value, translation.target)) : null}
        {languages("Para", deviceTranslator ? translation.target : null, chooseTarget)}
      </ScrollView> : null}
      <Text style={[styles.hint, { color: palette.secondaryText }]}>{deviceTranslator
        ? "Definir abre o Wikcionário e envia só este texto. A tradução é feita no aparelho."
        : "Abre o Wikcionário ou o Google Tradutor e envia só este texto."}</Text>
    </View>
  );
}

function waitFor(job: Promise<boolean>, ms: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(false), ms);
    job.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 6 },
  note: { ...typography.bodySmall },
  hint: { ...typography.caption },
  result: { maxHeight: 220, flexGrow: 0 },
  resultContent: { gap: 8 },
  translated: { ...typography.subheading, fontWeight: "400" },
  download: { minHeight: 44, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  languages: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  languageTitle: { ...typography.caption, width: 32 },
  language: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
});
