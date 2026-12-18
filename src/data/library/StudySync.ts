import AsyncStorage from "@react-native-async-storage/async-storage";
import { flashcardsForUser, LocalFlashcardRepository } from "@/src/data/local/FlashcardRepository";
import {
  StudyKind, StudyRow, StudyShadows, STUDY_KINDS, mergeStudyReviews, mergeStudyRows, pendingStudyItems, studyKey, validStudyReview, validStudyRow,
} from "@/src/domain/study/studySync";
import { FlashcardReviewEvent } from "@/src/domain/types/flashcards";
import { LibraryAccountScope, libraryAccountScope } from "./LibraryAccountScope";

/**
 * Estudo entre aparelhos (Estudo 2.0, fase 6, 18/12/2026), com a Política 0.24 e a migração `20261218120000_study_sync.sql`
 * aprovadas pelo dono. Desligado (false), nada é enviado e o Estudo fica só neste aparelho.
 */
export const STUDY_SYNC_ENABLED = true;

export interface StudySyncRequest {
  items: { kind: StudyKind; id: string; base: number; deleted: boolean; payload: unknown }[];
  reviews: FlashcardReviewEvent[];
  after: number;
  afterReviews: number;
}
export interface StudySyncRemote { studySync(owner: string, request: StudySyncRequest, signal: AbortSignal): Promise<unknown> }
interface KeyValueStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }
/**
 * O que este aparelho sabe da conta: a revisão confirmada de cada item e as revisões de flashcard já trocadas. Perder este
 * registro só faz mandar e receber de novo: o servidor recusa a versão velha e devolve a atual, que é igual à daqui.
 */
interface SyncMark { cursor: number; reviewCursor: number; shadows: StudyShadows; sentReviews: Record<string, 1>; refused: Record<string, string>; refusedAt: number }
interface StudyAnswer {
  accepted: { kind: StudyKind; id: string; revision: number }[];
  rejected: (StudyRow | { kind: StudyKind; id: string; missing: true })[];
  refused: { kind: StudyKind; id: string }[];
  items: StudyRow[]; cursor: number; more: boolean;
  reviews: FlashcardReviewEvent[]; reviewCursor: number; moreReviews: boolean;
}

const markKey = (userId: string) => `@aldus/study-sync.v1:${encodeURIComponent(userId)}`;
const MAX_ROUNDS = 300, ITEM_BATCH = 100, BYTES_BATCH = 1_000_000, REVIEW_BATCH = 500, RETRY_REFUSED = 86_400_000;
export const STUDY_FULL_MESSAGE = "O Estudo desta conta chegou ao limite de espaço para sincronizar (30 MB). O que não coube continua neste aparelho.";
const invalid = () => new Error("Resposta de sincronização do Estudo inválida.");

export class StudySync {
  constructor(private readonly remote: StudySyncRemote, private readonly storage: KeyValueStorage = AsyncStorage,
    private readonly scope: LibraryAccountScope = libraryAccountScope,
    private readonly repositoryFor: (userId: string) => LocalFlashcardRepository = flashcardsForUser,
    private readonly now: () => number = Date.now) {}

