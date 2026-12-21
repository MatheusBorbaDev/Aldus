/**
 * Cartão de figura do PDF Original (15/12/2026, Estudo 2.0 ideia L3). Três passos: recortar a figura da página (ou usar a página
 * inteira), cobrir as partes a lembrar e, por fim, a pergunta e a nota opcionais. A página é desenhada à parte pelo visualizador
 * (`usePdfFigure`): a leitura, a posição e o zoom não mudam. O cartão vai para o deck do livro, neste aparelho; nada é enviado.
 * A área de desenho fica fora da rolagem, como no editor de desenho, para o arraste não virar rolagem no celular.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, ViewStyle, useWindowDimensions } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { createFlashcardDeckId, createFlashcardId, flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { PDF_FIGURE_CARD, PDF_FIGURE_PREVIEW, PdfFigureImage } from "@/src/domain/reader/pdfFigure";
import { FIGURE_DEFAULT_PROMPT, FIGURE_LIMITS, figureFlashcard, figureLimitMessage, rectBetween, withArea } from "@/src/domain/study/figureOcclusion";
import { bookDeckFor, newBookDeck, PassageBook } from "@/src/domain/study/passageFlashcard";
import { FlashcardDeck, FlashcardOcclusion } from "@/src/domain/types/flashcards";
import { failureMessage } from "@/src/domain/errors/failure";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { StudyAction } from "@/src/presentation/components/StudyPanelControls";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import type { RenderPdfFigure } from "@/src/presentation/hooks/usePdfFigure";
import { FigureAreas, FigureView } from "./FigureView";

type Step = "crop" | "areas" | "details";
// O site aceita esta propriedade de CSS; no Android ela não existe (mesmo cuidado do editor de desenho).
const touchStyle: ViewStyle & { touchAction?: "none" } = Platform.OS === "web" ? { touchAction: "none" } : {};

/** Imagem em que se arrasta para marcar um retângulo; devolve frações da imagem. */
function DrawSurface({ uri, width, height, label, onDrawn, overlay }: {
  uri: string; width: number; height: number; label: string;
  onDrawn: (rect: FlashcardOcclusion) => void;
  overlay: (draft: FlashcardOcclusion | null) => ReactNode;
}) {
  const [draft, setDraft] = useState<FlashcardOcclusion | null>(null);
  const state = useRef({ width, height, onDrawn, start: { x: 0, y: 0 } });
  state.current.width = width; state.current.height = height; state.current.onDrawn = onDrawn;
  // O ponto inicial vem do toque; os seguintes, do deslocamento acumulado (mais estável que a posição a cada movimento).
  const end = (dx: number, dy: number) => ({ x: state.current.start.x + dx / state.current.width, y: state.current.start.y + dy / state.current.height });
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: event => {
      state.current.start = { x: event.nativeEvent.locationX / state.current.width, y: event.nativeEvent.locationY / state.current.height };
      setDraft(null);
    },
    onPanResponderMove: (_, gesture) => setDraft(rectBetween(state.current.start, end(gesture.dx, gesture.dy), 0.001)),
    onPanResponderRelease: (_, gesture) => {
      const rect = rectBetween(state.current.start, end(gesture.dx, gesture.dy));
      setDraft(null);
      if (rect) state.current.onDrawn(rect);
    },
    onPanResponderTerminate: () => setDraft(null),
  }), []);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} {...responder.panHandlers} style={[{ width, height, backgroundColor: "#FFFFFF" }, touchStyle]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image source={{ uri }} style={{ width, height }} resizeMode="stretch" />
        {overlay(draft)}
      </View>
    </View>
  );
}

