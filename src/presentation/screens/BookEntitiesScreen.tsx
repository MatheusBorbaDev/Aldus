import { ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { ActionMenu, AppText, Button, EmptyState, IconButton, ListGroup, ListRow, Screen, ScreenHeader, SearchField, radius, space } from "@/src/ui";
import { createFlashcardDeckId, createFlashcardId, flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import { failureMessage } from "@/src/domain/errors/failure";
import { ENTITY_KINDS, ENTITY_LIMITS, EntityDraft, entityBooks, entityCard, entityFlashcard, entityList } from "@/src/domain/study/bookEntities";
import type { NotebookHighlight } from "@/src/domain/study/bookNotebook";
import { notebookHighlights } from "@/src/domain/study/notebookHighlights";
import { bookDeckFor, newBookDeck } from "@/src/domain/study/passageFlashcard";
import { BookEntity, BookEntityPassage, FlashcardSnapshot } from "@/src/domain/types/flashcards";
import type { OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { useSingleFlight } from "@/src/presentation/hooks/useSingleFlight";
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { organizedBookTitle } from "@/src/presentation/services/bookDisplay";
import { appDependencies, libraryOrganization } from "@/src/presentation/services/dependencies";
import { requestReaderJump } from "@/src/presentation/services/readerJump";

/** Busca sem diferenciar acento nem maiúscula. */
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
/** O seletor mostra até tantos grifos; a busca alcança os outros. */
const PICKER_LIMIT = 100;

interface EntitiesData {
  snapshot: FlashcardSnapshot;
  /** O livro do `?bookId=`, se ainda está na biblioteca. */
  book: { id: string; title: string } | null;
  /** `null` quando os grifos do livro não puderam ser lidos. */
  highlights: NotebookHighlight[] | null;
}
interface EditorState {
  entityId: string | null;
  draft: EntityDraft;
  error: string | null;
}

function Panel({ children, footer, busy, onClose }: { children: ReactNode; footer: ReactNode; busy: boolean; onClose(): void }) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={[styles.backdrop, { backgroundColor: palette.overlay, paddingTop: Math.max(space.lg, insets.top), paddingBottom: Math.max(space.lg, insets.bottom) }]}>
        <View style={[styles.panel, { backgroundColor: palette.panel }]} accessibilityViewIsModal>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          <View style={[styles.foot, { borderTopColor: palette.separator }]}>{footer}</View>
        </View>
      </View>
    </Modal>
  );
}

/** Nova ficha ou edição: tipo, nome e descrição. Se a gravação falhar, o que foi escrito continua no campo. */
function EntityEditor({ state, saving, onChange, onSave, onClose }: { state: EditorState; saving: boolean; onChange(draft: EntityDraft): void; onSave(): void; onClose(): void }) {
  const { palette } = useAppTheme();
  const { draft } = state;
  const character = draft.kind === "character";
  const field = [styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.background }];
  return (
    <Panel busy={saving} onClose={onClose} footer={<>
      <Button label={saving ? "Salvando…" : "Salvar"} variant="primary" disabled={saving || !draft.name.trim()} onPress={onSave} />
      <Button label="Cancelar" variant="ghost" disabled={saving} onPress={onClose} />
    </>}>
      <AppText variant="heading" accessibilityRole="header">{state.entityId ? "Editar ficha" : "Nova ficha"}</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Tipo da ficha" style={styles.kinds}>
        {ENTITY_KINDS.map((item) => {
          const checked = draft.kind === item.kind;
          return (
            <Pressable key={item.kind} accessibilityRole="radio" aria-checked={checked} accessibilityState={{ checked, disabled: saving }} accessibilityLabel={item.label} disabled={saving}
              onPress={() => onChange({ ...draft, kind: item.kind })} style={[styles.kind, { borderColor: checked ? palette.accent : palette.border, backgroundColor: checked ? palette.accentSoft : undefined }]}>
              <Ionicons name={checked ? "radio-button-on" : "radio-button-off"} size={22} color={checked ? palette.accent : palette.secondaryText} />
              <AppText variant="label">{item.label}</AppText>
            </Pressable>
          );
        })}
      </View>
      <AppText variant="label">Nome</AppText>
      <TextInput accessibilityLabel="Nome" value={draft.name} onChangeText={(name) => onChange({ ...draft, name })} maxLength={ENTITY_LIMITS.name} editable={!saving}
        placeholder={character ? "Ex.: Capitu" : "Ex.: Humanitismo"} placeholderTextColor={palette.secondaryText} style={field} />
      <AppText variant="label">Descrição</AppText>
      <TextInput accessibilityLabel="Descrição" value={draft.description} onChangeText={(description) => onChange({ ...draft, description })} maxLength={ENTITY_LIMITS.description}
        editable={!saving} multiline placeholder={character ? "Quem é, o que faz, como muda ao longo do livro, nas suas palavras." : "O que significa neste livro, nas suas palavras."}
        placeholderTextColor={palette.secondaryText} style={[field, styles.area]} />
      <AppText variant="caption" tone="secondary">{draft.description.length}/{ENTITY_LIMITS.description.toLocaleString("pt-BR")} · A descrição é a resposta do flashcard desta ficha.</AppText>
      {state.error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{state.error}</AppText> : null}
    </Panel>
  );
}

