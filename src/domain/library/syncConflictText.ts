import { HIGHLIGHT_COLOR_NAMES } from "@/src/domain/study/highlightColors";
import { LibraryEntityKind } from "@/src/domain/types/librarySync";
import { readHighlightLocation } from "@/src/domain/usecases/StudyHighlights";

const COLORS: Record<string, string> = HIGHLIGHT_COLOR_NAMES;
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const percent = (label: string, value: unknown) => typeof value === "number" && Number.isFinite(value) ? `${label}${Math.round(value * 100)}%` : null;

/** O que cada versão em conflito contém, para a pessoa escolher sabendo o que fica (30/11/2026: antes, grifo e nota apareciam sem texto). */
export function describeSyncVersion(kind: LibraryEntityKind, payload: Record<string, any>, deleted: boolean): string {
  if (deleted) return "Removido";
  const parts: Array<string | null> = kind === "highlight" ? [
    text(payload.highlightedText) && `“${text(payload.highlightedText)}”`,
    text(payload.startCfi) ? noteLabel(readHighlightLocation(payload as never)?.note) : null,
    COLORS[payload.colorLabel] ? `cor ${COLORS[payload.colorLabel]}` : null,
  ] : kind === "bookmark" ? [text(payload.textPreview) && `“${text(payload.textPreview)}”`, noteLabel(payload.note)]
    : kind === "progress" ? [percent("", payload.percentage)]
      : kind === "pdf_position" ? [percent("PDF Original: ", payload.originalProgress), percent("Leitura Livre: ", payload.reflowProgress)]
        : kind === "organization" ? [
          payload.favorite === true ? "Favorito" : null,
          Array.isArray(payload.collections) && payload.collections.length ? `Coleções: ${payload.collections.join(", ")}` : null,
          Array.isArray(payload.tags) && payload.tags.length ? `Etiquetas: ${payload.tags.join(", ")}` : null,
          text(payload.series) && `Série: ${text(payload.series)}`,
          typeof payload.rating === "number" ? `Nota: ${payload.rating}` : null,
          text(payload.review) && `Resenha: ${text(payload.review)}`,
        ] : [text(payload.title), text(payload.author)];
  return parts.filter(Boolean).join(" · ").slice(0, 1000) || "Sem detalhes para mostrar";
}

function noteLabel(value: unknown): string {
  return text(value) ? `nota: ${text(value)}` : "sem nota";
}

/** Nome de cada campo sincronizado, agrupado como a pessoa entende; o que não está aqui conta como "outros dados". */
const FIELD_LABELS: Record<string, string> = {
  title: "título", author: "autor",
  fileName: "arquivo do livro", fileSize: "arquivo do livro", fileHash: "arquivo do livro", format: "arquivo do livro",
  remotePath: "arquivo do livro", bundledAssetId: "arquivo do livro",
  totalChapters: "contagem de capítulos e palavras", totalWords: "contagem de capítulos e palavras",
  addedDate: "data em que entrou na biblioteca",
  catalogId: "ligação ao catálogo", catalogCategories: "ligação ao catálogo", catalogPages: "ligação ao catálogo",
  kind: "tipo de registro", recordFormat: "tipo de registro", coverUrl: "capa",
};

const stable = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item) ?? "null";

/**
 * Quando as duas versões têm a mesma descrição, diz o que de fato difere (22/12/2026: no site, 6 de 7 escolhas de livro mostravam
 * título e autor iguais dos dois lados, sem como decidir). Devolve null quando a descrição já mostra a diferença.
 */
export function describeSyncDifference(kind: LibraryEntityKind, account: { payload: Record<string, any>; deleted: boolean }, device: { payload: Record<string, any>; deleted: boolean }): string | null {
  if (describeSyncVersion(kind, account.payload, account.deleted) !== describeSyncVersion(kind, device.payload, device.deleted)) return null;
  const keys = [...new Set([...Object.keys(account.payload ?? {}), ...Object.keys(device.payload ?? {})])];
  const changed = keys.filter(key => stable(account.payload?.[key] ?? null) !== stable(device.payload?.[key] ?? null));
  if (!changed.length) return "O conteúdo é o mesmo nas duas versões; qualquer escolha mantém o livro como está.";
  const labels = [...new Set(changed.map(key => FIELD_LABELS[key] ?? "outros dados"))];
  return `O que difere: ${labels.join(", ")}.`;
}
