import { BookEntity, BookEntityKind, BookEntityPassage, Flashcard, FlashcardSnapshot, newFlashcardSource } from "@/src/domain/types/flashcards";
import type { TextReadingAnchor } from "@/src/domain/types/readingAnchor";

/**
 * Personagens e conceitos (Estudo 2.0, ideia L2, 15/12/2026): fichas que o leitor escreve sobre um livro (quem é Capitu, o que é o
 * Humanitismo), ligadas aos grifos que as sustentam. Ficam no estudo da conta, só neste aparelho. Nada aqui é sugerido nem completado
 * pelo app: o nome, a descrição e os trechos são da pessoa, e o flashcard só sai com a descrição escrita.
 */
export const ENTITY_LIMITS = Object.freeze({ name: 80, description: 1000, passages: 30, passageText: 2000, perBook: 200, total: 2000 });

export const ENTITY_KINDS: readonly { kind: BookEntityKind; label: string; plural: string; tag: string }[] = Object.freeze([
  { kind: "character", label: "Personagem", plural: "Personagens", tag: "personagem" },
  { kind: "concept", label: "Conceito", plural: "Conceitos", tag: "conceito" },
]);
export const entityKindMeta = (kind: BookEntityKind) => ENTITY_KINDS.find((item) => item.kind === kind) ?? ENTITY_KINDS[0];

export interface EntityDraft {
  kind: BookEntityKind;
  name: string;
  description: string;
}
export interface EntityBook {
  id: string;
  title: string;
}
export interface EntityPassageInput {
  highlightId: string;
  text: string;
  chapterTitle: string | null;
  anchor: TextReadingAnchor | null;
}

const UNREADABLE = "As fichas guardadas neste aparelho estão ilegíveis. Nada foi gravado.";
const oneLine = (value: string) => value.normalize("NFC").replace(/\s+/g, " ").trim();
/** Nome comparado sem acento, maiúscula nem espaço a mais. */
const nameKey = (value: string) => oneLine(value).normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
const cleanDescription = (value: string) => value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
const isKind = (value: unknown): value is BookEntityKind => value === "character" || value === "concept";
const isText = (value: unknown): value is string => typeof value === "string";
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function isPassage(value: unknown): value is BookEntityPassage {
  const item = value as BookEntityPassage | null;
  return !!item && typeof item === "object" && isText(item.highlightId) && isText(item.text) && (item.chapterTitle === null || isText(item.chapterTitle))
    && (item.anchor === null || (typeof item.anchor === "object" && item.anchor.kind === "epub-text")) && isTime(item.linkedAt);
}

/** Lê a ficha guardada; o que não tem o formato esperado não aparece, mas também não é apagado. */
export function isBookEntity(value: unknown): value is BookEntity {
  const item = value as BookEntity | null;
  return !!item && typeof item === "object" && isText(item.id) && !!item.id && isText(item.bookId) && !!item.bookId && isText(item.bookTitle)
    && isKind(item.kind) && isText(item.name) && !!item.name.trim() && isText(item.description) && Array.isArray(item.passages)
    && item.passages.every(isPassage) && isTime(item.createdAt) && isTime(item.updatedAt) && (item.cardId === undefined || isText(item.cardId));
}

function stored(entities: BookEntity[] | undefined): BookEntity[] {
  if (entities === undefined) return [];
  if (!Array.isArray(entities)) throw new Error(UNREADABLE);
  return entities;
}

function found(entities: BookEntity[], entityId: string): BookEntity {
  const entity = entities.find((item) => isBookEntity(item) && item.id === entityId);
  if (!entity) throw new Error("Esta ficha não existe mais.");
  return entity;
}

/** O que impede gravar o rascunho; `null` quando está pronto. */
export function entityDraftError(draft: EntityDraft): string | null {
  if (!isKind(draft.kind)) return "Escolha se é um personagem ou um conceito.";
  const name = oneLine(draft.name ?? "");
  if (!name) return "Escreva o nome.";
  if (name.length > ENTITY_LIMITS.name) return `Use até ${ENTITY_LIMITS.name} caracteres no nome.`;
  if (cleanDescription(draft.description ?? "").length > ENTITY_LIMITS.description)
    return `Use até ${ENTITY_LIMITS.description.toLocaleString("pt-BR")} caracteres na descrição.`;
  return null;
}