/** Os grifos do livro, para ligar ou desligar da ficha. Cada toque grava na hora. */
function PassagePicker({ entity, highlights, busy, error, onToggle, onClose }: {
  entity: BookEntity; highlights: NotebookHighlight[] | null; busy: boolean; error: string | null; onToggle(highlight: NotebookHighlight, linked: boolean): void; onClose(): void;
}) {
  const { palette } = useAppTheme();
  const [query, setQuery] = useState("");
  const linked = useMemo(() => new Set(entity.passages.map((passage) => passage.highlightId)), [entity]);
  const matches = useMemo(() => {
    const needle = plain(query.trim());
    return needle ? (highlights ?? []).filter((item) => plain(`${item.text} ${item.note ?? ""} ${item.chapterTitle ?? ""}`).includes(needle)) : highlights ?? [];
  }, [highlights, query]);
  const shown = matches.slice(0, PICKER_LIMIT);
  return (
    <Panel busy={busy} onClose={onClose} footer={<Button label="Pronto" variant="primary" disabled={busy} onPress={onClose} />}>
      <AppText variant="heading" accessibilityRole="header">Trechos de “{entity.name}”</AppText>
      {highlights === null ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">Não foi possível ler os grifos deste livro. Feche e tente de novo.</AppText>
        : !highlights.length ? <AppText variant="bodySmall" tone="secondary">Este livro ainda não tem grifos. No leitor, grife um trecho e volte aqui para ligá-lo à ficha.</AppText>
        : <>
          <AppText variant="bodySmall" tone="secondary">Toque num grifo para ligar ou desligar. {countLabel(linked.size, "trecho ligado", "trechos ligados")}.</AppText>
          {highlights.length > 8 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar nos grifos" /> : null}
          {shown.map((item) => {
            const on = linked.has(item.id);
            return (
              <Pressable key={item.id} accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on, disabled: busy }} disabled={busy}
                accessibilityLabel={[item.text, item.chapterTitle].filter(Boolean).join(". ")} onPress={() => onToggle(item, on)}
                style={[styles.pick, { borderColor: on ? palette.accent : palette.border, backgroundColor: on ? palette.accentSoft : undefined }]}>
                <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? palette.accent : palette.secondaryText} />
                <View style={styles.grow}>
                  <AppText variant="bodySmall" numberOfLines={4}>{item.text}</AppText>
                  {item.chapterTitle ? <AppText variant="caption" tone="secondary">{item.chapterTitle}</AppText> : null}
                </View>
              </Pressable>
            );
          })}
          {!matches.length ? <AppText variant="bodySmall" tone="secondary">Nenhum grifo encontrado.</AppText> : null}
          {matches.length > shown.length ? <AppText variant="caption" tone="secondary">Mostrando {shown.length} de {matches.length.toLocaleString("pt-BR")} grifos. Use a busca para achar outro.</AppText> : null}
        </>}
      {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
    </Panel>
  );
}

/**
 * Personagens e conceitos (Estudo 2.0, ideia L2, 15/12/2026): fichas que você escreve sobre um livro, ligadas aos trechos que grifou,
 * e o flashcard que sai de cada uma. Com `?bookId=`, as fichas de um livro (vindo do Caderno); sem, os livros que têm fichas.
 * Tudo fica no estudo da conta (que vai para os outros aparelhos desde 18/12/2026, fase 6); o livro e os grifos não mudam.
 */
