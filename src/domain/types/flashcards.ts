import type { ReadingAnchor, TextReadingAnchor } from "./readingAnchor";

export type FlashcardDifficulty = "EASY" | "MEDIUM" | "HARD";
export type FlashcardStatus = "draft" | "approved" | "archived";
export type FlashcardSourceKind =
  "manual" | "book-chapter" | "highlight" | "ai";

export interface FlashcardSource {
  kind: FlashcardSourceKind;
  bookId: string | null;
  chapterId: string | null;
  chapterTitle: string | null;
  quote: string | null;
  prefix: string | null;
  suffix: string | null;
  sourcePage: number | null;
  /** Âncora do trecho no leitor (Estudo 2.0, fase 2, 07/12/2026), para "Ver no livro". Ausente nos flashcards anteriores. */
  anchor?: ReadingAnchor | null;
}

export interface FlashcardDeck {
  id: string;
  title: string;
  description: string;
  category: string;
  bookIds: string[];
  isGenerated: boolean;
  createdAt: number;
  updatedAt: number;
}

export type FlashcardChoice = "XX" | "X" | "CHECK" | "DOUBLE_CHECK";
export type FlashcardScoringMode = "solo" | "battle";
export type FlashcardConfidence = "HIGH" | "LOW";

export interface FlashcardChoiceMeta {
  choice: FlashcardChoice;
  symbol: "XX" | "X" | "✓" | "✓✓";
  label: string;
  judgment: boolean;
  confidence: FlashcardConfidence;
}

export const FLASHCARD_CHOICES: FlashcardChoiceMeta[] = [
  {
    choice: "XX",
    symbol: "XX",
    label: "Certeza de que é falso",
    judgment: false,
    confidence: "HIGH",
  },
  {
    choice: "X",
    symbol: "X",
    label: "Talvez seja falso",
    judgment: false,
    confidence: "LOW",
  },
  {
    choice: "CHECK",
    symbol: "✓",
    label: "Talvez esteja correto",
    judgment: true,
    confidence: "LOW",
  },
  {
    choice: "DOUBLE_CHECK",
    symbol: "✓✓",
    label: "Certeza de que está correto",
    judgment: true,
    confidence: "HIGH",
  },
];

/**
 * Tipos de flashcard (Estudo 2.0, fase 1, 07/12/2026). Sem `kind` = "true-false": todo flashcard gravado antes desta data é
 * Verdadeiro/Falso e continua igual. Pergunta e lacuna são autoavaliadas (só a repetição espaçada); V/F e alternativas têm gabarito
 * e usam o placar versionado.
 */
/** "occlusion" (15/12/2026, Estudo 2.0 ideia L3): figura recortada do PDF Original com partes cobertas; só nasce no leitor. */
export type FlashcardKind = "question" | "cloze" | "true-false" | "multiple-choice" | "occlusion";
export const FLASHCARD_KINDS: { kind: FlashcardKind; label: string; short: string; badge: string }[] = [
  { kind: "question", label: "Pergunta e resposta", short: "Pergunta", badge: "PERGUNTA" },
  { kind: "cloze", label: "Lacuna", short: "Lacuna", badge: "LACUNA" },
  { kind: "true-false", label: "Verdadeiro ou falso", short: "V ou F", badge: "AFIRMAÇÃO" },
  { kind: "multiple-choice", label: "Alternativas", short: "Alternativas", badge: "ALTERNATIVAS" },
  { kind: "occlusion", label: "Figura com partes cobertas", short: "Figura", badge: "FIGURA" },
];
/** Tipos que o editor cria; a figura só nasce no PDF Original, pelo painel Marcações. */
export const EDITABLE_FLASHCARD_KINDS = FLASHCARD_KINDS.filter(item => item.kind !== "occlusion");

/** Trecho escondido de uma lacuna, em posições do texto (`start` inclusivo, `end` exclusivo). */
export interface FlashcardCloze {
  start: number;
  end: number;
}

