import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Pressable,
  View,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  EDITABLE_FLASHCARD_KINDS,
  FLASHCARD_LIMITS,
  Flashcard,
  FlashcardCloze,
  FlashcardDeck,
  FlashcardDrawing,
  FlashcardKind,
  flashcardKind,
  newFlashcardSource,
  validateFlashcardContent,
} from "@/src/domain/types/flashcards";
import { clozeFrontText, clozeWords, isClozeWordSelected, retainClozes, toggleClozeWord, trimClozeText } from "@/src/domain/study/flashcardCloze";
import { createFlashcardId } from "@/src/data/local/FlashcardRepository";
import { FlashcardCardView } from "./FlashcardCardView";
import { AppThemePalette } from "@/src/theme/tokens";
import { DrawingEditor, FlashcardVisual } from "./FlashcardVisual";
import { FigureView } from "./FigureView";
import { FIGURE_DEFAULT_PROMPT } from "@/src/domain/study/figureOcclusion";
import { failureMessage } from "@/src/domain/errors/failure";

interface FlashcardCreateModalProps {
  visible: boolean;
  decks: FlashcardDeck[];
  initialDeckId?: string;
  initialCard?: Flashcard | null;
  /** `initialCard` é um rascunho novo (trecho do leitor, 07/12/2026): título "Novo flashcard", gravado como novo. */
  draft?: boolean;
  onClose: () => void;
  onSave: (card: Flashcard) => Promise<void>;
  /** Excluir o flashcard aberto (auditoria 08/12/2026, M29); só aparece para um flashcard que já existe, e pede confirmação. */
  onDelete?: () => Promise<void>;
  palette: AppThemePalette;
}

