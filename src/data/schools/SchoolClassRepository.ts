import type { SupabaseClient } from "@supabase/supabase-js";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/src/data/remote/supabase";
import { AgeGroup, ChampionshipState, ClassDetail, ClassSummary, DeckCard, FileReportReason, parseChampionshipState, parseClassDetail, parseClassReport, parseClassSummaries, StudentReport } from "@/src/domain/schools/classes";

/** Mensagens das recusas do servidor das turmas, em português; o resto vira a genérica. */
const FAILURES: Array<[RegExp, string]> = [
  [/teacher approval required/, "Só professor aprovado cria turmas."],
  [/invite not found/, "Nenhuma turma com esse código."],
  [/teacher cannot join/, "Você é o professor desta turma."],
  [/consent required/, "Confirme a idade e o que o professor vai ver."],
  [/class full/, "A turma está cheia (80 alunos)."],
  [/class limit/, "Você chegou ao limite de 30 turmas."],
  [/book limit/, "A turma chegou ao limite de 20 livros."],
  [/deck limit/, "A turma chegou ao limite de 50 decks."],
  [/report limit/, "Você já enviou 20 denúncias hoje. Tente de novo amanhã."],
  [/rights declaration required/, "Para enviar um arquivo, confirme que pode distribuí-lo à turma."],
  [/invalid cards/, "Confira as afirmações do deck."],
  [/invalid championship/, "Escolha um prazo entre agora e 60 dias."],
  [/already answered/, "Você já respondeu esta pergunta."],
  [/not this question/, "Esta pergunta não está aberta agora."],
  [/championship closed/, "O campeonato já terminou."],
  [/not allowed/, "Você não tem acesso a esta turma."],
  [/active account/, "Sua conta precisa estar ativa."],
  [/school: not found/, "Esta turma ou este item não existe mais. Atualize a tela."],
  [/invalid answer/, "Resposta inválida. Escolha uma das opções."],
  [/invalid (source|result|action|report)/, "O servidor recusou este pedido. Atualize a tela e tente de novo."],
];
/**
 * Recusa do servidor não é falta de conexão (auditoria 08/12/2026, B43): uma recusa que a lista não conhece (vem com código do
 * banco ou com o prefixo "school:") diz que o servidor recusou; só falha sem código, de rede, diz que não deu para falar com ele.
 */
export function schoolFailure(message: string, code?: string | null): string {
  const known = FAILURES.find(([pattern]) => pattern.test(message))?.[1];
  if (known) return known;
  if (code || /^school:/.test(message)) return "O servidor recusou este pedido. Atualize a tela e tente de novo.";
  return "Não foi possível falar com o servidor. Tente de novo.";
}

/** Arquivo que o professor escolheu: no Android, o endereço dele no aparelho (`uri`); no site, o próprio arquivo (`body`). */
export interface ClassBookFile { uri?: string | null; body?: Blob | ArrayBuffer | null; extension: "epub" | "pdf" }

/** Turmas (03/12/2026): só as funções do servidor; as tabelas são fechadas. Arquivos da turma no bucket privado `aldus-school-files`. */
export class SchoolClassRepository {
  constructor(private readonly client: SupabaseClient | null = supabase) {}

  private async call(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (!this.client) throw new Error("Sem conexão com o servidor do Aldus.");
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw new Error(schoolFailure(error.message, error.code));
    return data;
  }
  private parsed<T>(value: T | null): T { if (value === null) throw new Error("Resposta inválida do servidor."); return value; }

  async mine(): Promise<ClassSummary[]> { return this.parsed(parseClassSummaries(await this.call("school_my_classes"))); }
  async create(name: string): Promise<{ id: string; inviteCode: string }> {
    const data = await this.call("school_create_class", { p_name: name }) as { id?: unknown; inviteCode?: unknown } | null;
    if (typeof data?.id !== "string" || typeof data.inviteCode !== "string") throw new Error("Resposta inválida do servidor.");
    return { id: data.id, inviteCode: data.inviteCode };
  }
  async join(code: string, ageGroup: AgeGroup, guardianAware: boolean): Promise<string> {
    const id = await this.call("school_join_class", { p_code: code.trim().toUpperCase(), p_age_group: ageGroup, p_guardian_aware: guardianAware, p_consent: true });
    if (typeof id !== "string") throw new Error("Resposta inválida do servidor.");
    return id;
  }
  async leave(classId: string) { await this.call("school_leave_class", { p_class: classId }); }
  /** Exclui a turma: os arquivos saem antes pela API do Storage (o Supabase não deixa o banco apagá-los), depois os registros. */
  async remove(classId: string) {
    const paths = (await this.detail(classId)).books.map(book => book.filePath).filter((path): path is string => !!path);
    await this.removeFiles(paths);
    await this.call("school_delete_class", { p_class: classId });
  }
  private async removeFiles(paths: string[]) {
    if (!paths.length || !this.client) return;
    const { error } = await this.client.storage.from("aldus-school-files").remove(paths);
    if (error) throw new Error("Não foi possível apagar os arquivos da turma. Tente de novo.");
  }
  async removeMember(classId: string, userId: string) { await this.call("school_remove_member", { p_class: classId, p_user: userId }); }
  async detail(classId: string): Promise<ClassDetail> { return this.parsed(parseClassDetail(await this.call("school_class_detail", { p_class: classId }))); }
  async report(classId: string): Promise<StudentReport[]> { return this.parsed(parseClassReport(await this.call("school_class_report", { p_class: classId }))); }