/** Parte coberta de uma figura, em frações da imagem (0 a 1), com `y` contado do topo. */
export interface FlashcardOcclusion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Figura do PDF com partes cobertas (15/12/2026). A imagem (JPEG) fica em `imageUrl`, como as imagens anexadas. */
export interface FlashcardFigure {
  /** Tamanho da imagem em pixels, para desenhar as partes no lugar certo antes de a imagem carregar. */
  width: number;
  height: number;
  /** Página do PDF de onde veio; `null` se não se sabe. */
  page: number | null;
  areas: FlashcardOcclusion[];
}

/** Autoavaliação de pergunta e lacuna. Mesma escala das revisões: 3 e 4 contam como acerto (ver `reviewHistory`). */
export const FLASHCARD_SELF_GRADES: { rating: 1 | 2 | 3 | 4; label: string }[] = [
  { rating: 1, label: "Não lembrei" },
  { rating: 2, label: "Lembrei em parte" },
  { rating: 3, label: "Lembrei com esforço" },
  { rating: 4, label: "Lembrei fácil" },
];

export const FLASHCARD_LIMITS = Object.freeze({
  title: 240,
  statement: 20_000,
  explanation: 30_000,
  option: 1_000,
  minOptions: 2,
  maxOptions: 5,
  maxClozes: 20,
  clozeText: 2_000,
  maxAreas: 20,
  /** Imagem da figura em data URL: cerca de 900 mil caracteres (uns 650 KB de JPEG). */
  figureImage: 900_000,
});

export interface Flashcard {
  id: string;
  deckId: string;
  /** Ausente = "true-false" (gravado antes de 07/12/2026). */
  kind?: FlashcardKind;
  title?: string;
  /** Afirmação (V/F), pergunta (pergunta e alternativas) ou texto completo (lacuna). */
  statement?: string;
  isTrue?: boolean;
  /** Explicação (V/F e alternativas), resposta (pergunta) ou nota opcional (lacuna). */
  explanation?: string;
  clozes?: FlashcardCloze[];
  options?: string[];
  correctOption?: number;
  imageUrl?: string | null;
  drawing?: FlashcardDrawing | null;
  /** Só na figura com partes cobertas. */
  figure?: FlashcardFigure | null;
  front: string;
  back: string;
  difficulty: FlashcardDifficulty;
  tags: string[];
  status: FlashcardStatus;
  interval: number;
  repetition: number;
  easeFactor: number;
  dueAt: number;
  source: FlashcardSource;
  createdAt: number;
  updatedAt: number;
}

export interface FlashcardEvaluation {
  choice: FlashcardChoice;
  symbol: "XX" | "X" | "✓" | "✓✓";
  userJudgment: boolean;
  confidence: FlashcardConfidence;
  isCorrect: boolean;
  points: number;
  mode: FlashcardScoringMode;
}

/** Resposta dada numa sessão, conforme o tipo do flashcard. */
export type FlashcardResponse =
  | { kind: "true-false"; choice: FlashcardChoice }
  | { kind: "multiple-choice"; option: number; confidence: FlashcardConfidence }
  | { kind: "self"; rating: 1 | 2 | 3 | 4 };

/**
 * Resposta gravada na sessão. Sem `kind`: V/F (sessões anteriores a 07/12/2026), com `choice`, `symbol` e `userJudgment`.
 * Alternativas: `option` (na ordem mostrada) e `confidence`. Pergunta/lacuna: `rating` e `points` = 0.
 */
export interface FlashcardAnswerResult {
  cardId: string;
  answeredAt: number;
  durationMs?: number;
  kind?: FlashcardKind;
  isCorrect: boolean;
  points: number;
  mode: FlashcardScoringMode;
  choice?: FlashcardChoice;
  symbol?: "XX" | "X" | "✓" | "✓✓";
  userJudgment?: boolean;
  confidence?: FlashcardConfidence;
  option?: number;
  rating?: 1 | 2 | 3 | 4;
}