function checkedDraft(entities: BookEntity[], bookId: string, draft: EntityDraft, exceptId: string | null) {
  const error = entityDraftError(draft);
  if (error) throw new Error(error);
  const name = oneLine(draft.name);
  const key = nameKey(name);
  // Um personagem e um conceito podem ter o mesmo nome (Macunaíma, o herói e a ideia); dois personagens, não.
  if (entities.some((item) => isBookEntity(item) && item.id !== exceptId && item.bookId === bookId && item.kind === draft.kind && nameKey(item.name) === key))
    throw new Error(`Já há ${draft.kind === "character" ? "um personagem" : "um conceito"} “${name}” neste livro.`);
  return { kind: draft.kind, name, description: cleanDescription(draft.description) };
}

/** Ficha nova no fim da lista. O nome não se repete no mesmo livro e tipo; com o limite cheio, recusa em vez de apagar outra. */
export function withNewEntity(entities: BookEntity[] | undefined, book: EntityBook, draft: EntityDraft, id: string, now: number): BookEntity[] {
  const list = stored(entities);
  if (!book.id || !id) throw new Error("Ficha inválida.");
  const fields = checkedDraft(list, book.id, draft, null);
  if (list.some((item) => isBookEntity(item) && item.id === id)) throw new Error("Ficha repetida.");
  if (list.filter((item) => isBookEntity(item) && item.bookId === book.id).length >= ENTITY_LIMITS.perBook)
    throw new Error(`Cada livro guarda até ${ENTITY_LIMITS.perBook} fichas.`);
  if (list.length >= ENTITY_LIMITS.total) throw new Error(`O estudo guarda até ${ENTITY_LIMITS.total.toLocaleString("pt-BR")} fichas.`);
  return [...list, { id, bookId: book.id, bookTitle: oneLine(book.title), ...fields, passages: [], createdAt: now, updatedAt: now }];
}

/** Muda tipo, nome e descrição; os trechos e o flashcard criado continuam. */
export function withEditedEntity(entities: BookEntity[] | undefined, entityId: string, draft: EntityDraft, now: number): BookEntity[] {
  const list = stored(entities);
  const entity = found(list, entityId);
  const fields = checkedDraft(list, entity.bookId, draft, entity.id);
  return list.map((item) => (item === entity ? { ...entity, ...fields, updatedAt: now } : item));
}

export function withoutEntity(entities: BookEntity[] | undefined, entityId: string): BookEntity[] {
  const list = stored(entities);
  return list.filter((item) => !(isBookEntity(item) && item.id === entityId));
}

/** Liga o grifo à ficha. Ligar de novo o mesmo grifo não duplica. */
export function withEntityPassage(entities: BookEntity[] | undefined, entityId: string, input: EntityPassageInput, now: number): BookEntity[] {
  const list = stored(entities);
  const entity = found(list, entityId);
  const text = oneLine(input.text ?? "");
  if (!input.highlightId || !text) throw new Error("Trecho inválido.");
  if (entity.passages.some((passage) => passage.highlightId === input.highlightId)) return list;
  if (entity.passages.length >= ENTITY_LIMITS.passages) throw new Error(`Cada ficha guarda até ${ENTITY_LIMITS.passages} trechos.`);
  const passage: BookEntityPassage = {
    highlightId: input.highlightId,
    text: text.length > ENTITY_LIMITS.passageText ? `${text.slice(0, ENTITY_LIMITS.passageText - 1).trimEnd()}…` : text,
    chapterTitle: input.chapterTitle?.trim() || null,
    anchor: input.anchor?.kind === "epub-text" ? input.anchor : null,
    linkedAt: now,
  };
  return list.map((item) => (item === entity ? { ...entity, passages: [...entity.passages, passage], updatedAt: now } : item));
}