export function FigureCardComposer({ book, page: firstPage, totalPages, render, onClose, onDone }: {
  book: PassageBook;
  /** Página do leitor no momento (no modo de duas páginas por folha, a metade mostrada). */
  page: number;
  totalPages: number;
  render: RenderPdfFigure;
  onClose: () => void;
  /** Aviso curto no leitor depois de salvar (ou de não poder abrir). */
  onDone: (message: string) => void;
}) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { user, canUse } = useAuth();
  const allowed = !!user && canUse("flashcards");
  const repository = useMemo(() => (allowed ? flashcardsForUser(user!.id) : null), [allowed, user?.id]);
  const [decks, setDecks] = useState<FlashcardDeck[] | null>(null);
  const [page, setPage] = useState(firstPage);
  const [step, setStep] = useState<Step>("crop");
  const [preview, setPreview] = useState<PdfFigureImage | null>(null);
  const [crop, setCrop] = useState<FlashcardOcclusion | null>(null);
  const [image, setImage] = useState<{ value: PdfFigureImage; page: number; crop: string } | null>(null);
  const [areas, setAreas] = useState<FlashcardOcclusion[]>([]);
  const [prompt, setPrompt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [areaWidth, setAreaWidth] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(true);
  const cardId = useRef(createFlashcardId()), deckId = useRef(createFlashcardDeckId()), opened = useRef(Date.now());
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    if (!repository) { onDone("Flashcards não estão disponíveis para esta conta."); onClose(); return; }
    let active = true;
    repository.load().then(
      snapshot => {
        if (!active) return;
        const blocked = figureLimitMessage(snapshot);
        if (blocked) { onDone(blocked); onClose(); return; }
        setDecks(snapshot.decks);
      },
      () => { if (active) { onDone("Não foi possível abrir seus flashcards. Tente de novo."); onClose(); } },
    );
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- abre uma vez por conta.
  }, [repository]);

  // A página inteira, para escolher o recorte. Trocar de página recomeça o recorte.
  useEffect(() => {
    let active = true;
    setPreview(null); setCrop(null); setError(null); setBusy(`Desenhando a página ${page}…`);
    render(page, null, PDF_FIGURE_PREVIEW).then(result => {
      if (!active) return;
      setBusy(null); setPreview(result);
      if (!result) setError("Não foi possível desenhar esta página. Volte à leitura e tente de novo.");
    });
    return () => { active = false; };
  }, [page, render, attempt]);

  const bookDeck = useMemo(() => (decks ? bookDeckFor(decks, book) ?? newBookDeck(book, deckId.current, opened.current) : null), [decks, book.id, book.title]);
  const working = busy !== null;
  const drafted = areas.length > 0 || !!prompt.trim() || !!note.trim();
  const requestClose = () => { if (busy === "Salvando…") return; if (drafted) setLeaving(true); else onClose(); };

  // Recorte escolhido → imagem do cartão, em resolução própria. Voltar ao recorte sem mudá-lo mantém as partes já cobertas.
  const advanceFromCrop = async () => {
    const key = JSON.stringify(crop);
    if (image && image.page === page && image.crop === key) { setStep("areas"); return; }
    setBusy("Recortando a figura…"); setError(null);
    const result = await render(page, crop, PDF_FIGURE_CARD);
    if (!mounted.current) return;
    setBusy(null);
    if (!result) { setError("Não foi possível recortar a figura. Tente de novo ou recorte uma parte menor da página."); return; }
    setImage({ value: result, page, crop: key }); setAreas([]); setStep("areas");
  };
  // Calcula fora da atualização de estado: um erro lá dentro derrubaria a tela em vez de virar aviso. Um arraste por vez,
  // e a superfície sempre chama a versão mais nova desta função, então `areas` está em dia.
  const addArea = (rect: FlashcardOcclusion) => {
    try { setAreas(withArea(areas, rect)); setError(null); } catch (e) { setError(failureMessage(e, `Cubra até ${FIGURE_LIMITS.areas} partes numa figura.`)); }
  };

  const save = async () => {
    if (!repository || !image || working) return;
    setBusy("Salvando…"); setError(null);
    try {
      const snapshot = await repository.load();
      // Uma nova tentativa depois de falha não conta o próprio cartão contra o limite.
      const blocked = figureLimitMessage({ cards: snapshot.cards.filter(card => card.id !== cardId.current) }, image.value.dataUrl.length);
      if (blocked) throw new Error(blocked);
      const deck = bookDeckFor(snapshot.decks, book) ?? newBookDeck(book, deckId.current, opened.current);
      const card = figureFlashcard({ id: cardId.current, deckId: deck.id, book, page: image.page, image: image.value, areas, prompt, note, now: Date.now() });
      if (!snapshot.decks.some(value => value.id === deck.id)) await repository.createDeck(deck);
      await repository.createCards([card]);
      onDone(`Cartão de figura criado no deck “${deck.title}”.`);
      onClose();
    } catch (e) {
      if (!mounted.current) return;
      setBusy(null); setError(failureMessage(e, "Não foi possível salvar o cartão. Tente de novo."));
    }
  };

  // Figura que cabe na largura e em cerca de metade da altura da janela (no celular deitado, menos).
  const maxHeight = Math.max(160, Math.floor((window.height - insets.top - insets.bottom) * 0.5));
  const fit = (source: PdfFigureImage) => {
    const ratio = source.height / source.width, width = Math.max(1, Math.min(areaWidth, maxHeight / ratio));
    return { width: Math.floor(width), height: Math.floor(width * ratio) };
  };
  const surfaceImage = step === "crop" ? preview : step === "areas" ? image?.value ?? null : null;
  const size = surfaceImage && areaWidth ? fit(surfaceImage) : null;
  const button = (label: string, action: () => void, disabled = false, primary = false) => <StudyAction label={label} onPress={action} disabled={working || disabled} primary={primary} />;
  // Sair não espera a página ser desenhada; só o salvamento segura a tela.
  const saving = busy === "Salvando…";
  const exit = (label: string, action: () => void, primary = false) => <StudyAction label={label} onPress={action} disabled={saving} primary={primary} />;
  const input = [styles.input, { color: palette.text, borderColor: palette.separator, backgroundColor: palette.input }];
  const stepTitle = step === "crop" ? "1 de 3 · Recorte a figura" : step === "areas" ? "2 de 3 · Cubra as partes" : "3 de 3 · Pergunta e nota";

  return (
    <Modal visible animationType="slide" onRequestClose={requestClose}>
      <View style={[styles.screen, { backgroundColor: palette.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: palette.separator }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>Cartão de figura</Text>
            <Text numberOfLines={1} style={{ ...typography.bodySmall, color: palette.secondaryText }}>{stepTitle} · Página {step === "crop" ? page : image?.page ?? page}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar o cartão de figura" disabled={busy === "Salvando…"} onPress={requestClose} style={styles.close}>
            <Ionicons name="close" size={24} color={palette.text} />
          </Pressable>
        </View>

        {step !== "details" ? (
          <View onLayout={event => setAreaWidth(Math.max(0, Math.floor(event.nativeEvent.layout.width) - 32))} style={[styles.stage, { minHeight: Math.min(maxHeight, 200) + 24 }]}>
            {surfaceImage && size ? (
              <DrawSurface
                key={step}
                uri={surfaceImage.dataUrl}
                width={size.width}
                height={size.height}
                label={step === "crop" ? `Página ${page}. Arraste para recortar a figura.` : `Figura recortada. ${countLabel(areas.length, "parte coberta", "partes cobertas")}. Arraste para cobrir outra.`}
                onDrawn={rect => { if (step === "crop") setCrop(rect); else addArea(rect); }}
                overlay={draft => step === "crop"
                  ? <>{crop ? <View style={{ position: "absolute", left: crop.x * size.width, top: crop.y * size.height, width: crop.width * size.width, height: crop.height * size.height, borderWidth: 3, borderStyle: "dashed", borderColor: palette.accent }} /> : null}
                    {draft ? <View style={{ position: "absolute", left: draft.x * size.width, top: draft.y * size.height, width: draft.width * size.width, height: draft.height * size.height, borderWidth: 2, borderColor: palette.accent }} /> : null}</>
                  : <FigureAreas areas={areas} width={size.width} height={size.height} mode="edit" draft={draft} />}
              />
            ) : busy && busy !== "Salvando…" ? (
              <View accessibilityLiveRegion="polite" style={styles.waiting}><ActivityIndicator color={palette.accent} /><Text style={{ color: palette.secondaryText }}>{busy}</Text></View>
            ) : null}
          </View>
        ) : null}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {leaving ? (
            <View accessibilityLiveRegion="polite" style={[styles.discard, { borderColor: palette.separator }]}>
              <Text style={{ color: palette.text, fontWeight: "700" }}>Descartar este cartão de figura?</Text>
              <View style={styles.row}>{exit("Continuar editando", () => setLeaving(false), true)}{exit("Descartar", onClose)}</View>
            </View>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text> : null}
          {busy && (step === "details" || surfaceImage) ? <Text accessibilityLiveRegion="polite" style={{ color: palette.secondaryText }}>{busy}</Text> : null}

          {step === "crop" ? <>
            <Text style={[styles.help, { color: palette.secondaryText }]}>Arraste sobre a página para recortar a figura, como um diagrama ou um mapa. Sem recorte, o cartão usa a página inteira.</Text>
            {button(crop ? "Avançar com o recorte" : "Avançar com a página inteira", () => void advanceFromCrop(), !preview, true)}
            {crop ? button("Desfazer o recorte", () => setCrop(null)) : null}
            {!preview && !working ? button("Tentar de novo", () => setAttempt(value => value + 1)) : null}
            {totalPages > 1 ? <View style={styles.row}>
              {button("Página anterior", () => setPage(value => value - 1), page <= 1)}
              {button("Próxima página", () => setPage(value => value + 1), page >= totalPages)}
            </View> : null}
          </> : null}

          {step === "areas" ? <>
            <Text style={[styles.help, { color: palette.secondaryText }]}>Arraste sobre cada parte que você quer lembrar (até {FIGURE_LIMITS.areas}). Elas ficam cobertas na frente do cartão e aparecem no verso.</Text>
            <Text style={{ color: palette.text, fontWeight: "700" }}>{areas.length ? countLabel(areas.length, "parte coberta", "partes cobertas") : "Nenhuma parte coberta ainda"}</Text>
            {button("Avançar", () => { setError(null); setStep("details"); }, !areas.length, true)}
            {areas.length ? button("Desfazer a última parte", () => { setError(null); setAreas(current => current.slice(0, -1)); }) : null}
            {button("Voltar ao recorte", () => { setError(null); setStep("crop"); })}
          </> : null}

          {step === "details" && image ? <>
            <FigureView uri={image.value.dataUrl} figure={{ width: image.value.width, height: image.value.height, page: image.page, areas }} mode="cover" maxHeight={Math.max(140, maxHeight * 0.7)} />
            <Text style={[styles.help, { color: palette.secondaryText }]}>A pergunta aparece na frente do cartão; a nota, no verso. As duas são opcionais.</Text>
            <TextInput accessibilityLabel="Pergunta (opcional)" placeholder={FIGURE_DEFAULT_PROMPT} placeholderTextColor={palette.secondaryText} value={prompt} onChangeText={setPrompt} maxLength={FIGURE_LIMITS.prompt} editable={!working} style={input} />
            <TextInput accessibilityLabel="Nota (opcional)" placeholder="Nota no verso (opcional)" placeholderTextColor={palette.secondaryText} value={note} onChangeText={setNote} maxLength={FIGURE_LIMITS.note} editable={!working} multiline style={[input, { minHeight: 88, textAlignVertical: "top" }]} />
            {bookDeck ? <Text style={{ ...typography.bodySmall, color: palette.secondaryText }}>Vai para o deck “{bookDeck.title}”.</Text> : null}
            {button(busy === "Salvando…" ? "Salvando…" : "Salvar cartão", () => void save(), !bookDeck || !areas.length, true)}
            {button("Voltar às partes", () => { setError(null); setStep("areas"); })}
          </> : null}
          {exit("Cancelar", requestClose)}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 20, paddingRight: 8, paddingVertical: 10, borderBottomWidth: 1 },
  heading: { ...typography.heading, fontWeight: "700" },
  close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  stage: { paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  waiting: { alignItems: "center", gap: 10, padding: 24 },
  content: { padding: 16, gap: 12 },
  help: { ...typography.body },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  discard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  input: { ...typography.body, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48 },
});