export interface FlashcardReviewEvent {
  id: string;
  cardId: string;
  rating: 1 | 2 | 3 | 4;
  reviewedAt: number;
  durationMs: number;
}

/** Como a próxima revisão é marcada: SM-2 (padrão) ou FSRS (Estudo 2.0, fase 7). */
export type FlashcardScheduler = "sm2" | "fsrs";

export interface FlashcardSnapshot {
  version: 1;
  decks: FlashcardDeck[];
  cards: Flashcard[];
  reviews: FlashcardReviewEvent[];
  sessions?: FlashcardStudySession[];
  /** Limite diário da fila "Hoje" (Estudo 2.0, fase 3); ausente = padrão. */
  dailyLimit?: number;
  /** "O capítulo em uma frase" do Caderno do livro (Estudo 2.0, fase 3), escrita pelo leitor. */
  chapterSentences?: ChapterSentence[];
  /** Vocabulário (Estudo 2.0, fase 5): palavras consultadas em "Definir", da mais recente para a mais antiga. */
  vocabulary?: VocabularyEntry[];
  /** A pessoa desligou o Vocabulário; ausente = ligado. */
  vocabularyPaused?: true;
  /** Ausente = SM-2. */
  scheduler?: "fsrs";
  /** O simulado em andamento ou o último feito; um por conta (Estudo 2.0, fase 9). */
  exam?: MockExam;
  /** Personagens e conceitos (Estudo 2.0, ideia L2): fichas do leitor sobre cada livro. */
  entities?: BookEntity[];
}

export interface MockExam {
  id: string;
  title: string;
  /** Cópias congeladas, com as alternativas já embaralhadas. */
  cards: Flashcard[];
  /** Alternativa escolhida por flashcard; ausente = em branco. No V/F, 0 = Verdadeiro e 1 = Falso. */
  answers: Record<string, number>;
  startedAt: number;
  deadline: number | null;
  finishedAt: number | null;
}

export interface VocabularyEntry {
  id: string;
  bookId: string;
  bookTitle: string;
  word: string;
  /** Frase do livro com a palavra e onde ela começa; `null` quando o leitor não conseguiu a frase. */
  sentence: string | null;
  wordStart: number | null;
  chapterTitle: string | null;
  anchor: TextReadingAnchor | null;
  lookups: number;
  lookedUpAt: number;
  /** Flashcard criado desta palavra. */
  cardId?: string;
}

/** Personagens e conceitos (Estudo 2.0, ideia L2, 15/12/2026). */
export type BookEntityKind = "character" | "concept";

/** Trecho ligado a uma ficha. Texto e âncora são cópias do grifo: ficam mesmo se o grifo for apagado. */
export interface BookEntityPassage {
  highlightId: string;
  text: string;
  chapterTitle: string | null;
  anchor: TextReadingAnchor | null;
  linkedAt: number;
}

/** Ficha de um personagem ou conceito de um livro, escrita pelo leitor. */
export interface BookEntity {
  id: string;
  bookId: string;
  bookTitle: string;
  kind: BookEntityKind;
  name: string;
  /** Nas palavras do leitor; pode ficar vazia. */
  description: string;
  passages: BookEntityPassage[];
  createdAt: number;
  updatedAt: number;
  /** Flashcard criado desta ficha. */
  cardId?: string;
}

export interface ChapterSentence {
  bookId: string;
  /** Id do capítulo guardado (o mesmo das âncoras do leitor). */
  chapterKey: string;
  text: string;
  updatedAt: number;
}

export interface FlashcardDrawing {
  width: number;
  height: number;
  strokes: { x: number; y: number }[][];
}

export interface FlashcardStudySession {
  id: string;
  deckId: string;
  cards: Flashcard[];
  index: number;
  answers: FlashcardAnswerResult[];
  score: number;
  completed: boolean;
  scoringVersion: number;
  createdAt: number;
  /** Sessões "Hoje" e de livro (07/12/2026): o dia local em que foram montadas; de outro dia, são refeitas. */
  dayKey?: string;
}