export function BookEntitiesScreen() {
  const params = useLocalSearchParams<{ bookId?: string }>();
  const bookId = typeof params.bookId === "string" && params.bookId ? params.bookId : null;
  const { user } = useAuth();
  const { palette } = useAppTheme();
  const repository = useMemo(() => flashcardsForUser(user!.id), [user?.id]);
  const [data, setData] = useState<EntitiesData | null>(null);
  const [error, setError] = useState<string | null>(null), [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [picking, setPicking] = useState<string | null>(null), [pickError, setPickError] = useState<string | null>(null);
  const [menu, setMenu] = useState<BookEntity | null>(null), [confirm, setConfirm] = useState<BookEntity | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const single = useSingleFlight();

  const load = useCallback(async () => {
    const current = ++run.current, account = libraryAccountScope.capture();
    try {
      let book: EntitiesData["book"] = null, highlights: EntitiesData["highlights"] = [];
      if (bookId) {
        const found = await appDependencies.bookRepository.findById(bookId);
        if (found && !found.isDeleted) {
          const records = await libraryOrganization.list().catch((): OrganizationRecords => ({}));
          book = { id: found.id, title: organizedBookTitle(found, records) };
          highlights = await appDependencies.highlightRepository.listByBookId(found.id).then(notebookHighlights, () => null);
        }
      }
      const snapshot = await repository.load();
      account.check();
      if (run.current === current) { setData({ snapshot, book, highlights }); setError(null); }
    } catch (failure) {
      if (run.current === current) setError(failureMessage(failure, "Não foi possível abrir as fichas."));
    }
  }, [repository, bookId]);
  useFocusEffect(useCallback(() => { void load(); return () => { run.current++; }; }, [load]));

  const entities = useMemo(() => (data && bookId ? entityList(data.snapshot, bookId) : []), [data, bookId]);
  const books = useMemo(() => (data && !bookId ? entityBooks(data.snapshot) : []), [data, bookId]);
  const shown = useMemo(() => {
    const needle = plain(query.trim());
    return needle ? entities.filter((entity) => plain(`${entity.name} ${entity.description}`).includes(needle)) : entities;
  }, [entities, query]);
  const title = data?.book?.title ?? entities[0]?.bookTitle ?? "";
  const pickingEntity = picking ? entities.find((entity) => entity.id === picking) ?? null : null;

  /** Uma gravação por vez; a tela relê o estudo depois, para mostrar o que ficou guardado. */
  const write = (work: () => Promise<string | null>, fallback: string, onError: (text: string) => void) => single(async () => {
    setBusy(true); setMessage(null); setError(null);
    try { const done = await work(); await load(); setMessage(done); return true; }
    catch (failure) { onError(failureMessage(failure, fallback)); return false; }
    finally { setBusy(false); }
  });
  const change = (work: () => Promise<string | null>, fallback: string) => write(work, fallback, setError);

  const save = () => {
    if (!editor || !data) return;
    const { entityId, draft } = editor;
    void write(async () => {
      if (entityId) await repository.editEntity(entityId, draft);
      else {
        if (!data.book) throw new Error("Este livro não está mais na biblioteca.");
        await repository.createEntity(data.book, draft);
      }
      setEditor(null);
      return entityId ? "Ficha salva." : `Ficha “${draft.name.trim()}” criada.`;
    }, "Não foi possível salvar a ficha. Nada foi gravado.", (text) => setEditor((value) => (value ? { ...value, error: text } : value)));
  };
  const toggle = (entity: BookEntity, highlight: NotebookHighlight, linked: boolean) => {
    setPickError(null);
    void write(async () => {
      if (linked) await repository.unlinkEntityPassage(entity.id, highlight.id);
      else await repository.linkEntityPassage(entity.id, { highlightId: highlight.id, text: highlight.text, chapterTitle: highlight.chapterTitle, anchor: highlight.anchor });
      return null;
    }, linked ? "Não foi possível desligar o trecho." : "Não foi possível ligar o trecho. Nada foi gravado.", setPickError);
  };
  const unlink = (entity: BookEntity, passage: BookEntityPassage) =>
    change(async () => { await repository.unlinkEntityPassage(entity.id, passage.highlightId); return "Trecho desligado. O grifo continua no livro."; }, "Não foi possível desligar o trecho.");
  const remove = (entity: BookEntity) =>
    change(async () => { await repository.removeEntity(entity.id); return `Ficha “${entity.name}” apagada.`; }, "Não foi possível apagar a ficha.");
  const createCard = (entity: BookEntity) => change(async () => {
    const book = { id: entity.bookId, title: data?.book?.title ?? entity.bookTitle }, now = Date.now();
    const deck = bookDeckFor(data!.snapshot.decks, book) ?? newBookDeck(book, createFlashcardDeckId(), now);
    const card = entityFlashcard({ ...entity, bookTitle: book.title }, createFlashcardId(), deck.id, now);
    await repository.createEntityCard(entity.id, deck, card);
    return `Flashcard de “${entity.name}” criado no deck “${deck.title}”.`;
  }, "Não foi possível criar o flashcard. Nada foi gravado.");
  const openPassage = (entity: BookEntity, passage: BookEntityPassage) => {
    if (passage.anchor) requestReaderJump(entity.bookId, passage.anchor);
    router.push({ pathname: "/reader/[bookId]", params: { bookId: entity.bookId } });
  };
  const openEditor = (entity: BookEntity | null) => setEditor(entity
    ? { entityId: entity.id, draft: { kind: entity.kind, name: entity.name, description: entity.description }, error: null }
    : { entityId: null, draft: { kind: "character", name: "", description: "" }, error: null });

  const item = (entity: BookEntity) => {
    const card = data ? entityCard(data.snapshot, entity) : null;
    return (
      <View key={entity.id} style={[styles.item, { borderColor: palette.border, backgroundColor: palette.surface }]}>
        <View style={styles.row}>
          <AppText variant="heading" style={styles.grow}>{entity.name}</AppText>
          <IconButton icon="ellipsis-horizontal" label={`Mais opções de ${entity.name}`} onPress={() => setMenu(entity)} />
        </View>
        {entity.description ? <AppText variant="body">{entity.description}</AppText>
          : <AppText variant="bodySmall" tone="secondary">Sem descrição. Em Mais opções, toque em Editar para escrever a sua.</AppText>}
        {entity.passages.map((passage) => (
          <View key={passage.highlightId} style={[styles.passage, { borderLeftColor: palette.accent }]}>
            <AppText variant="bodySmall" numberOfLines={5}>“{passage.text}”</AppText>
            <View style={styles.row}>
              <AppText variant="caption" tone="secondary" style={styles.grow}>{passage.chapterTitle ?? ""}</AppText>
              {data?.book ? <Button label={passage.anchor ? "Ver no livro" : "Abrir o livro"} variant="ghost" accessibilityLabel={`${passage.anchor ? "Ver no livro" : "Abrir o livro"}: ${passage.text.slice(0, 80)}`}
                onPress={() => openPassage(entity, passage)} /> : null}
              <IconButton icon="close" label={`Desligar este trecho de ${entity.name}`} onPress={() => void unlink(entity, passage)} />
            </View>
          </View>
        ))}
        <View style={styles.actions}>
          {data?.book ? <Button label="Ligar trecho" icon="link-outline" variant="secondary" accessibilityLabel={`Ligar um trecho grifado a ${entity.name}`}
            onPress={() => { setPickError(null); setPicking(entity.id); }} /> : null}
          {card ? <Button label="Ver flashcard" icon="albums-outline" variant="ghost" accessibilityLabel={`Ver o flashcard de ${entity.name}`} onPress={() => router.push(`/decks/${card.deckId}` as never)} />
            : <Button label="Criar flashcard" icon="add-circle-outline" variant="ghost" accessibilityLabel={`Criar flashcard de ${entity.name}`} onPress={() => void createCard(entity)} />}
        </View>
      </View>
    );
  };

  const status = <>
    {message ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{message}</AppText> : null}
    {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
  </>;

  let body: ReactNode = null;
  if (!data) body = error ? null : <AppText variant="bodySmall" tone="secondary">Abrindo as fichas…</AppText>;
  else if (!bookId) body = books.length ? (
    <ListGroup title="Livros com fichas">
      {books.map((book) => (
        <ListRow key={book.bookId} title={book.bookTitle || "Livro sem título"} icon="book-outline"
          description={[book.characters ? countLabel(book.characters, "personagem", "personagens") : null, book.concepts ? countLabel(book.concepts, "conceito", "conceitos") : null].filter(Boolean).join(" · ")}
          onPress={() => router.push({ pathname: "/study/entities", params: { bookId: book.bookId } } as never)} />
      ))}
    </ListGroup>
  ) : <EmptyState icon="people-outline" title="Nenhuma ficha ainda" description="Abra o Caderno de um livro e toque em Personagens e conceitos para escrever a primeira ficha." />;
  else if (!data.book && !entities.length) body = <EmptyState icon="book-outline" title="Livro não encontrado" description="Este livro não está na sua biblioteca e não tem fichas guardadas." />;
  else body = <>
    {!data.book ? <AppText variant="bodySmall" tone="secondary">Este livro não está mais na biblioteca. Dá para ler, editar e apagar as fichas, mas não criar novas nem ligar trechos.</AppText> : null}
    {entities.length > 8 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar nas fichas" /> : null}
    {!entities.length ? <EmptyState icon="people-outline" title="Nenhuma ficha neste livro" description="Escreva quem é cada personagem ou o que significa cada conceito, e ligue os trechos que você grifou." />
      : !shown.length ? <EmptyState icon="search-outline" title="Nenhuma ficha encontrada" description="Tente outra busca." />
      : ENTITY_KINDS.map(({ kind, plural }) => {
        const list = shown.filter((entity) => entity.kind === kind);
        return list.length ? (
          <View key={kind} style={styles.group}>
            <AppText variant="subheading" accessibilityRole="header">{plural} ({list.length})</AppText>
            {list.map(item)}
          </View>
        ) : null;
      })}
  </>;

  return (
    <Screen header={<ScreenHeader title="Personagens e conceitos" subtitle={bookId ? title : "Fichas que você escreve sobre os livros"} back backLabel="Voltar"
      fallbackHref={bookId ? `/notebook/${bookId}` : "/study"} />}>
      <View style={styles.list}>
        <AppText variant="bodySmall" tone="secondary">Escreva, com as suas palavras, quem é cada personagem e o que significa cada conceito, e ligue os trechos que você grifou. As fichas ficam só neste aparelho.</AppText>
        {bookId && data?.book ? <Button label="Nova ficha" icon="add" variant="primary" disabled={busy} onPress={() => openEditor(null)} /> : null}
        {status}
        {body}
      </View>
      {editor ? <EntityEditor state={editor} saving={busy} onChange={(draft) => setEditor((value) => (value ? { ...value, draft, error: null } : value))}
        onSave={save} onClose={() => setEditor(null)} /> : null}
      {pickingEntity && data ? <PassagePicker entity={pickingEntity} highlights={data.highlights} busy={busy} error={pickError}
        onToggle={(highlight, linked) => toggle(pickingEntity, highlight, linked)} onClose={() => setPicking(null)} /> : null}
      <ActionMenu visible={menu !== null} title={menu?.name ?? ""} onClose={() => setMenu(null)} items={menu ? [
        { key: "edit", label: "Editar", icon: "create-outline", onPress: () => openEditor(menu) },
        { key: "remove", label: "Apagar ficha", icon: "trash-outline", onPress: () => setConfirm(menu) },
      ] : []} />
      <ActionMenu visible={confirm !== null} title={confirm ? `Apagar a ficha “${confirm.name}”? Os grifos e o flashcard criado dela continuam.` : ""} onClose={() => setConfirm(null)} items={confirm ? [
        { key: "confirm", label: "Apagar a ficha", icon: "trash-outline", onPress: () => void remove(confirm) },
      ] : []} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md, paddingTop: space.md, paddingBottom: space.xxl },
  group: { gap: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  grow: { flex: 1, minWidth: 0 },
  item: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  passage: { borderLeftWidth: 3, paddingLeft: space.md, gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space.lg },
  panel: { width: "100%", maxWidth: 520, maxHeight: "100%", flexShrink: 1, borderRadius: 16, overflow: "hidden" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: space.lg, gap: space.md },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm, flexDirection: "row", flexWrap: "wrap" },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  kind: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: space.md },
  input: { borderWidth: 1, borderRadius: radius.md, padding: space.md, fontSize: typography.body.fontSize, minHeight: 48 },
  area: { minHeight: 120, textAlignVertical: "top" },
  pick: { flexDirection: "row", alignItems: "flex-start", gap: space.md, minHeight: 48, borderWidth: 1, borderRadius: 12, padding: space.md },
});