  /** Livro do acervo (só título e autor) ou arquivo enviado com a declaração de direito; o arquivo vai direto para o Storage da turma. */
  async addBook(classId: string, input: { title: string; author: string; file?: ClassBookFile | null; declaredRights: boolean }) {
    const data = await this.call("school_add_book", { p_class: classId, p_title: input.title, p_author: input.author, p_source: input.file ? "upload" : "acervo",
      p_extension: input.file?.extension ?? null, p_declared_rights: input.declaredRights }) as { id?: unknown; uploadPath?: unknown } | null;
    if (typeof data?.id !== "string") throw new Error("Resposta inválida do servidor.");
    if (input.file && typeof data.uploadPath === "string" && this.client) {
      const sent = await this.sendFile(this.client, data.uploadPath, input.file).then(() => true, () => false);
      if (!sent) { await this.call("school_remove_book", { p_book: data.id }).catch(() => undefined); throw new Error("Não foi possível enviar o arquivo. Confira a conexão e o tamanho (até 100 MB)."); }
    }
    return data.id;
  }
  /**
   * No Android, o arquivo sai do próprio aparelho, em envio binário, como os livros da biblioteca: o React Native não envia o Blob de um
   * `fetch(file://)`, e o envio do professor falhava sempre (auditoria 08/12, G4). No site, o arquivo escolhido vai pelo Storage.
   */
  private async sendFile(client: SupabaseClient, path: string, file: ClassBookFile) {
    const contentType = file.extension === "pdf" ? "application/pdf" : "application/epub+zip";
    if (Platform.OS !== "web" && file.uri) {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session) throw new Error("Entre novamente para enviar o arquivo.");
      const url = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/aldus-school-files/${path.split("/").map(encodeURIComponent).join("/")}`;
      const result = await FileSystem.uploadAsync(url, file.uri, { httpMethod: "POST", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_KEY!, Authorization: `Bearer ${data.session.access_token}`, "Content-Type": contentType, "x-upsert": "false" } });
      if (result.status < 200 || result.status >= 300) throw new Error("O servidor recusou o arquivo.");
      return;
    }
    if (!file.body) throw new Error("Arquivo indisponível.");
    const { error } = await client.storage.from("aldus-school-files").upload(path, file.body, { contentType, upsert: false });
    if (error) throw error;
  }
  async removeBook(bookId: string, filePath: string | null = null) { if (filePath) await this.removeFiles([filePath]); await this.call("school_remove_book", { p_book: bookId }); }
  /** Só com a migração de 14/12 aplicada (`SCHOOL_FILE_REPORTS_ENABLED`). O professor não fica sabendo quem denunciou. */
  async reportBook(bookId: string, reason: FileReportReason, details: string) { await this.call("school_report_book", { p_book: bookId, p_reason: reason, p_details: details.trim() }); }
  async linkBook(bookId: string, libraryBookId: string | null) { await this.call("school_link_book", { p_book: bookId, p_library_book: libraryBookId }); }
  /** Endereço temporário (10 min) para baixar o arquivo da turma; só para quem é da turma (regra do Storage). */
  async fileUrl(path: string): Promise<string> {
    if (!this.client) throw new Error("Sem conexão com o servidor do Aldus.");
    const { data, error } = await this.client.storage.from("aldus-school-files").createSignedUrl(path, 600);
    if (error || !data?.signedUrl) throw new Error("Não foi possível baixar o arquivo da turma.");
    return data.signedUrl;
  }

  async addDeck(classId: string, title: string, cards: DeckCard[]): Promise<string> {
    const id = await this.call("school_add_deck", { p_class: classId, p_title: title, p_cards: cards });
    if (typeof id !== "string") throw new Error("Resposta inválida do servidor.");
    return id;
  }
  async removeDeck(deckId: string) { await this.call("school_remove_deck", { p_deck: deckId }); }
  async submitResult(deckId: string, correct: number, total: number) { await this.call("school_submit_deck_result", { p_deck: deckId, p_correct: correct, p_total: total }); }
  async createChampionship(deckId: string, mode: "period" | "live", endsAt: string | null): Promise<string> {
    const id = await this.call("school_create_championship", { p_deck: deckId, p_mode: mode, p_ends_at: endsAt });
    if (typeof id !== "string") throw new Error("Resposta inválida do servidor.");
    return id;
  }
  async championship(id: string): Promise<ChampionshipState> { return this.parsed(parseChampionshipState(await this.call("school_championship_state", { p_championship: id }))); }
  async answer(id: string, index: number, answer: boolean): Promise<{ correct: boolean; explanation: string }> {
    const data = await this.call("school_answer", { p_championship: id, p_card_index: index, p_answer: answer }) as { correct?: unknown; explanation?: unknown } | null;
    return { correct: data?.correct === true, explanation: typeof data?.explanation === "string" ? data.explanation : "" };
  }
  async liveControl(id: string, action: "start" | "next" | "finish") { await this.call("school_live_control", { p_championship: id, p_action: action }); }
}

export const schoolClasses = new SchoolClassRepository();
