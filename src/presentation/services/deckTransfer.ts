// Exportar e importar decks (Estudo 2.0, fase 4). O arquivo é lido e gravado neste aparelho; nada é enviado.
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { saveTextFile } from "@/src/presentation/services/exportFile";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { DECK_CSV_MAX_BYTES, deckCsv, deckFileName, deckPlainText, fileKind } from "@/src/domain/study/deckCsv";
import { Flashcard, FlashcardDeck, flashcardKind, validateFlashcardContent } from "@/src/domain/types/flashcards";

/** Salva o deck; devolve a frase de confirmação, ou `null` se a pessoa desistiu de salvar. */
export async function exportDeck(deck: FlashcardDeck, cards: Flashcard[], format: "csv" | "txt"): Promise<string | null> {
  // Cartões de figura (15/12/2026) não vão em arquivo: a imagem fica neste aparelho.
  const figures = cards.filter(card => flashcardKind(card) === "occlusion").length;
  const known = cards.filter(card => fileKind(card) !== null), included = format === "csv" ? known : known.filter(card => validateFlashcardContent(card) === null);
  if (!included.length) throw new Error(figures && known.length === 0 ? "Cartões de figura não vão em arquivo: a imagem fica neste aparelho." : format === "csv" ? "Este deck não tem flashcards para exportar." : "Este deck não tem flashcards completos para exportar.");
  const saved = format === "csv"
    ? await saveTextFile(deckFileName(deck.title, "csv"), "text/csv", deckCsv(included))
    : await saveTextFile(deckFileName(deck.title, "txt"), "text/plain", deckPlainText(included));
  if (saved !== "saved") return null;
  const left = cards.length - included.length - figures;
  return `${countLabel(included.length, "flashcard exportado", "flashcards exportados")}${left ? `; ${countLabel(left, "ficou de fora por estar incompleto", "ficaram de fora por estarem incompletos")}` : ""}${figures ? `; ${countLabel(figures, "cartão de figura ficou", "cartões de figura ficaram")} só neste aparelho` : ""}. Desenhos, imagens e datas de revisão não vão no arquivo.`;
}

/** Abre o seletor de arquivos e devolve o texto escolhido; `null` quando a pessoa desiste. */
export async function pickDeckFile(): Promise<{ name: string; text: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ["text/*", "application/csv", "application/vnd.ms-excel", "text/comma-separated-values"], copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (asset.size && asset.size > DECK_CSV_MAX_BYTES) throw new Error("O arquivo passa de 5 MB.");
  const text = Platform.OS === "web" ? await (asset.file ?? await (await fetch(asset.uri)).blob()).text() : await FileSystem.readAsStringAsync(asset.uri);
  return { name: asset.name ?? "", text };
}
