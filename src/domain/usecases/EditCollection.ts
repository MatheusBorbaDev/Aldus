import { allCollections, cleanCollectionName, sameCollectionName } from "@/src/domain/library/collections";
import { BookOrganization, LibraryOrganizationRepository, OrganizationRecords, parseOrganizationRecord } from "@/src/domain/types/libraryOrganization";
import { organizeLibrarySelection } from "./OrganizeLibrarySelection";

export interface EmptyCollections {
  list(): Promise<string[]>;
  change(change: { add?: string; remove?: string[] }): Promise<void>;
}

export interface CollectionEdit {
  name: string;
  create: boolean;
  /** Só o que a pessoa marcou e desmarcou: os outros livros da coleção não são tocados. */
  add: string[];
  remove: string[];
}

const emptyRecord = (bookId: string): BookOrganization => ({ bookId, favorite: false, collections: [], tags: [], series: "", volume: null, readingStatus: null, revision: 0, updatedAt: 0 });

/**
 * Cria uma coleção ou escolhe os livros dela, numa única gravação (30/11/2026). Usa a organização por livro, com a mesma conferência de
 * versão e a mesma fila de sincronização. Devolve o nome gravado.
 */
export async function editCollection(repository: LibraryOrganizationRepository, empty: EmptyCollections, edit: CollectionEdit, check: () => void): Promise<string> {
  const name = edit.create ? cleanCollectionName(edit.name) : edit.name;
  const current = await repository.list(), vacant = await empty.list(); check();
  if (edit.create && allCollections(Object.values(current).flatMap(record => record.collections), vacant).some(other => sameCollectionName(other, name))) {
    throw new Error("Já existe uma coleção com esse nome.");
  }
  const changes: BookOrganization[] = [];
  for (const bookId of new Set(edit.add)) {
    const record = current[bookId] ?? emptyRecord(bookId);
    if (!record.collections.includes(name)) changes.push(withCollections(record, [...record.collections, name]));
  }
  for (const bookId of new Set(edit.remove)) {
    const record = current[bookId];
    if (record?.collections.includes(name)) changes.push(withCollections(record, record.collections.filter(item => item !== name)));
  }
  if (changes.length) await repository.saveMany(changes, () => check());
  // Os livros são gravados antes: se a próxima linha falhar, perde-se no máximo o nome de uma coleção vazia, nunca um livro dela.
  const left = membersOf(await repository.list(), name); check();
  await empty.change(left.length ? { remove: [name] } : { add: name });
  return name;
}

/**
 * Com livros, usa a mudança de nome de sempre (um nome que já existe reúne as duas); vazia, muda só o nome guardado neste aparelho.
 * "Já existe" ignora maiúsculas e acentos, como ao criar (auditoria 08/12/2026, B24): "poesia" vira a coleção "Poesia" que já
 * existe, em vez de uma segunda. Mudar só a caixa ou o acento da própria coleção continua valendo.
 */
export async function renameCollection(repository: LibraryOrganizationRepository, empty: EmptyCollections, from: string, to: string, check: () => void): Promise<number> {
  const typed = cleanCollectionName(to);
  const current = await repository.list(), vacant = await empty.list(); check();
  const existing = allCollections(Object.values(current).flatMap(record => record.collections), vacant).find(other => other !== from && sameCollectionName(other, typed));
  const name = existing ?? typed;
  const members = membersOf(current, from);
  const changed = members.length ? await organizeLibrarySelection(repository, members, { kind: "rename-collection", name: from, replacement: name }, check) : 0;
  const target = membersOf(await repository.list(), name); check();
  await empty.change(target.length ? { remove: [from, name] } : { add: name, remove: [from] });
  return changed;
}

/** Exclui só a coleção: os livros continuam na Biblioteca, com o resto da organização. Devolve quantos estavam nela. */
export async function deleteCollection(repository: LibraryOrganizationRepository, empty: EmptyCollections, name: string, check: () => void): Promise<number> {
  const current = await repository.list(); check();
  const members = membersOf(current, name);
  if (members.length) {
    await repository.saveMany(members.map(id => withCollections(current[id], current[id].collections.filter(item => item !== name))), latest => {
      check();
      if (JSON.stringify(membersOf(latest, name)) !== JSON.stringify(members)) {
        throw Object.assign(new Error("A coleção mudou enquanto era excluída. Tente de novo."), { code: "LOCAL_REVISION_CONFLICT" });
      }
    });
  }
  await empty.change({ remove: [name] });
  return members.length;
}

function membersOf(records: OrganizationRecords, name: string): string[] {
  return Object.values(records).filter(record => record.collections.includes(name)).map(record => record.bookId).sort();
}

function withCollections(record: BookOrganization, collections: string[]): BookOrganization {
  if (collections.length > 100) throw new Error("Um livro pode estar em até 100 coleções.");
  return parseOrganizationRecord({ ...record, collections, updatedAt: Date.now(), revision: record.revision + 1 });
}