export function withoutEntityPassage(entities: BookEntity[] | undefined, entityId: string, highlightId: string, now: number): BookEntity[] {
  const list = stored(entities);
  const entity = found(list, entityId);
  if (!entity.passages.some((passage) => passage.highlightId === highlightId)) return list;
  return list.map((item) => (item === entity ? { ...entity, passages: entity.passages.filter((passage) => passage.highlightId !== highlightId), updatedAt: now } : item));
}

/** Fichas legíveis, de um livro ou de todos: personagens antes de conceitos, depois pelo nome. */
export function entityList(snapshot: Pick<FlashcardSnapshot, "entities"> | null, bookId?: string | null): BookEntity[] {
  const all = Array.isArray(snapshot?.entities) ? snapshot!.entities.filter(isBookEntity) : [];
  const order = (kind: BookEntityKind) => ENTITY_KINDS.findIndex((item) => item.kind === kind);
  return all
    .filter((item) => !bookId || item.bookId === bookId)
    .sort((a, b) => order(a.kind) - order(b.kind) || a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
}

/** Livros com fichas, com quantas de cada tipo, pelo título. */
export function entityBooks(snapshot: Pick<FlashcardSnapshot, "entities"> | null): { bookId: string; bookTitle: string; characters: number; concepts: number }[] {
  const books = new Map<string, { bookId: string; bookTitle: string; characters: number; concepts: number }>();
  for (const entity of entityList(snapshot)) {
    const book = books.get(entity.bookId) ?? { bookId: entity.bookId, bookTitle: entity.bookTitle, characters: 0, concepts: 0 };
    if (entity.kind === "character") book.characters++;
    else book.concepts++;
    books.set(entity.bookId, book);
  }
  return [...books.values()].sort((a, b) => a.bookTitle.localeCompare(b.bookTitle, "pt-BR", { sensitivity: "base" }));
}

/** O flashcard já criado da ficha, se ainda existe. Flashcard apagado libera criar de novo. */
export function entityCard(snapshot: Pick<FlashcardSnapshot, "cards">, entity: BookEntity): Flashcard | null {
  return entity.cardId ? snapshot.cards.find((card) => card.id === entity.cardId) ?? null : null;
}

export function entityQuestion(entity: Pick<BookEntity, "kind" | "name" | "bookTitle">): string {
  const book = entity.bookTitle.trim() ? ` em ${entity.bookTitle.trim()}` : "";
  return entity.kind === "character" ? `Quem é ${entity.name}${book}?` : `O que é “${entity.name}”${book}?`;
}

/**
 * Pergunta e resposta: "Quem é Capitu em Dom Casmurro?" e, no verso, a descrição escrita pela pessoa. Sem descrição não há resposta
 * para conferir, então não cria. O primeiro trecho ligado vira a origem, para "Ver no livro".
 */
export function entityFlashcard(entity: BookEntity, id: string, deckId: string, now: number): Flashcard {
  const answer = entity.description.trim();
  if (!answer) throw new Error("Escreva a descrição da ficha: ela é a resposta do flashcard.");
  const question = entityQuestion(entity);
  const first = entity.passages.find((passage) => passage.anchor) ?? entity.passages[0] ?? null;
  return {
    id,
    deckId,
    kind: "question",
    title: entity.name,
    statement: question,
    explanation: answer,
    front: question,
    back: answer,
    difficulty: "MEDIUM",
    tags: [entityKindMeta(entity.kind).tag],
    status: "approved",
    interval: 1,
    repetition: 0,
    easeFactor: 2.5,
    dueAt: now,
    source: newFlashcardSource(
      first
        ? {
            kind: "highlight",
            bookId: entity.bookId,
            chapterId: first.anchor?.chapterId ?? null,
            chapterTitle: first.chapterTitle,
            quote: first.text,
            ...(first.anchor ? { prefix: first.anchor.prefix, suffix: first.anchor.suffix, anchor: first.anchor } : null),
          }
        : { kind: "manual", bookId: entity.bookId },
    ),
    createdAt: now,
    updatedAt: now,
  };
}