const KINDS = new Set<FlashcardKind>(FLASHCARD_KINDS.map(item => item.kind));

/** Tipo do flashcard; `null` para um tipo que esta versão não conhece (gravado por uma versão mais nova): fica fora do estudo. */
export function flashcardKind(card: Pick<Flashcard, "kind">): FlashcardKind | null {
  if (card.kind === undefined) return "true-false";
  return KINDS.has(card.kind) ? card.kind : null;
}

export const isSelfGradedKind = (kind: FlashcardKind | null) => kind === "question" || kind === "cloze" || kind === "occlusion";
export const flashcardKindMeta = (kind: FlashcardKind) => FLASHCARD_KINDS.find(item => item.kind === kind)!;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const fraction = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

/** Parte coberta válida: dentro da imagem e com tamanho. */
export function validFlashcardOcclusion(area: unknown): area is FlashcardOcclusion {
  if (!area || typeof area !== "object") return false;
  const { x, y, width, height } = area as Record<string, unknown>;
  return fraction(x) && fraction(y) && fraction(width) && fraction(height) && width > 0 && height > 0
    && x + width <= 1 + 1e-9 && y + height <= 1 + 1e-9;
}

/** Figura válida: tamanho em pixels, página, de 1 a 20 partes cobertas. */
export function validFlashcardFigure(figure: unknown): figure is FlashcardFigure {
  if (!figure || typeof figure !== "object") return false;
  const { width, height, page, areas } = figure as Record<string, unknown>;
  const size = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 8192;
  return size(width) && size(height) && (page === null || (Number.isInteger(page) && (page as number) >= 1))
    && Array.isArray(areas) && areas.length >= 1 && areas.length <= FLASHCARD_LIMITS.maxAreas && areas.every(validFlashcardOcclusion);
}

/** Imagem da figura: JPEG ou PNG embutido, dentro do limite. */
export const isFigureImage = (value: unknown): value is string =>
  typeof value === "string" && value.length <= FLASHCARD_LIMITS.figureImage && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value.slice(0, 64));

/** Lacunas válidas: dentro do texto, em ordem, sem sobreposição e sem esconder só espaços. */
export function validFlashcardClozes(statement: string, clozes: unknown): clozes is FlashcardCloze[] {
  if (!Array.isArray(clozes) || !clozes.length || clozes.length > FLASHCARD_LIMITS.maxClozes) return false;
  let previous = -1;
  for (const cloze of clozes as FlashcardCloze[]) {
    if (!cloze || !Number.isInteger(cloze.start) || !Number.isInteger(cloze.end)) return false;
    if (cloze.start < 0 || cloze.end > statement.length || cloze.start >= cloze.end || cloze.start < previous) return false;
    if (!statement.slice(cloze.start, cloze.end).trim()) return false;
    previous = cloze.end;
  }
  return true;
}

/**
 * Confere o conteúdo pelo tipo e devolve o motivo em português, ou `null` quando o flashcard está completo. Mesma regra no editor
 * e no estudo: V/F exige título, afirmação, gabarito escolhido e explicação (como antes); pergunta exige pergunta e resposta; lacuna,
 * texto e ao menos um trecho escondido; alternativas, pergunta, 2 a 5 alternativas diferentes e a correta marcada.
 */