export function FlashcardCreateModal({
  visible,
  decks,
  initialDeckId,
  initialCard,
  draft = false,
  onClose,
  onSave,
  onDelete,
  palette,
}: FlashcardCreateModalProps) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const saving = useRef(false);
  const draftId = useRef("");
  const pendingNavigation = useRef<(() => void) | null>(null);
  const allowNavigation = useRef(false);
  const [selectedDeckId, setSelectedDeckId] = useState(
    initialDeckId || decks[0]?.id || "",
  );
  // Tipo do flashcard (Estudo 2.0, fase 1). Novo começa em "Pergunta"; editar mantém o tipo gravado (sem tipo = V/F).
  const initialKind = (card?: Flashcard | null): FlashcardKind => (card ? flashcardKind(card) ?? "true-false" : "question");
  const [kind, setKind] = useState<FlashcardKind>("question");
  const [clozes, setClozes] = useState<FlashcardCloze[]>([]);
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [correctOption, setCorrectOption] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [statement, setStatement] = useState("");
  const [isTrue, setIsTrue] = useState<boolean | null>(null);
  const [explanation, setExplanation] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [drawing, setDrawing] = useState<FlashcardDrawing | null>(null);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  useEffect(() => {
    if (!visible) return;
    draftId.current = initialCard?.id ?? createFlashcardId();
    setSelectedDeckId(
      initialCard?.deckId ?? initialDeckId ?? decks[0]?.id ?? "",
    );
    setKind(initialKind(initialCard));
    setClozes(initialCard?.clozes ?? []);
    setOptions(initialCard?.options?.length ? [...initialCard.options] : ["", ""]);
    setCorrectOption(Number.isInteger(initialCard?.correctOption) ? initialCard!.correctOption! : null);
    setTitle(initialCard?.title ?? "");
    setStatement(initialCard?.statement ?? initialCard?.front ?? "");
    setIsTrue(
      typeof initialCard?.isTrue === "boolean" ? initialCard.isTrue : null,
    );
    setExplanation(initialCard?.explanation ?? initialCard?.back ?? "");
    setImageUrl(initialCard?.imageUrl ?? "");
    setDrawing(initialCard?.drawing ?? null);
    setDrawingOpen(false);
    setDiscardOpen(false);
    setDeleteOpen(false);
    setPreviewTab("edit");
    setError(null);
  }, [visible, initialCard?.id, initialDeckId]);
  const [previewTab, setPreviewTab] = useState<
    "edit" | "preview-front" | "preview-back"
  >("edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed =
    kind !== initialKind(initialCard) ||
    JSON.stringify(clozes) !== JSON.stringify(initialCard?.clozes ?? []) ||
    JSON.stringify(options) !== JSON.stringify(initialCard?.options?.length ? initialCard.options : ["", ""]) ||
    correctOption !== (Number.isInteger(initialCard?.correctOption) ? initialCard!.correctOption! : null) ||
    title !== (initialCard?.title ?? "") ||
    statement !== (initialCard?.statement ?? initialCard?.front ?? "") ||
    explanation !== (initialCard?.explanation ?? initialCard?.back ?? "") ||
    isTrue !== (initialCard?.isTrue ?? null) ||
    imageUrl !== (initialCard?.imageUrl ?? "") ||
    JSON.stringify(drawing) !== JSON.stringify(initialCard?.drawing ?? null) ||
    selectedDeckId !==
      (initialCard?.deckId ?? initialDeckId ?? decks[0]?.id ?? "");
  useEffect(() => {
    if (!visible) return;
    allowNavigation.current = false;
    const remove = navigation.addListener("beforeRemove", (event) => {
      if (
        allowNavigation.current ||
        (!changed && !drawingOpen && !saving.current)
      )
        return;
      event.preventDefault();
      if (saving.current) return;
      pendingNavigation.current = () => navigation.dispatch(event.data.action);
      setDiscardOpen(true);
    });
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (changed || drawingOpen || saving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    if (Platform.OS === "web")
      window.addEventListener("beforeunload", beforeUnload);
    return () => {
      remove();
      if (Platform.OS === "web")
        window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [visible, changed, drawingOpen, navigation]);

  const resetForm = () => {
    setKind("question");
    setClozes([]);
    setOptions(["", ""]);
    setCorrectOption(null);
    setTitle("");
    setStatement("");
    setIsTrue(null);
    setExplanation("");
    setImageUrl("");
    setDrawing(null);
    setPreviewTab("edit");
    setError(null);
  };

  const handleClose = () => {
    if (saving.current) return;
    if (deleteOpen) {
      setDeleteOpen(false);
      return;
    }
    if (drawingOpen) {
      setDrawingOpen(false);
      return;
    }
    if (changed) setDiscardOpen(true);
    else onClose();
  };

  const attachImage = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/png", "image/jpeg", "image/webp"],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.size || asset.size > 3 * 1024 * 1024)
        throw new Error("Escolha uma imagem PNG, JPEG ou WebP de até 3 MB.");
      const mime = asset.mimeType;
      if (!mime || !["image/png", "image/jpeg", "image/webp"].includes(mime))
        throw new Error("Formato de imagem não suportado.");
      let data: string;
      if (Platform.OS === "web") {
        const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
        data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () =>
            reject(new Error("Não foi possível ler a imagem."));
          reader.readAsDataURL(blob);
        });
      } else
        data = `data:${mime};base64,${await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 })}`;
      setImageUrl(data);
      setDrawing(null);
      setError(null);
    } catch (failure) {
      setError(
        failureMessage(failure, "Não foi possível anexar a imagem."),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  // Conteúdo gravado conforme o tipo; campos de outro tipo não vão junto (trocar de tipo no editor não deixa sobra).
  const content = (): Pick<Flashcard, "kind" | "title" | "statement" | "isTrue" | "explanation" | "clozes" | "options" | "correctOption" | "front" | "back"> => {
    const cloze = trimClozeText(statement, clozes);
    // Figura (15/12/2026): a pergunta é opcional; vazia, volta a pergunta padrão.
    const text = kind === "cloze" ? cloze.text : kind === "occlusion" ? statement.trim() || FIGURE_DEFAULT_PROMPT : statement.trim();
    const answer = explanation.trim();
    const choices = options.map((option) => option.trim());
    return {
      kind,
      title: title.trim() || undefined,
      statement: text,
      isTrue: kind === "true-false" && isTrue !== null ? isTrue : undefined,
      explanation: answer,
      clozes: kind === "cloze" ? cloze.clozes : undefined,
      options: kind === "multiple-choice" ? choices : undefined,
      correctOption: kind === "multiple-choice" && correctOption !== null ? correctOption : undefined,
      front: kind === "cloze" ? clozeFrontText(cloze.text, cloze.clozes) : text,
      back: kind === "cloze" ? cloze.text : kind === "multiple-choice" ? choices[correctOption ?? -1] ?? answer : answer,
    };
  };

  const validate = (): string | null => {
    if (!decks.some((d) => d.id === selectedDeckId))
      return "Selecione um deck de destino.";
    return validateFlashcardContent({ ...content(), imageUrl: imageUrl.trim() || null, figure: initialCard?.figure ?? null });
  };

  const handleSave = async () => {
    if (saving.current) return;
    const err = validate();
    if (err) {
      setError(err);
      return;
    }

    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const now = Date.now();
      const newCard: Flashcard = {
        ...initialCard,
        id: draftId.current,
        deckId: selectedDeckId,
        ...content(),
        imageUrl: imageUrl.trim() || null,
        drawing,
        difficulty: initialCard?.difficulty ?? "MEDIUM",
        tags: initialCard?.tags ?? ["manual"],
        status: "approved",
        interval: initialCard?.interval ?? 1,
        repetition: initialCard?.repetition ?? 0,
        easeFactor: initialCard?.easeFactor ?? 2.5,
        dueAt: initialCard?.dueAt ?? now,
        source: initialCard?.source ?? newFlashcardSource({ kind: "manual" }),
        createdAt: initialCard?.createdAt ?? now,
        updatedAt: now,
      };

      await onSave(newCard);
      resetForm();
      onClose();
    } catch (failure) {
      setError(
        failureMessage(failure, "Não foi possível salvar o flashcard."),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  // Excluir (auditoria 08/12/2026, M29): só depois do "Sim"; se falhar, volta à edição com a mensagem e nada some.
  const handleDelete = async () => {
    if (saving.current || !onDelete) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await onDelete();
      resetForm();
      onClose();
    } catch (failure) {
      setError(failureMessage(failure, "Não foi possível excluir o flashcard."));
    } finally {
      setDeleteOpen(false);
      saving.current = false;
      setBusy(false);
    }
  };

  const previewContent = content();
  const previewCard: Flashcard = {
    id: "preview-card",
    deckId: selectedDeckId,
    ...previewContent,
    title: title.trim() || (kind === "true-false" ? "Título de exemplo" : undefined),
    statement:
      previewContent.statement ||
      (kind === "cloze" ? "Escreva o texto e toque nas palavras para escondê-las." : "Escreva o texto para ver como o flashcard ficará."),
    explanation:
      previewContent.explanation || (kind === "question" ? "Aqui aparecerá a resposta." : kind === "cloze" ? "" : "Aqui aparecerá a explicação detalhada do verso."),
    imageUrl: imageUrl.trim() || null,
    drawing,
    figure: initialCard?.figure ?? null,
    difficulty: "MEDIUM",
    tags: [],
    status: "draft",
    interval: 1,
    repetition: 0,
    easeFactor: 2.5,
    dueAt: Date.now(),
    source: newFlashcardSource({ kind: "manual" }),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          styles.screen,
          {
            backgroundColor: palette.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: palette.separator }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar"
            onPress={handleClose}
            style={styles.headerButton}
          >
            <Ionicons name="close" size={24} color={palette.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            {initialCard && !draft ? "Editar flashcard" : "Novo flashcard"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={busy ? "Salvando o flashcard" : "Salvar"}
            disabled={busy}
            onPress={() => void handleSave()}
            style={[styles.saveButton, { backgroundColor: palette.accent }]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={palette.onAccent ?? palette.background} />
            ) : (
              <Text style={[styles.saveButtonText, { color: palette.onAccent ?? palette.background }]}>Salvar</Text>
            )}
          </Pressable>
        </View>

        {/* Abas: Edição / Prévia Frente / Prévia Verso */}
        <View
          style={[styles.tabBar, { backgroundColor: palette.surfaceSecondary }]}
        >
          <Pressable
            onPress={() => setPreviewTab("edit")}
            style={[
              styles.tabButton,
              previewTab === "edit" && {
                backgroundColor: palette.panel,
                borderColor: palette.separator,
                borderWidth: 1,
              },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                {
                  color:
                    previewTab === "edit"
                      ? palette.text
                      : palette.secondaryText,
                },
              ]}
            >
              Edição
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setPreviewTab("preview-front")}
            style={[
              styles.tabButton,
              previewTab === "preview-front" && {
                backgroundColor: palette.panel,
                borderColor: palette.separator,
                borderWidth: 1,
              },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                {
                  color:
                    previewTab === "preview-front"
                      ? palette.text
                      : palette.secondaryText,
                },
              ]}
            >
              Prévia (Frente)
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setPreviewTab("preview-back")}
            style={[
              styles.tabButton,
              previewTab === "preview-back" && {
                backgroundColor: palette.panel,
                borderColor: palette.separator,
                borderWidth: 1,
              },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                {
                  color:
                    previewTab === "preview-back"
                      ? palette.text
                      : palette.secondaryText,
                },
              ]}
            >
              Prévia (Verso)
            </Text>
          </Pressable>
        </View>

        {error ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: "rgba(220, 38, 38, 0.1)" },
            ]}
          >
            <Ionicons name="alert-circle" size={18} color={palette.danger ?? "#DC2626"} />
            <Text style={[styles.errorText, { color: palette.danger ?? palette.accent }]}>{error}</Text>
          </View>
        ) : null}

        {/* Conteúdo principal */}
        {discardOpen ? (
          <View style={{ padding: 20, gap: 12 }}>
            <Text style={{ color: palette.text }}>
              Descartar as alterações não salvas?
            </Text>
            <Pressable
              onPress={() => {
                pendingNavigation.current = null;
                setDiscardOpen(false);
              }}
              style={{ minHeight: 48 }}
            >
              <Text style={{ color: palette.accent }}>Continuar editando</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                allowNavigation.current = true;
                resetForm();
                setDiscardOpen(false);
                onClose();
                pendingNavigation.current?.();
                pendingNavigation.current = null;
              }}
              style={{ minHeight: 48 }}
            >
              <Text style={{ color: palette.text }}>Descartar e sair</Text>
            </Pressable>
          </View>
        ) : deleteOpen ? (
          <View style={{ padding: 20, gap: 12 }}>
            <Text accessibilityRole="alert" style={{ color: palette.text }}>
              Excluir este flashcard? Ele sai do deck e das próximas revisões. Não dá para desfazer.
            </Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void handleDelete()} style={{ minHeight: 48, justifyContent: "center" }}>
              <Text style={{ color: palette.danger }}>Sim, excluir o flashcard</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setDeleteOpen(false)} style={{ minHeight: 48, justifyContent: "center" }}>
              <Text style={{ color: palette.accent }}>Manter o flashcard</Text>
            </Pressable>
          </View>
        ) : drawingOpen ? (
          <View style={{ padding: 16 }}>
            <DrawingEditor
              initial={drawing}
              palette={palette}
              onCancel={() => setDrawingOpen(false)}
              onSave={(value) => {
                setDrawing(value.strokes.length ? value : null);
                setImageUrl("");
                setDrawingOpen(false);
              }}
            />
          </View>
        ) : previewTab === "edit" ? (
          <ScrollView
            contentContainerStyle={styles.formContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Seleção do Deck */}
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              Deck de destino *
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.deckList}
            >
              {decks.map((deck) => {
                const isSelected = selectedDeckId === deck.id;
                return (
                  <Pressable
                    key={deck.id}
                    onPress={() => setSelectedDeckId(deck.id)}
                    style={[
                      styles.deckChip,
                      {
                        backgroundColor: isSelected
                          ? palette.accent
                          : palette.surface,
                        borderColor: isSelected
                          ? palette.accent
                          : palette.separator,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.deckChipText,
                        { color: isSelected ? palette.onAccent ?? palette.background : palette.text },
                      ]}
                    >
                      {deck.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Tipo do flashcard. A figura não troca de tipo: ela só nasce no leitor do PDF, com a imagem e as partes cobertas. */}
            {kind !== "occlusion" ? <>
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              Tipo de flashcard
            </Text>
            <View accessibilityRole="radiogroup" style={styles.kindRow}>
              {EDITABLE_FLASHCARD_KINDS.map((item) => {
                const on = kind === item.kind;
                return (
                  <Pressable
                    key={item.kind}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={item.label}
                    onPress={() => { setKind(item.kind); setError(null); }}
                    style={[styles.deckChip, { backgroundColor: on ? palette.accent : palette.surface, borderColor: on ? palette.accent : palette.separator }]}
                  >
                    <Text style={[styles.deckChipText, { color: on ? palette.onAccent ?? palette.background : palette.text }]}>{item.short}</Text>
                  </Pressable>
                );
              })}
            </View>
            </> : null}

            {/* Título */}
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              {kind === "true-false" ? "Título *" : "Título (opcional)"}
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Ex: Revolução Industrial, Lei de Newton..."
              placeholderTextColor={palette.secondaryText}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.separator,
                  backgroundColor: palette.surface,
                },
              ]}
            />

            {/* Afirmação / Pergunta */}
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              {kind === "true-false" ? "Afirmação (Verdadeiro ou Falso) *" : kind === "cloze" ? "Texto *" : kind === "occlusion" ? "Pergunta (opcional)" : "Pergunta *"}
            </Text>
            <TextInput
              value={statement}
              accessibilityLabel={kind === "true-false" ? "Afirmação" : kind === "cloze" ? "Texto da lacuna" : "Pergunta"}
              onChangeText={(value) => {
                setClozes((current) => retainClozes(statement, value, current));
                setStatement(value);
              }}
              placeholder={kind === "occlusion" ? FIGURE_DEFAULT_PROMPT : kind === "true-false" ? "Escreva a afirmação que o estudante irá julgar..." : kind === "cloze" ? "Escreva ou cole a frase; depois toque nas palavras que quer esconder." : "Ex.: Como Bentinho descreve os olhos de Capitu?"}
              placeholderTextColor={palette.secondaryText}
              multiline
              numberOfLines={3}
              style={[
                styles.textArea,
                {
                  color: palette.text,
                  borderColor: palette.separator,
                  backgroundColor: palette.surface,
                },
              ]}
            />

            {kind === "cloze" ? (
              <View style={{ gap: 8 }}>
                <Text style={[styles.fieldLabel, { color: palette.text }]}>
                  Toque nas palavras que quer esconder *
                </Text>
                {statement.trim().length > FLASHCARD_LIMITS.clozeText ? (
                  <Text style={[styles.hintText, { color: palette.danger ?? palette.accent }]}>Use até 2.000 caracteres numa lacuna.</Text>
                ) : !statement.trim() ? (
                  <Text style={[styles.hintText, { color: palette.secondaryText }]}>As palavras do texto aparecem aqui.</Text>
                ) : (
                  <View style={styles.wordWrap}>
                    {clozeWords(statement).map((word) => {
                      const hidden = isClozeWordSelected(word, clozes);
                      return (
                        <Pressable
                          key={word.start}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: hidden }}
                          accessibilityLabel={`${hidden ? "Mostrar" : "Esconder"} ${word.text}`}
                          onPress={() => {
                            const next = toggleClozeWord(statement, clozes, word);
                            if (next) { setClozes(next); setError(null); }
                            else setError("Use até 20 lacunas num flashcard.");
                          }}
                          style={[styles.wordChip, { borderColor: hidden ? palette.accent : palette.separator, backgroundColor: hidden ? palette.accentSoft ?? palette.surfaceSecondary : palette.surface }]}
                        >
                          <Text style={{ color: hidden ? palette.accent : palette.text, fontWeight: hidden ? "700" : "400" }}>{word.text}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {clozes.length ? (
                  <Text style={[styles.hintText, { color: palette.secondaryText }]}>Frente: {clozeFrontText(statement, clozes)}</Text>
                ) : null}
              </View>
            ) : null}

            {kind === "multiple-choice" ? (
              <View style={{ gap: 8 }}>
                <Text style={[styles.fieldLabel, { color: palette.text }]}>
                  Alternativas * (marque a correta)
                </Text>
                {options.map((option, index) => (
                  <View key={index} style={styles.optionRow}>
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: correctOption === index }}
                      accessibilityLabel={`Marcar a alternativa ${String.fromCharCode(65 + index)} como correta`}
                      onPress={() => { setCorrectOption(index); setError(null); }}
                      style={styles.optionMark}
                    >
                      <Ionicons name={correctOption === index ? "checkmark-circle" : "ellipse-outline"} size={24} color={correctOption === index ? palette.accent : palette.secondaryText} />
                    </Pressable>
                    <TextInput
                      value={option}
                      accessibilityLabel={`Alternativa ${String.fromCharCode(65 + index)}`}
                      onChangeText={(value) => setOptions((current) => current.map((item, i) => (i === index ? value : item)))}
                      placeholder={`Alternativa ${String.fromCharCode(65 + index)}`}
                      placeholderTextColor={palette.secondaryText}
                      style={[styles.input, styles.optionInput, { color: palette.text, borderColor: palette.separator, backgroundColor: palette.surface }]}
                    />
                    {options.length > FLASHCARD_LIMITS.minOptions ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remover a alternativa ${String.fromCharCode(65 + index)}`}
                        onPress={() => {
                          setOptions((current) => current.filter((_, i) => i !== index));
                          setCorrectOption((current) => (current === null || current === index ? null : current > index ? current - 1 : current));
                        }}
                        style={styles.optionMark}
                      >
                        <Ionicons name="trash-outline" size={20} color={palette.secondaryText} />
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                {options.length < FLASHCARD_LIMITS.maxOptions ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setOptions((current) => [...current, ""])}
                    style={[styles.truthButton, { backgroundColor: palette.surface, alignSelf: "flex-start" }]}
                  >
                    <Text style={{ color: palette.text }}>Adicionar alternativa</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {/* Gabarito Consciente (só V/F) */}
            {kind === "true-false" ? (<>
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              Gabarito oficial *
            </Text>
            <View style={styles.truthButtonGroup}>
              <Pressable
                onPress={() => setIsTrue(true)}
                style={[
                  styles.truthButton,
                  {
                    backgroundColor:
                      isTrue === true ? palette.accent : palette.surface,
                    borderColor:
                      isTrue === true ? palette.accent : palette.separator,
                  },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={isTrue === true ? palette.onAccent ?? palette.background : palette.accent}
                />
                <Text
                  style={[
                    styles.truthButtonText,
                    { color: isTrue === true ? palette.onAccent ?? palette.background : palette.text },
                  ]}
                >
                  Verdadeiro
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setIsTrue(false)}
                style={[
                  styles.truthButton,
                  {
                    backgroundColor:
                      isTrue === false ? palette.accent : palette.surface,
                    borderColor:
                      isTrue === false ? palette.accent : palette.separator,
                  },
                ]}
              >
                <Ionicons
                  name="close-circle"
                  size={20}
                  color={isTrue === false ? palette.onAccent ?? palette.background : palette.accent}
                />
                <Text
                  style={[
                    styles.truthButtonText,
                    { color: isTrue === false ? palette.onAccent ?? palette.background : palette.text },
                  ]}
                >
                  Falso
                </Text>
              </Pressable>
            </View>
            </>) : null}

            {/* Explicação no verso */}
            <View style={styles.explanationHeader}>
              <Text style={[styles.fieldLabel, { color: palette.text }]}>
                {kind === "true-false" ? "Explicação no verso *" : kind === "question" ? "Resposta *" : kind === "cloze" || kind === "occlusion" ? "Nota no verso (opcional)" : "Explicação (opcional)"}
              </Text>
              {kind === "true-false" && isTrue === false ? (
                <Text style={[styles.hintText, { color: palette.accent }]}>
                  Dica: apresente também a informação correta!
                </Text>
              ) : null}
            </View>
            <TextInput
              value={explanation}
              accessibilityLabel={kind === "question" ? "Resposta" : "Explicação"}
              onChangeText={setExplanation}
              placeholder={kind === "true-false" ? "Explique detalhadamente por que a afirmação é verdadeira ou falsa..." : kind === "question" ? "A resposta que você quer lembrar." : "Contexto ou comentário que aparece depois da resposta."}
              placeholderTextColor={palette.secondaryText}
              multiline
              numberOfLines={4}
              style={[
                styles.textArea,
                {
                  color: palette.text,
                  borderColor: palette.separator,
                  backgroundColor: palette.surface,
                },
              ]}
            />

            {/* Imagem / anexo opcional. Na figura, a imagem e as partes cobertas vêm do leitor do PDF e não se trocam aqui. */}
            {kind === "occlusion" ? (<>
            <Text style={[styles.fieldLabel, { color: palette.text }]}>Figura</Text>
            <FigureView uri={imageUrl || null} figure={initialCard?.figure} mode="cover" maxHeight={320} />
            <Text style={[styles.hintText, { color: palette.secondaryText }]}>As partes cobertas são escolhidas no leitor do PDF. Para outra figura, crie um novo cartão em Marcações.</Text>
            </>) : (<>
            <Text style={[styles.fieldLabel, { color: palette.text }]}>
              Imagem ou desenho (opcional)
            </Text>
            <FlashcardVisual imageUrl={imageUrl} drawing={drawing} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Pressable
                onPress={() => void attachImage()}
                style={[
                  styles.truthButton,
                  { backgroundColor: palette.surface },
                ]}
              >
                <Text style={{ color: palette.text }}>
                  {imageUrl || drawing ? "Substituir imagem" : "Anexar imagem"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setDrawingOpen(true)}
                style={[
                  styles.truthButton,
                  { backgroundColor: palette.surface },
                ]}
              >
                <Text style={{ color: palette.text }}>
                  {drawing ? "Editar desenho" : "Desenhar"}
                </Text>
              </Pressable>
              {imageUrl || drawing ? (
                <Pressable
                  onPress={() => {
                    setImageUrl("");
                    setDrawing(null);
                  }}
                  style={{ padding: 12, minHeight: 48 }}
                >
                  <Text style={{ color: palette.text }}>
                    Remover imagem/desenho
                  </Text>
                </Pressable>
              ) : null}
            </View>
            </>)}
            {onDelete && initialCard && !draft ? (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => setDeleteOpen(true)} style={{ padding: 12, minHeight: 48, justifyContent: "center" }}>
                <Text style={{ color: palette.danger }}>Excluir flashcard</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : (
          <View style={styles.previewContainer}>
            <FlashcardCardView
              card={previewCard}
              isFlipped={previewTab === "preview-back"}
              evaluation={null}
              palette={palette}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerButton: {
    padding: 6,
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  saveButton: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveButtonText: {
    color: "#171A1D",
    fontWeight: "700",
    fontSize: 14,
  },
  tabBar: {
    flexDirection: "row",
    padding: 6,
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
    gap: 6,
  },
  tabButton: {
    minHeight: 48,
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
  },
  formContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 6,
  },
  kindRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  wordWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  wordChip: { minHeight: 40, justifyContent: "center", borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  optionMark: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  optionInput: { flex: 1 },
  explanationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
  },
  hintText: {
    fontSize: 12,
    fontWeight: "600",
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  textArea: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  deckList: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  deckChip: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  deckChipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  truthButtonGroup: {
    flexDirection: "row",
    gap: 12,
  },
  truthButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  truthButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  previewContainer: {
    flex: 1,
    padding: 16,
    paddingBottom: 24,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
  },
  errorText: {
    color: "#DC2626",
    fontSize: 13,
    fontWeight: "600",
  },
});
