import { ReadingProgressRepository } from "@/src/domain/repositories/ReadingProgressRepository";
import { finishedBookRecord, LibraryOrganizationRepository } from "@/src/domain/types/libraryOrganization";
export class UpdateReadingProgressUseCase {
  constructor(private readonly progress: ReadingProgressRepository,
    /** Com a organização, chegar ao fim do livro marca "Concluído" com a data do dia, uma vez só (auditoria 08/12/2026, M18). */
    private readonly organization?: LibraryOrganizationRepository) {}
  async execute(input: { bookId: string; currentChapterId: string | null; percentage: number; pageNumber: number; cfiPosition?: string | null }): Promise<void> {
    // Chegou ao fim agora: o progresso de antes era menor que 100% (ou não havia). Reabrir o livro já no fim não conta, e sem conseguir
    // ler o progresso de antes nada é marcado.
    const finishing = this.organization !== undefined && input.percentage >= 1;
    const before = finishing ? await this.progress.findByBookId(input.bookId).catch(() => undefined) : undefined;
    await this.progress.save({ id: `progress-${input.bookId}`, bookId: input.bookId, currentChapterId: input.currentChapterId, cfiPosition: input.cfiPosition ?? null, percentage: input.percentage, pageNumber: input.pageNumber, updatedAt: Date.now() });
    if (finishing && before !== undefined && (before === null || before.percentage < 1)) await this.finish(input.bookId);
  }

  /** O progresso já está gravado: não marcar "Concluído" não desfaz a leitura. */
  private async finish(bookId: string): Promise<void> {
    try {
      const next = finishedBookRecord(bookId, (await this.organization!.list())[bookId], undefined, Date.now());
      if (next) await this.organization!.save(next);
    } catch {
      // Sem a marca, o livro segue concluído pelo progresso, como antes.
    }
  }
}