export function validateFlashcardContent(card: Partial<Flashcard>): string | null {
  const kind = flashcardKind(card);
  if (!kind) return "Este tipo de flashcard não é aceito nesta versão do Aldus.";
  const title = text(card.title), statement = text(card.statement), explanation = text(card.explanation);
  if (title.length > FLASHCARD_LIMITS.title) return "Use até 240 caracteres no título.";
  if (statement.length > FLASHCARD_LIMITS.statement) return "Use até 20.000 caracteres no texto do flashcard.";
  if (explanation.length > FLASHCARD_LIMITS.explanation) return "Use até 30.000 caracteres na resposta ou explicação.";
  if (kind === "true-false") {
    if (!title) return "O título é obrigatório.";
    if (!statement) return "A afirmação é obrigatória.";
    if (typeof card.isTrue !== "boolean") return "Selecione conscientemente o gabarito (Verdadeiro ou Falso).";
    if (!explanation) return "A explicação no verso é obrigatória.";
    return null;
  }
  if (kind === "question") {
    if (!statement) return "Escreva a pergunta.";
    if (!explanation) return "Escreva a resposta.";
    return null;
  }
  if (kind === "occlusion") {
    if (!isFigureImage(card.imageUrl)) return "A imagem desta figura não pôde ser lida.";
    if (!validFlashcardFigure(card.figure)) return "Cubra pelo menos uma parte da figura.";
    return null;
  }
  if (kind === "cloze") {
    if (!statement) return "Escreva o texto da lacuna.";
    if (statement.length > FLASHCARD_LIMITS.clozeText) return "Use até 2.000 caracteres numa lacuna.";
    if (!validFlashcardClozes(card.statement ?? "", card.clozes)) return "Toque em pelo menos uma palavra para escondê-la.";
    return null;
  }
  if (!statement) return "Escreva a pergunta.";
  const options = Array.isArray(card.options) ? card.options.map(text) : [];
  if (options.length < FLASHCARD_LIMITS.minOptions || options.length > FLASHCARD_LIMITS.maxOptions) return "Use de 2 a 5 alternativas.";
  if (options.some(option => !option)) return "Preencha todas as alternativas ou remova as vazias.";
  if (options.some(option => option.length > FLASHCARD_LIMITS.option)) return "Use até 1.000 caracteres em cada alternativa.";
  if (new Set(options.map(option => option.toLocaleLowerCase("pt-BR"))).size !== options.length) return "As alternativas precisam ser diferentes.";
  if (!Number.isInteger(card.correctOption) || card.correctOption! < 0 || card.correctOption! >= options.length) return "Marque a alternativa correta.";
  return null;
}

export function isPlayableFlashcard(card: Flashcard): boolean {
  return card.status === "approved" && validateFlashcardContent(card) === null;
}

/** A Batalha só conhece Verdadeiro/Falso (o servidor guarda o gabarito `isTrue`): os outros tipos nunca são enviados a ela. */
export function isBattleReadyFlashcard(card: Flashcard): boolean {
  return flashcardKind(card) === "true-false" && isPlayableFlashcard(card);
}

export interface FlashcardGenerationOptions {
  bookId: string;
  chapterIds?: string[];
  maxCards: number;
  language?: string;
}

export interface FlashcardGenerationCandidate {
  front: string;
  back: string;
  difficulty: FlashcardDifficulty;
  source: FlashcardSource;
}

export interface FlashcardReviewResult {
  card: Flashcard;
  event: FlashcardReviewEvent;
}

export function newFlashcardSource(
  overrides: Partial<FlashcardSource> = {},
): FlashcardSource {
  return {
    kind: "manual",
    bookId: null,
    chapterId: null,
    chapterTitle: null,
    quote: null,
    prefix: null,
    suffix: null,
    sourcePage: null,
    ...overrides,
  };
}

export function flashcardTitle(card: Flashcard): string {
  if (card.title && card.title.trim()) return card.title.trim();
  if (card.source.chapterTitle) return card.source.chapterTitle;
  return "Flashcard";
}

export function flashcardStatement(card: Flashcard): string {
  if (card.statement && card.statement.trim()) return card.statement.trim();
  return card.front.trim();
}

export function flashcardExplanation(card: Flashcard): string {
  if (card.explanation && card.explanation.trim())
    return card.explanation.trim();
  return card.back.trim();
}

export function flashcardIsTrue(card: Flashcard): boolean {
  if (typeof card.isTrue === "boolean") return card.isTrue;
  throw new Error(
    "Edite este flashcard e selecione o gabarito antes de estudar.",
  );
}
