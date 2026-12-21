import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { LibraryBook } from "@/src/domain/entities/LibraryBook";
import { Highlight, HighlightColor } from "@/src/domain/repositories/HighlightRepository";
import { TextReadingAnchor } from "@/src/domain/types/readingAnchor";
import { exportStudyHighlights, HighlightReaderMode, parseStudyHighlightsBackup, readHighlightLocation, StudyHighlightLocation } from "@/src/domain/usecases/StudyHighlights";
import { appDependencies } from "@/src/presentation/services/dependencies";
import { shareTextFile } from "@/src/presentation/services/exportFile";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { PassageFlashcardComposer, StudyPassage } from "@/src/presentation/components/flashcards/PassageFlashcardComposer";
import { Ionicons } from "@expo/vector-icons";
import { readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { HighlightExportModal } from "@/src/presentation/components/HighlightExportModal";
import { StudyAction, StudyDisclosure, StudyQuote, studyColorNames as colors, studyColorSwatches } from "@/src/presentation/components/StudyPanelControls";
import { isPinned, orderHighlights, withPinned } from "@/src/domain/study/pinnedHighlights";
import { backupImportResult, countLabel } from "@/src/presentation/i18n/ptBR";
import { failureMessage } from "@/src/domain/errors/failure";

export function StudyHighlightsPanel({ book, capture, mode, chapterTitle, highlights, onSaved, onSelect, onNavigate, onCaptureConsumed, onBusyChange, onCompose, onDraftChange }: { book: LibraryBook; mode?: HighlightReaderMode; capture: TextReadingAnchor | null; chapterTitle: string; highlights: Highlight[]; onSaved: () => Promise<void>; onSelect: () => void; onNavigate: (anchor: TextReadingAnchor) => void; onCaptureConsumed?: () => void; onBusyChange?: (busy: boolean) => void; onCompose?: () => void; onDraftChange?: (draft: boolean) => void }) {
  const { palette } = useAppTheme();
  const { user, canUse } = useAuth();
  const [color, setColor] = useState<HighlightColor>("yellow"); const [filter, setFilter] = useState<HighlightColor | "all">("all");
  const [note, setNote] = useState(""); const [editing, setEditing] = useState<Highlight | null>(null); const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [backup, setBackup] = useState(""); const [preview, setPreview] = useState<Highlight[] | null>(null);
  const [exporting, setExporting] = useState(false);
  const [menu, setMenu] = useState<string | null>(null); const [deleting, setDeleting] = useState<string | null>(null); const [message, setMessage] = useState<string | null>(null);
  // Último grifo salvo nesta abertura do painel: oferece "Criar flashcard" na hora, sem procurar no menu do grifo.
  const [justSaved, setJustSaved] = useState<Highlight | null>(null);
  const run = async (operation: () => Promise<void>) => { setBusy(true); onBusyChange?.(true); setError(null); setMessage(null); try { await operation(); } catch (e) { setError(failureMessage(e, "Não foi possível salvar o grifo.")); } finally { setBusy(false); onBusyChange?.(false); } };
  const button = (label: string, press: () => void, disabled = false, primary = false) => <StudyAction label={label} onPress={press} disabled={busy || disabled} primary={primary} />;
  const save = () => run(async () => {
    const old = editing ? readHighlightLocation(editing) : null; const anchor = old?.anchor ?? capture;
    if (!anchor) throw new Error("Selecione ou capture um trecho antes de grifar.");
    if (note.length > 100000) throw new Error("A nota excede 100 mil caracteres.");
    // An edited highlight keeps its own mode; a new one takes the reader's (Leitura Livre or EPUB).
    const savedMode = old ? old.mode : mode === "pdf-reflow" ? "pdf-reflow" : undefined;
    const location: StudyHighlightLocation = { format: "kindle-study-highlight", version: 1, anchor, chapterTitle: old?.chapterTitle ?? chapterTitle, note: note.trim(), ...(savedMode ? { mode: savedMode } : {}) };
    const encoded = JSON.stringify(location);
    const saved: Highlight = { id: editing?.id ?? `highlight-${Date.now()}-${Math.random().toString(36).slice(2)}`, bookId: book.id, chapterId: anchor.chapterId, startCfi: encoded, endCfi: encoded, highlightedText: anchor.quote, colorLabel: color, createdAt: editing?.createdAt ?? Date.now(), pinned: editing?.pinned === true };
    await appDependencies.highlightRepository.save(saved);
    await onSaved(); if (!editing) onCaptureConsumed?.(); setEditing(null); setNote(""); setMessage("Grifo salvo."); setJustSaved(anchor.kind === "epub-text" ? saved : null);
  });
  const saveBackup = () => run(async () => {
    const text = exportStudyHighlights(book, await appDependencies.highlightRepository.listByBookId(book.id));
    if (Platform.OS === "web") { const url = URL.createObjectURL(new Blob([text], { type: "application/json" })); const link = document.createElement("a"); link.href = url; link.download = "grifos.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    // Android (auditoria 08/12/2026, M16): a cópia vai como arquivo. Como texto, passava do limite do compartilhamento com muitos grifos
    // e aparecia "Failed to open share dialog".
    else await shareTextFile("grifos.json", "application/json", text);
    setBackup(text); setPreview(null);
  });
  // Estudo 2.0, fase 2 (07/12/2026): o grifo abre o editor com o trecho como lacuna (antes virava um V/F automático "representa
  // fielmente o pensamento do autor"). O editor só é montado enquanto há um trecho escolhido.
  const [passage, setPassage] = useState<StudyPassage | null>(null);
  const createFlashcard = (highlight: Highlight) => {
    setError(null); setMessage(null);
    if (!user || !canUse("flashcards")) { setError("Flashcards não estão disponíveis para esta conta."); return; }
    const location = readHighlightLocation(highlight);
    if (!location?.anchor || location.anchor.kind !== "epub-text") { setError("Este grifo não tem uma origem textual EPUB recuperável."); return; }
    setPassage({ anchor: location.anchor, text: highlight.highlightedText, chapterTitle: location.chapterTitle || null });
  };
  const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visible = orderHighlights(highlights).filter(h => (filter === "all" || h.colorLabel === filter) && normalize(`${h.highlightedText} ${readHighlightLocation(h)?.note ?? ""}`).includes(normalize(query)));
  const selected = editing ? readHighlightLocation(editing)?.anchor : capture;
  // Nota digitada e ainda não salva (auditoria 08/12/2026, M15): o painel de marcações pergunta antes de fechar, trocar de aba ou
  // selecionar outro trecho, em vez de descartá-la sem aviso.
  const draft = Boolean(selected) && note.trim() !== (editing ? readHighlightLocation(editing)?.note ?? "" : "").trim();
  useEffect(() => { onDraftChange?.(draft); }, [draft, onDraftChange]);
  useEffect(() => () => onDraftChange?.(false), [onDraftChange]);
  return <View style={styles.content}>
    {error ? <Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text> : null}
    {selected ? <View style={styles.content}>
      <Text style={[styles.label, { color: palette.text }]}>{editing ? "Editar grifo" : "Trecho selecionado"}</Text>
      <StudyQuote text={selected.quote} color={color} />
      <Text style={{ color: palette.secondaryText }}>Cor: {colors[color]}</Text>
      <View style={[styles.row, { gap: 6 }]}>{(Object.keys(colors) as HighlightColor[]).map(c => <Pressable key={c} disabled={busy} accessibilityRole="radio" accessibilityLabel={`Cor do grifo: ${colors[c]}`} accessibilityState={{ checked: color === c, disabled: busy }}
        {...(Platform.OS === "web" ? { "aria-checked": color === c, onKeyDown: (event: { key: string; repeat?: boolean; preventDefault(): void }) => { if (!busy && !event.repeat && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setColor(c); } } } : {})}
        onPress={() => setColor(c)} style={[styles.swatch, { borderColor: color === c ? palette.text : "transparent" }]}><View style={[styles.dot, { backgroundColor: studyColorSwatches[c] }]}>{color === c ? <Ionicons name="checkmark" size={20} color="#203128" /> : null}</View></Pressable>)}</View>
      <TextInput accessibilityLabel="Nota do grifo" value={note} onChangeText={setNote} editable={!busy} multiline placeholder="Adicionar uma nota (opcional)" placeholderTextColor={palette.secondaryText} style={[styles.input, { color: palette.text, borderColor: palette.separator, backgroundColor: palette.input, minHeight: 76 }]} />
      {button(busy ? "Salvando…" : editing ? "Salvar alterações" : "Salvar grifo", () => void save(), false, true)}
      {editing ? button("Cancelar edição", () => { setEditing(null); setNote(""); }) : button("Selecionar outro trecho", onSelect)}
    </View> : <>
      <Text style={{ color: palette.secondaryText, lineHeight: 21 }}>Guarde as palavras que você quer lembrar.</Text>
      <StudyAction label="Grifar um trecho" icon="color-wand-outline" primary disabled={busy} onPress={onSelect} />
      <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>Selecione o texto no livro. Depois escolha a cor e, se quiser, adicione uma nota. Atalho: pressione e segure uma palavra na página.</Text>
    </>}
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: palette.text }}>{message}</Text> : null}
    {justSaved && canUse("flashcards") ? <StudyAction label="Criar flashcard deste grifo" icon="albums-outline" disabled={busy} onPress={() => createFlashcard(justSaved)} /> : null}
    {passage ? <PassageFlashcardComposer passage={passage} book={{ id: book.id, title: readableBookTitle(book) }} onClose={() => setPassage(null)}
      onDone={text => { setJustSaved(null); setMenu(null); setMessage(text); }} /> : null}
    <Text style={[styles.label, { color: palette.text, marginTop: 10 }]}>Seus grifos{highlights.length ? ` · ${highlights.length}` : ""}</Text>
    {highlights.length ? <>
      <TextInput accessibilityLabel="Buscar grifos e notas" value={query} onChangeText={setQuery} placeholder="Buscar nos seus grifos" placeholderTextColor={palette.secondaryText} style={[styles.input, { color: palette.text, borderColor: palette.separator }]} />
      <StudyDisclosure title="Filtrar por cor"><View style={styles.row}>{(["all", ...Object.keys(colors)] as const).map(c => <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: filter === c }} onPress={() => setFilter(c as HighlightColor | "all")} style={[styles.filter, { borderColor: filter === c ? palette.text : palette.separator }]}><Text style={{ color: palette.text }}>{c === "all" ? "Todas" : colors[c as HighlightColor]}</Text></Pressable>)}</View></StudyDisclosure>
    </> : null}
    {visible.map((h, index) => { const location = readHighlightLocation(h); return <View key={h.id} style={[styles.record, { borderColor: palette.separator }]}>
      <View style={[styles.row, { alignItems: "center", flexWrap: "nowrap" }]}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: studyColorSwatches[h.colorLabel] }} /><Text style={{ ...typography.caption, color: palette.secondaryText, flex: 1 }}>{isPinned(h) ? "Fixado · " : ""}{location?.chapterTitle || "Trecho salvo"}</Text><Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Opções do grifo ${index + 1}`} accessibilityState={{ expanded: menu === h.id }} onPress={() => { setMenu(menu === h.id ? null : h.id); setDeleting(null); }} style={styles.menu}><Ionicons name="ellipsis-horizontal" size={21} color={palette.text} /></Pressable></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Ir ao grifo: ${h.highlightedText.slice(0, 70)}`} disabled={!location || busy} onPress={() => location && onNavigate(location.anchor)}><Text style={{ ...typography.body, color: palette.text }}>{h.highlightedText}</Text></Pressable>
      {location?.note ? <Text style={{ color: palette.secondaryText, lineHeight: 21 }}>{location.note}</Text> : null}
      {menu === h.id ? <View style={styles.content}>{deleting === h.id ? <><Text style={{ color: palette.text }}>Excluir este grifo e sua nota?</Text><View style={styles.row}>{button("Cancelar exclusão", () => setDeleting(null))}{button("Confirmar exclusão", () => void run(async () => { await appDependencies.highlightRepository.remove(h.id); await onSaved(); setMenu(null); setDeleting(null); if (editing?.id === h.id) { setEditing(null); setNote(""); } }))}</View></> : <View style={styles.row}>{location ? button("Editar grifo", () => { setEditing(h); setColor(h.colorLabel); setNote(location.note); setMenu(null); onCompose?.(); }) : null}{location?.anchor.kind === "epub-text" && canUse("flashcards") ? button("Criar flashcard", () => createFlashcard(h)) : null}{button(isPinned(h) ? "Desafixar trecho" : "Fixar trecho", () => void run(async () => { await appDependencies.highlightRepository.save(withPinned(h, !isPinned(h))); await onSaved(); setMenu(null); setMessage(isPinned(h) ? "Trecho desafixado." : "Trecho fixado no topo."); }))}{button("Excluir grifo", () => setDeleting(h.id))}</View>}</View> : null}
    </View>; })}
    {!visible.length ? <Text style={{ color: palette.secondaryText, lineHeight: 21 }}>{highlights.length ? "Nenhum grifo corresponde à busca." : "Seus trechos e notas aparecerão aqui. Toque em “Grifar um trecho” para começar."}</Text> : null}
    <StudyAction label="Exportar grifos e notas" icon="share-outline" disabled={busy} onPress={() => setExporting(true)} />
    {exporting ? <HighlightExportModal bookId={book.id} onClose={() => setExporting(false)} /> : null}
    <StudyDisclosure title="Cópia de segurança dos grifos">
    <Text style={{ color: palette.secondaryText }}>Guarde uma cópia dos seus apontamentos ou recupere uma cópia anterior.</Text>
    <View style={styles.row}>{button("Cópia de segurança", () => void saveBackup())}</View>
    <StudyDisclosure title="Restaurar uma cópia de segurança">
    <TextInput accessibilityLabel="Backup JSON dos grifos" value={backup} onChangeText={v => { setBackup(v); setPreview(null); }} multiline placeholder="Cole o JSON dos grifos deste livro" placeholderTextColor={palette.secondaryText} style={[styles.input, { color: palette.text, borderColor: palette.separator, minHeight: 100 }]} />
    {button("Conferir grifos importados", () => { try { setPreview(parseStudyHighlightsBackup(backup, book)); setError(null); } catch (e) { setPreview(null); setError(failureMessage(e, "Backup inválido.")); } })}
    {preview ? <><Text style={{ color: palette.text }}>{countLabel(preview.length, "grifo válido", "grifos válidos")}. Identificadores existentes serão preservados.</Text>{button("Importar grifos preservando os existentes", () => void run(async () => {
      const result = await appDependencies.highlightRepository.importPreservingExisting(book.id, preview);
      await onSaved(); setPreview(null); setMessage(backupImportResult(result.imported, result.skipped, "grifo", "grifos"));
    }))}</> : null}
    </StudyDisclosure></StudyDisclosure>
  </View>;
}
const styles = StyleSheet.create({ content: { gap: 12 }, label: { ...typography.body, fontWeight: "700" }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, swatch: { width: 46, height: 46, borderWidth: 2, borderRadius: 23, alignItems: "center", justifyContent: "center" }, dot: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" }, menu: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }, filter: { borderWidth: 1, borderRadius: 20, minHeight: 44, paddingHorizontal: 12, justifyContent: "center" }, input: { ...typography.body, minHeight: 46, maxHeight: 180, borderWidth: 1, borderRadius: 12, padding: 12, textAlignVertical: "top" }, record: { borderBottomWidth: 1, paddingVertical: 12, gap: 8 } });