  async sync(signal: AbortSignal = new AbortController().signal): Promise<void> {
    const run = this.scope.capture(), owner = run.userId;
    if (!owner) return;
    const repository = this.repositoryFor(owner);
    const mark = parseMark(await this.storage.getItem(markKey(owner))); run.check();
    if (this.now() - mark.refusedAt > RETRY_REFUSED) mark.refused = {};
    let more = true, full = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const snapshot = await repository.load(); run.check();
      const pending = pendingStudyItems(snapshot, mark.shadows, this.now()).filter((item) => mark.refused[studyKey(item.kind, item.id)] !== String(item.hash));
      const batch: typeof pending = [];
      let bytes = 0;
      for (const item of pending) {
        if (batch.length >= ITEM_BATCH || (batch.length && bytes + item.size > BYTES_BATCH)) break;
        batch.push(item); bytes += item.size;
      }
      const reviews = snapshot.reviews.filter((review) => !mark.sentReviews[review.id]).slice(0, REVIEW_BATCH);
      if (!more && !batch.length && !reviews.length) {
        if (full || Object.keys(mark.refused).length) throw new Error(STUDY_FULL_MESSAGE);
        return;
      }
      const answer = parseAnswer(await this.remote.studySync(owner, {
        items: batch.map(({ kind, id, base, deleted, payload }) => ({ kind, id, base, deleted, payload })),
        reviews: reviews.map(({ id, cardId, rating, reviewedAt, durationMs }) => ({ id, cardId, rating, reviewedAt, durationMs })),
        after: mark.cursor, afterReviews: mark.reviewCursor,
      }, signal), mark);
      run.check();
      const sent = new Map(batch.map((item) => [studyKey(item.kind, item.id), item]));
      const shadows: StudyShadows = { ...mark.shadows }, refused = { ...mark.refused };
      for (const accepted of answer.accepted) {
        const key = studyKey(accepted.kind, accepted.id), item = sent.get(key);
        if (!item) throw invalid();
        shadows[key] = { r: accepted.revision, h: item.hash }; delete refused[key];
      }
      for (const value of answer.refused) {
        const key = studyKey(value.kind, value.id), item = sent.get(key);
        if (!item) throw invalid();
        refused[key] = String(item.hash); full = true;
      }
      const rows: StudyRow[] = [];
      for (const value of answer.rejected) {
        if ("missing" in value) delete shadows[studyKey(value.kind, value.id)];
        else rows.push(value);
      }
      rows.push(...answer.items);
      // O Estudo é gravado antes do registro: o cursor só avança depois que o que chegou está no aparelho.
      if (rows.length || answer.reviews.length) {
        await repository.applySync((study) => {
          const merged = mergeStudyRows(study, rows, shadows);
          const reviewed = mergeStudyReviews(study, answer.reviews);
          return { ...merged, changed: merged.changed || reviewed > 0 };
        });
        run.check();
      }
      for (const review of [...reviews, ...answer.reviews]) mark.sentReviews[review.id] = 1;
      mark.shadows = shadows; mark.refused = refused; if (full) mark.refusedAt = this.now();
      mark.cursor = answer.cursor; mark.reviewCursor = answer.reviewCursor;
      await this.storage.setItem(markKey(owner), JSON.stringify(mark)); run.check();
      more = answer.more || answer.moreReviews;
    }
    throw new Error("O Estudo tem mudanças demais para esta sincronização. Tente de novo.");
  }
}

const isKind = (value: unknown): value is StudyKind => STUDY_KINDS.includes(value as StudyKind);
const isRef = (value: unknown) => !!value && typeof value === "object" && isKind((value as any).kind) && typeof (value as any).id === "string";
function parseAnswer(value: unknown, mark: SyncMark): StudyAnswer {
  const answer = value as StudyAnswer;
  if (!answer || typeof answer !== "object") throw invalid();
  const { accepted, rejected, refused, items, reviews, cursor, reviewCursor, more, moreReviews } = answer;
  if (!Array.isArray(accepted) || !accepted.every((item) => isRef(item) && Number.isSafeInteger(item.revision) && item.revision > 0)) throw invalid();
  if (!Array.isArray(rejected) || !rejected.every((item) => ("missing" in (item ?? {}) ? isRef(item) && (item as any).missing === true : validStudyRow(item)))) throw invalid();
  if (!Array.isArray(refused) || !refused.every(isRef)) throw invalid();
  if (!Array.isArray(items) || !items.every(validStudyRow) || !Array.isArray(reviews) || !reviews.every(validStudyReview)) throw invalid();
  if (!Number.isSafeInteger(cursor) || cursor < mark.cursor || !Number.isSafeInteger(reviewCursor) || reviewCursor < mark.reviewCursor) throw invalid();
  if (typeof more !== "boolean" || typeof moreReviews !== "boolean") throw invalid();
  return answer;
}

function parseMark(raw: string | null): SyncMark {
  try {
    const value = JSON.parse(raw ?? "") as SyncMark;
    const record = (item: unknown) => !!item && typeof item === "object" && !Array.isArray(item);
    if (Number.isSafeInteger(value.cursor) && value.cursor >= 0 && Number.isSafeInteger(value.reviewCursor) && value.reviewCursor >= 0
      && record(value.shadows) && record(value.sentReviews) && record(value.refused) && Number.isFinite(value.refusedAt)) {
      return { cursor: value.cursor, reviewCursor: value.reviewCursor, shadows: { ...value.shadows }, sentReviews: { ...value.sentReviews }, refused: { ...value.refused }, refusedAt: value.refusedAt };
    }
  } catch { /* Sem registro legível: recomeça do zero, sem perda nem duplicação. */ }
  return { cursor: 0, reviewCursor: 0, shadows: {}, sentReviews: {}, refused: {}, refusedAt: 0 };
}
