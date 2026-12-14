import { isBookFileName, SUPPORTED_FORMATS_TEXT } from "@/src/domain/import/bookFormats";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useScrollToTop } from "expo-router";
import { isRecordBook, LibraryBook } from "@/src/domain/entities/LibraryBook";
import { libraryBookProgress, manualProgressLabel, RECORD_FORMAT_LABELS } from "@/src/domain/catalog/recordBook";
import { useHideReadingCounts } from "@/src/presentation/contexts/ReaderSettingsContext";
import { useLibrary } from "@/src/presentation/hooks/useLibrary";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { allCollections, BookGroup, BookGrouping, groupBooks, usedCollections } from "@/src/domain/library/collections";
import { deleteCollection } from "@/src/domain/usecases/EditCollection";
import { CollectionBooksModal } from "@/src/presentation/components/CollectionBooksModal";
import { appDependencies, emptyCollections, libraryOrganization } from "@/src/presentation/services/dependencies";
import { BookOrganizationModal, readingStatusLabels } from "@/src/presentation/components/BookOrganizationModal";
import { BookOrganization, inferredReadingStatus, normalizeLibraryText, OrganizationRecords } from "@/src/domain/types/libraryOrganization";
import { BookCard as SharedBookCard } from "@/src/presentation/components/BookCard";
import { Book } from "@/src/constants/mockBooks";
import { catalogBookFor, readableBookTitle } from "@/src/presentation/services/bookDisplay";
import { libraryCatalogQuery } from "@/src/domain/catalog/libraryCatalogQuery";
import { isStalled, recentReads } from "@/src/domain/library/readingShelves";
import { FirstStepsCard } from "@/src/presentation/components/FirstStepsCard";
import { markEpubLibraryReady, startEpubOpenTrace } from "@/src/utils/epubOpenMetrics";
import { useBookImport } from "@/src/presentation/hooks/useBookImport";
import { BookImportModal } from "@/src/presentation/components/BookImportModal";
import { BookCloudControls } from '@/src/presentation/components/LibrarySyncControls';
import { useFormFactor } from "@/src/presentation/layout/useFormFactor";
import { isDoubleActivation, PointerKeys, pointerSelection } from "@/src/presentation/layout/desktopSelection";
import { DesktopBookPanel } from "@/src/presentation/components/desktop/DesktopBookPanel";
import { BookCover } from "@/src/presentation/components/BookCover";
import { getBookCover } from "@/src/utils/coverHelper";
import { formatBytes } from "@/src/domain/saas/planPresentation";
import { CatalogLinkPrompt } from '@/src/presentation/components/catalog/CatalogLinkPrompt';
import { libraryAccountScope } from '@/src/data/library/LibraryAccountScope';
import { LibraryBulkModal } from '@/src/presentation/components/LibraryBulkModal';
import { StatusBarScrim } from '@/src/ui/Screen';
import { ActionMenu, ActionMenuItem, AppText, Button, Chip, ChipRow, EmptyState, IconButton, layout as uiLayout, ListGroup, ListRow, radius, ScreenHeader, SearchField, space } from '@/src/ui';
import { countLabel } from "@/src/presentation/i18n/ptBR";
import { SavedViewsBar, useSavedViews } from "@/src/presentation/components/SavedViewsBar";
import { applyLibraryView, parseLibraryFilters, type LibraryViewFilters } from "@/src/domain/views/savedViews";
import { failureMessage } from "@/src/domain/errors/failure";

type BookFilter = "all" | "want" | "reading" | "completed" | "unread" | "interrupted" | "favorites" | "stalled";
type BookSort = "recent" | "title" | "author" | "progress" | "series";
type OpenMenu = "add" | "more" | "format" | "sort" | null;
/** Linhas da lista agrupada (por autor ou formato): título do grupo ou uma fileira de livros. */
type GroupRow = { key: string; group: BookGroup } | { key: string; books: LibraryBook[] };
const groupings: { value: BookGrouping; label: string }[] = [{ value: "none", label: "Sem agrupar" }, { value: "author", label: "Agrupar por autor" }, { value: "format", label: "Agrupar por formato" }];

const filters: { value: BookFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "want", label: "Quero ler" },
  { value: "reading", label: "Lendo" },
  { value: "completed", label: "Concluídos" },
  { value: "unread", label: "Não lidos" },
  { value: "interrupted", label: "Interrompidos" },
  { value: "favorites", label: "Favoritos" },
];
// Coleção automática: só aparece quando há pelo menos um livro nela.
const stalledFilter: { value: BookFilter; label: string } = { value: "stalled", label: "Parados há 30 dias" };

// Vistas salvas (Bitlab B1, 11/12/2026): busca, situação, coleção, formato, ordem e agrupamento com nome.
const NO_VIEW: LibraryViewFilters = { query: "", filter: "all", sort: "recent", collection: "", format: "all", grouping: "none" };
const parseLibraryView = (raw: unknown) => parseLibraryFilters(raw, {
  filters: [...filters, stalledFilter].map(item => item.value), sorts: sorts.map(item => item.value), groupings: groupings.map(item => item.value) });

// `short` cabe numa linha no celular; `label` completo continua no menu e no nome acessível.
const sortShortLabels: Record<BookSort, string> = { recent: "Recentes", title: "Título", author: "Autor", progress: "Progresso", series: "Série" };
const sorts: { value: BookSort; label: string }[] = [
  { value: "recent", label: "Adicionados recentemente" },
  { value: "title", label: "Título A–Z" },
  { value: "author", label: "Autor" },
  { value: "progress", label: "Progresso" },
  { value: "series", label: "Série e volume" },
];


export default function Library() {
  const generation = useSyncExternalStore(listener => libraryAccountScope.subscribe(listener), () => libraryAccountScope.generation, () => 0);
  return <LibraryContent key={generation} />;
}

function LibraryContent() {
  const insets = useSafeAreaInsets();
  const { books, status, error, reload } = useLibrary();
  const { palette, resolvedTheme, setMode } = useAppTheme();
  const hideCounts = useHideReadingCounts();
  const bookImport = useBookImport(reload, bookId => router.push({ pathname: "/reader/[bookId]", params: { bookId } }));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BookFilter>("all");
  const [sort, setSort] = useState<BookSort>("recent");
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [organization, setOrganization] = useState<OrganizationRecords>({});
  const [organizationError, setOrganizationError] = useState<string | null>(null);
  const [organizationLoaded, setOrganizationLoaded] = useState(false);
  const [organizing, setOrganizing] = useState<LibraryBook | null>(null);
  const [collection, setCollection] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [manageCollections, setManageCollections] = useState(false);
  const [emptyNames, setEmptyNames] = useState<string[]>([]);
  const [collectionMenu, setCollectionMenu] = useState<string | null>(null);
  /** Coleção aberta para escolher os livros; `null` = nova. */
  const [editing, setEditing] = useState<{ name: string | null } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [grouping, setGrouping] = useState<BookGrouping>("none");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [layoutWidth, setLayoutWidth] = useState(360);
  const [format, setFormat] = useState<'all' | 'epub' | 'pdf'>('all');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const requests = useRef(0);
  // Biblioteca do PC (23/11/2026): o clique mostra o livro no painel; duplo clique, Enter ou "Ler" abrem; Ctrl/Shift selecionam vários.
  const desktop = useFormFactor() === "desktop";
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const selectionAnchor = useRef<string | null>(null);
  const lastPress = useRef<{ id: string; at: number } | null>(null);
  const visibleBooksRef = useRef<LibraryBook[]>([]);
  const dropTarget = useRef<View>(null);
  // 19/11/2026 (dono): tocar de novo na aba Biblioteca, já nela, volta ao início da lista, como nos outros apps.
  const listRef = useRef<FlatList<LibraryBook | GroupRow>>(null);
  useScrollToTop(listRef);
  const { width: windowWidth } = useWindowDimensions();
  const gutter = uiLayout.gutter(windowWidth);
  const columns = layout === 'list' ? 1 : Math.max(1, Math.min(6, Math.floor((layoutWidth - gutter * 2 + space.md) / 170)));
  const cellWidth = (layoutWidth - gutter * 2 - (columns - 1) * space.md) / columns;
  const loadOrganization = useCallback(async () => {
    const request = ++requests.current, scope = libraryAccountScope.capture();
    try {
      const [records, names] = await Promise.all([libraryOrganization.list(), emptyCollections.list().catch(() => [])]); scope.check();
      if (request !== requests.current) return;
      setOrganization(records); setEmptyNames(names); setOrganizationError(null); setOrganizationLoaded(true);
    } catch (failure) {
      if (request !== requests.current) return;
      try { scope.check(); } catch { return; }
      setOrganizationError(failureMessage(failure, "Não foi possível carregar a organização."));
      throw failure;
    }
  }, []);
  const refreshOrganization = async () => {
    await loadOrganization(); await reload();
  };
  useEffect(() => { void loadOrganization().catch(() => undefined); return () => { requests.current++; }; }, [books, loadOrganization]);
  const collections = useMemo(() => allCollections(usedCollections(books, organization), emptyNames), [books, organization, emptyNames]);
  useEffect(() => { if (collection && !collections.includes(collection)) setCollection(""); }, [collection, collections]);
  // Callbacks estáveis: a célula memoizada (LibraryBookCell) só redesenha quando os próprios dados mudam (onda 2, P1).
  const toggleSelection = useCallback((id: string) => setSelection(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; }), []);
  const openBook = useCallback((item: LibraryBook) => {
    // A book without a file has nothing to read here: it opens its organization (status, Quero ler, collections).
    if (isRecordBook(item)) { setOrganizing(item); return; }
    if (item.mimeType === "application/epub+zip" && item.filePath.startsWith("bundled-epub://")) {
      startEpubOpenTrace(item.id, { fileName: item.fileName, source: "bundled-epub" });
    }
    router.push({ pathname: "/reader/[bookId]", params: { bookId: item.id } });
  }, []);
  const desktopPress = useCallback((item: LibraryBook, keys: PointerKeys) => {
    if (keys.toggle || keys.range || selecting) {
      const result = pointerSelection(visibleBooksRef.current.map(book => book.id), selection, selectionAnchor.current, item.id, keys);
      selectionAnchor.current = result.anchor;
      setSelection(result.selection);
      if (!selecting) { setSelecting(true); setNotice(null); }
      return;
    }
    const now = Date.now();
    if (isDoubleActivation(lastPress.current, item.id, now)) { lastPress.current = null; openBook(item); return; }
    lastPress.current = { id: item.id, at: now };
    selectionAnchor.current = item.id;
    setFocusedId(item.id);
  }, [selecting, selection, openBook]);
  const organizeBook = useCallback((item: LibraryBook, card: Book) => setOrganizing({ ...item, title: card.title, author: card.author }), []);
  const organizationDisabled = Boolean(organizationError);
  const selectedIds = useMemo(() => books.filter(book => selection.has(book.id)).map(book => book.id), [books, selection]);

  useEffect(() => {
    if (status === "success") markEpubLibraryReady();
  }, [status]);

  const renderBook = useCallback(({ item }: { item: LibraryBook }) => (
    <LibraryBookCell item={item} record={organization[item.id]} selecting={selecting} selected={selection.has(item.id)} layout={layout} cellWidth={cellWidth}
      palette={palette} themeMode={resolvedTheme} organizationDisabled={organizationDisabled} hideCounts={hideCounts} onOpen={openBook} onToggle={toggleSelection} onOrganize={organizeBook}
      onPointerPress={desktop ? desktopPress : undefined} focused={desktop && !selecting && focusedId === item.id} />
  ), [organization, selecting, selection, layout, cellWidth, palette, resolvedTheme, organizationDisabled, hideCounts, openBook, toggleSelection, organizeBook, desktop, desktopPress, focusedId]);

  const visibleBooks = useMemo(() => {
    const normalizedQuery = normalizeLibraryText(query);
    const filtered = books.filter((book) => {
      const record = organization[book.id];
      const readingStatus = inferredReadingStatus(book, record);
      const matchesQuery =
        !normalizedQuery ||
        normalizeLibraryText(`${book.title} ${book.author} ${record?.series ?? ""} ${record?.collections.join(" ") ?? ""} ${record?.tags.join(" ") ?? ""}`).includes(normalizedQuery);
      const matchesFilter =
        filter === "all" ||
        (filter === "favorites" ? record?.favorite : filter === "want" ? record?.wantToRead === true : filter === "stalled" ? isStalled(book, record) : filter === readingStatus);
      const matchesFormat = format === 'all' || book.mimeType === (format === 'pdf' ? 'application/pdf' : 'application/epub+zip');
      return matchesQuery && matchesFilter && matchesFormat && (!collection || record?.collections.includes(collection));
    });

    return filtered.sort((first, second) => {
      if (sort === "title")
        return first.title.localeCompare(second.title, "pt-BR", {
          sensitivity: "base",
        });
      if (sort === "author")
        return first.author.localeCompare(second.author, "pt-BR", {
          sensitivity: "base",
        });
      // Livro sem arquivo entra pelo progresso informado à mão (auditoria 08/12/2026, B27).
      if (sort === "progress") return libraryBookProgress(second, organization[second.id]) - libraryBookProgress(first, organization[first.id]);
      if (sort === "series") return (organization[first.id]?.series ?? "").localeCompare(organization[second.id]?.series ?? "", "pt-BR") || (organization[first.id]?.volume ?? Infinity) - (organization[second.id]?.volume ?? Infinity) || first.title.localeCompare(second.title, "pt-BR");
      return second.addedDate - first.addedDate;
    });
  }, [books, filter, query, sort, organization, collection, format]);

  const viewFilters = useMemo<LibraryViewFilters>(() => ({ query, filter, sort, collection, format, grouping }), [query, filter, sort, collection, format, grouping]);
  const collectionsRef = useRef(collections); collectionsRef.current = collections;
  const savedViews = useSavedViews("library", parseLibraryView, viewFilters, useCallback((next: LibraryViewFilters) => {
    const applied = applyLibraryView(next, collectionsRef.current);
    setQuery(applied.filters.query); setFilter(applied.filters.filter as BookFilter); setSort(applied.filters.sort as BookSort);
    setCollection(applied.filters.collection); setFormat(applied.filters.format); setGrouping(applied.filters.grouping as BookGrouping);
    return applied.warning;
  }, []), organizationLoaded);

  // Última leitura real: data de abertura, se existir, ou da última gravação de progresso (BUGS_ATUAIS 09/11).
  // Até 3 leituras recentes não concluídas (a primeira é a mais recente). Regra em `readingShelves.ts`.
  const continueBooks = useMemo(() => recentReads(books, organization, 3), [books, organization]);
  const stalledCount = useMemo(() => books.filter(book => isStalled(book, organization[book.id])).length, [books, organization]);
  const visibleFilters = stalledCount || filter === "stalled" ? [...filters, stalledFilter] : filters;

  const groupRows = useMemo<GroupRow[] | null>(() => grouping === "none" ? null : groupBooks(visibleBooks, grouping, book => toCardBook(book, organization[book.id]).author).flatMap(group => {
    const rows: GroupRow[] = [{ key: group.key, group }];
    if (!collapsed.has(group.key)) for (let i = 0; i < group.books.length; i += columns) rows.push({ key: group.books[i].id, books: group.books.slice(i, i + columns) });
    return rows;
  }), [grouping, visibleBooks, organization, collapsed, columns]);
  const toggleGroup = useCallback((key: string) => setCollapsed(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; }), []);
  const renderRow = useCallback(({ item }: { item: LibraryBook | GroupRow }) => {
    if ("group" in item) return <GroupHeader group={item.group} collapsed={collapsed.has(item.key)} onToggle={toggleGroup} />;
    if ("books" in item) return <View style={[styles.groupRow, columns > 1 ? styles.gridRow : null]}>{item.books.map(book => <Fragment key={book.id}>{renderBook({ item: book })}</Fragment>)}</View>;
    return renderBook({ item });
  }, [renderBook, collapsed, toggleGroup, columns]);

  const selectedSort =
    sorts.find((item) => item.value === sort)?.label ??
    "Adicionados recentemente";

  const paddingTop = Platform.OS === "web" ? space.xxl : Math.max(insets.top, space.lg);
  const filtersActive = Boolean(query || filter !== "all" || format !== "all" || collection);
  const catalogQuery = libraryCatalogQuery(query);
  // Shift + clique segue a ordem da tela: com grupos, a ordem deles, sem os recolhidos.
  visibleBooksRef.current = groupRows ? groupRows.flatMap(row => "books" in row ? row.books : []) : visibleBooks;
  const focusedBook = desktop && focusedId ? books.find(book => book.id === focusedId && !book.isDeleted) ?? null : null;
  const focusedCard = focusedBook ? toCardBook(focusedBook, organization[focusedBook.id]) : null;
  const focusedDetails = focusedBook ? desktopBookDetails(focusedBook, organization[focusedBook.id], hideCounts) : [];
  // Teclado do PC: Enter abre o livro do painel; Esc fecha o painel ou sai da seleção. Não age enquanto se digita num campo.
  useEffect(() => {
    if (!desktop || typeof window === "undefined") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.altKey || event.ctrlKey || event.metaKey || target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (event.key === "Escape") {
        if (selecting) { setSelecting(false); setSelection(new Set()); setNotice(null); } else if (focusedId) setFocusedId(null);
      } else if (event.key === "Enter" && focusedBook && !target?.closest("[role='button'], [role='link'], [role='checkbox'], button, a")) {
        event.preventDefault(); openBook(focusedBook);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktop, selecting, focusedId, focusedBook, openBook]);
  // Arrastar arquivos do computador para a Biblioteca (Web). Um arquivo por vez, pelo mesmo caminho de "Importar arquivo".
  const importDropped = bookImport.importFile;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const element = dropTarget.current as unknown as HTMLElement | null;
    if (!element || typeof element.addEventListener !== "function") return;
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const over = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "copy"; setDragging(true); };
    const leave = (event: DragEvent) => { if (!event.relatedTarget || !element.contains(event.relatedTarget as Node)) setDragging(false); };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault(); setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []), books = files.filter(isBookFile);
      if (!books.length) { setNotice(`Solte um arquivo ${SUPPORTED_FORMATS_TEXT} para importar.`); return; }
      void importDropped(books[0]).then(started => {
        if (!started) setNotice("Espere a importação em andamento terminar e solte o arquivo de novo.");
        else if (files.length > 1) setNotice(`Importando “${books[0].name}”. Solte um arquivo por vez.`);
      });
    };
    element.addEventListener("dragover", over); element.addEventListener("dragleave", leave); element.addEventListener("drop", drop);
    return () => { element.removeEventListener("dragover", over); element.removeEventListener("dragleave", leave); element.removeEventListener("drop", drop); };
  }, [importDropped]);
  const clearFilters = () => { setQuery(""); setFilter("all"); setFormat("all"); setCollection(""); };
  const startSelecting = () => { setSelecting(true); setSelection(new Set()); setNotice(null); };
  const stopSelecting = () => { setSelecting(false); setSelection(new Set()); setNotice(null); };

  const addItems: ActionMenuItem[] = [
    { key: "file", label: "Importar arquivo", description: SUPPORTED_FORMATS_TEXT, icon: "document-text-outline", disabled: bookImport.busy, onPress: () => void bookImport.start() },
    ...(appDependencies.deviceBooks.available ? [{ key: "device", label: "Livros do aparelho", description: "Escolha pastas ou vários arquivos de uma vez", icon: "folder-open-outline" as const, disabled: bookImport.busy, onPress: () => router.push("/import/device" as never) }] : []),
    { key: "drive", label: "Conectar Google Drive", description: "Leia os livros das suas pastas", icon: "logo-google", onPress: () => router.push("/sources?add=drive" as never) },
    { key: "link", label: "Adicionar biblioteca por link", description: "Uma coleção de livros disponível na internet", icon: "link-outline", onPress: () => router.push("/sources?add=link" as never) },
    { key: "catalog", label: "Buscar qualquer livro", description: "Catálogo de informações: guarde mesmo sem o arquivo", icon: "search-outline", onPress: () => router.push("/catalog" as never) },
    { key: "goodreads", label: "Importar do Goodreads", description: "Sua estante em CSV, revisada antes de entrar", icon: "list-outline", onPress: () => router.push("/import/goodreads" as never) },
  ];
  const moreItems: ActionMenuItem[] = [
    { key: "select", label: "Selecionar livros", description: "Organizar vários livros de uma vez", icon: "checkbox-outline", onPress: startSelecting },
    { key: "collections", label: "Coleções", description: collections.length ? `${collections.length} ${collections.length === 1 ? "coleção" : "coleções"}` : "Agrupe livros por tema", icon: "albums-outline", onPress: () => setManageCollections(true) },
    { key: "today", label: "Hoje", description: "Tempo lido, sequência, revisões e livros em andamento", icon: "today-outline", onPress: () => router.push("/today" as never) },
    { key: "diary", label: "Diário de leitura", description: "Sequência de dias, meta do ano, sessões medidas e exportação para o Goodreads", icon: "calendar-outline", onPress: () => router.push("/diary" as never) },
    { key: "stats", label: "Estatísticas de leitura", description: "Tempo por mês e por livro, sequências e livros do ano · Pro, grátis no beta", icon: "stats-chart-outline", onPress: () => router.push("/stats" as never) },
    { key: "annotations", label: "Todas as anotações", description: "Grifos, notas e marcadores de todos os livros", icon: "bookmarks-outline", onPress: () => router.push("/annotations" as never) },
    { key: "sources", label: "Minhas fontes", description: "Drive e bibliotecas conectadas", icon: "cloud-outline", onPress: () => router.push("/sources" as never) },
    { key: "theme", label: resolvedTheme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro", icon: resolvedTheme === "dark" ? "sunny-outline" : "moon-outline", onPress: () => void setMode(resolvedTheme === "dark" ? "light" : "dark") },
  ];
  const formatItems: ActionMenuItem[] = (["all", "epub", "pdf"] as const).map(value => ({
    key: value, label: value === "all" ? "Todos os formatos" : value.toUpperCase(), icon: format === value ? "checkmark" : "ellipse-outline", onPress: () => setFormat(value),
  }));
  const sortItems: ActionMenuItem[] = [...sorts.map((item): ActionMenuItem => ({
    key: item.value, label: item.label, icon: sort === item.value ? "checkmark" : "ellipse-outline", onPress: () => setSort(item.value),
  })), ...groupings.map((item): ActionMenuItem => ({
    key: `group-${item.value}`, label: item.label, icon: grouping === item.value ? "checkmark" : "albums-outline", onPress: () => { setGrouping(item.value); setCollapsed(new Set()); },
  }))];
  const collectionSize = (name: string) => books.filter(book => organization[book.id]?.collections.includes(name)).length;
  const collectionItems: ActionMenuItem[] = collectionMenu === null ? [] : [
    { key: "show", label: "Ver livros", icon: "eye-outline", onPress: () => { clearFilters(); setCollection(collectionMenu); setManageCollections(false); } },
    { key: "books", label: "Adicionar ou remover livros", icon: "checkbox-outline", onPress: () => setEditing({ name: collectionMenu }) },
    { key: "rename", label: "Renomear", icon: "create-outline", onPress: () => setRename(collectionMenu) },
    { key: "delete", label: "Excluir coleção", description: "Os livros continuam na Biblioteca", icon: "trash-outline", onPress: () => setDeleting(collectionMenu) },
  ];
  const removeCollection = async (name: string) => {
    const scope = libraryAccountScope.capture();
    setDeleting(null);
    try {
      await deleteCollection(libraryOrganization, emptyCollections, name, scope.check); scope.check();
      setNotice(`Coleção “${name}” excluída. Os livros continuam na Biblioteca.`);
    } catch (failure) {
      try { scope.check(); } catch { return; }
      setNotice(failureMessage(failure, "Não foi possível excluir a coleção. Tente de novo."));
    }
    await refreshOrganization().catch(() => undefined);
  };
  const formatLabel = format === "all" ? "Todos" : format.toUpperCase();

  const header = (
    <View style={styles.headerBlock}>
      <ScreenHeader
        title="Biblioteca"
        help="library"
        subtitle={`${books.length} ${books.length === 1 ? "livro" : "livros"}${bookImport.busy ? " · importando…" : ""}`}
        large
        actions={<>
          <IconButton icon="ellipsis-horizontal" label="Mais opções da biblioteca" onPress={() => setOpenMenu("more")} />
          <IconButton icon="add" label="Adicionar livros" appearance="filled" onPress={() => setOpenMenu("add")} />
        </>}
      />
      {!selecting ? <FirstStepsCard /> : null}
      <SearchField value={query} onChangeText={setQuery} placeholder="Buscar por título, autor, série ou coleção" label="Buscar livros por metadados" />
      <ChipRow label="Filtrar por situação">
        {visibleFilters.map(item => <Chip key={item.value} label={item.value === "stalled" ? `${item.label} (${stalledCount})` : item.label} icon={item.value === "stalled" ? "time-outline" : undefined} selected={filter === item.value} onPress={() => setFilter(item.value)} />)}
      </ChipRow>
      {collections.length ? (
        <ChipRow label="Filtrar por coleção">
          {["", ...collections].map(name => <Chip key={name || "all"} label={name || "Todas as coleções"} icon={name ? "albums-outline" : undefined} selected={collection === name} onPress={() => setCollection(name)} />)}
        </ChipRow>
      ) : null}
      <SavedViewsBar state={savedViews} count={books.length ? countLabel(visibleBooks.length, "livro", "livros") : null} canSave={JSON.stringify(viewFilters) !== JSON.stringify(NO_VIEW)} />
      <View style={styles.toolbar}>
        <Button label={format === "all" ? "Formato" : formatLabel} variant="ghost" icon="funnel-outline" trailingIcon="chevron-down" style={styles.toolbarShrink} accessibilityLabel={`Filtrar formato: ${formatLabel}`} onPress={() => setOpenMenu("format")} />
        <Button label={sortShortLabels[sort]} variant="ghost" icon="swap-vertical-outline" style={styles.toolbarShrink} accessibilityLabel={`Ordenar e agrupar livros: ${selectedSort}${grouping === "none" ? "" : grouping === "author" ? ", por autor" : ", por formato"}`} onPress={() => setOpenMenu("sort")} />
        <View style={styles.toolbarSpacer} />
        <IconButton icon={layout === "grid" ? "list-outline" : "grid-outline"} label={layout === "grid" ? "Exibir em lista" : "Exibir em grade"} onPress={() => setLayout(layout === "grid" ? "list" : "grid")} />
      </View>

      {manageCollections ? (
        <View style={styles.panel}>
          <ListGroup title="Suas coleções" footer={collections.length ? undefined : "Nenhuma coleção ainda."}>
            {collections.map(name => (
              <ListRow
                key={name}
                title={name}
                description={collectionSize(name) === 0 ? "Vazia, só neste aparelho" : collectionSize(name) === 1 ? "1 livro" : `${collectionSize(name)} livros`}
                icon="albums-outline"
                disabled={!!organizationError}
                accessibilityHint="Ver, escolher livros, renomear ou excluir"
                onPress={() => setCollectionMenu(name)}
              />
            ))}
          </ListGroup>
          {deleting !== null ? (
            <View style={[styles.confirm, { backgroundColor: palette.surfaceSecondary }]}>
              <AppText variant="label" accessibilityRole="alert">{`Excluir a coleção “${deleting}”?`}</AppText>
              <AppText variant="bodySmall" tone="secondary">Os livros continuam na Biblioteca. A exclusão vale para todos os seus aparelhos.</AppText>
              <View style={styles.panelActions}>
                <Button label="Excluir coleção" onPress={() => void removeCollection(deleting)} />
                <Button label="Cancelar" variant="ghost" onPress={() => setDeleting(null)} />
              </View>
            </View>
          ) : null}
          <View style={styles.panelActions}>
            <Button label="Nova coleção" icon="add" disabled={!!organizationError} onPress={() => setEditing({ name: null })} />
            <Button label="Fechar" variant="ghost" onPress={() => setManageCollections(false)} />
          </View>
        </View>
      ) : null}

      {selecting ? (
        <View style={[styles.selectionBar, { backgroundColor: palette.accentSoft }]}>
          <AppText variant="label" accessibilityLiveRegion="polite" style={{ flexGrow: 1 }}>{countLabel(selectedIds.length, "selecionado", "selecionados")}</AppText>
          <Button label="Selecionar resultados" variant="ghost" onPress={() => setSelection(new Set(visibleBooks.map(book => book.id)))} />
          <Button label="Organizar seleção" variant="primary" disabled={!selectedIds.length || !!organizationError} onPress={() => setBulkOpen(true)} />
          <IconButton icon="close" label="Encerrar seleção" onPress={stopSelecting} />
        </View>
      ) : null}
      {!selecting ? <CatalogLinkPrompt books={books} onDone={message => { setNotice(message); void refreshOrganization().catch(() => undefined); }} /> : null}
      {notice ? <AppText variant="bodySmall" tone="secondary" accessibilityLiveRegion="polite">{notice}</AppText> : null}
      {organizationError ? (
        <View style={styles.inlineError}>
          <AppText variant="bodySmall" tone="danger" accessibilityRole="alert" style={{ flex: 1 }}>{organizationError}</AppText>
          <Button label="Recarregar organização" variant="ghost" onPress={() => void loadOrganization().catch(() => undefined)} />
        </View>
      ) : null}

      {!selecting && !filtersActive && continueBooks.length ? (
        <View style={styles.shelf}>
          <View style={styles.shelfHead}>
            <AppText variant="overline" tone="accent">Continue lendo</AppText>
            <Button label="Hoje" variant="ghost" accessibilityLabel="Hoje: leitura e revisões do dia" onPress={() => router.push("/today" as never)} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
            {continueBooks.map((book, index) => {
              const card = toCardBook(book, organization[book.id]);
              return (
                <Pressable
                  key={book.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Continuar lendo ${card.title}`}
                  onPress={() => router.push({ pathname: "/reader/[bookId]", params: { bookId: book.id } })}
                  android_ripple={{ color: palette.surfaceSecondary }}
                  style={[styles.continueReading, { width: index === 0 ? Math.min(uiLayout.narrow, Math.max(260, layoutWidth - gutter * 2 - (continueBooks.length > 1 ? 56 : 0))) : 240, backgroundColor: palette.surface, borderColor: palette.border }]}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: space.xs }}>
                    <AppText variant={index === 0 ? "heading" : "label"} numberOfLines={2}>{card.title}</AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={1}>{card.author}{book.progress > 0 && !hideCounts ? ` · ${Math.round(book.progress * 100)}%` : ""}</AppText>
                    {/* "Ocultar porcentagem e páginas" vale também aqui (auditoria 08/12/2026, B25). */}
                    {book.progress > 0 && !hideCounts ? <View style={[styles.shelfTrack, { backgroundColor: palette.surfaceSecondary }]}><View style={{ height: 3, width: `${Math.round(book.progress * 100)}%`, backgroundColor: palette.accent }} /></View> : null}
                  </View>
                  {index === 0 ? <View style={[styles.continueIcon, { backgroundColor: palette.accent }]}><Ionicons name="arrow-forward" size={20} color={palette.onAccent} /></View> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  return (
    <View ref={dropTarget} style={[styles.screen, desktop ? styles.desktopRow : null, { backgroundColor: palette.background }]}>
      <View style={styles.column} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
      {(status === "loading" || status === "idle") && books.length === 0 ? (
        <View style={[styles.frame, { paddingHorizontal: gutter, paddingTop }]}>
          {header}
          <View style={styles.loading}>
            <ActivityIndicator color={palette.accent} />
            <AppText variant="bodySmall" tone="secondary">Carregando biblioteca…</AppText>
          </View>
        </View>
      ) : null}
      {status === "error" ? (
        <View style={[styles.frame, { paddingHorizontal: gutter, paddingTop }]}>
          {header}
          <EmptyState icon="alert-circle-outline" title="Não foi possível carregar a biblioteca." description={error ?? undefined}>
            <Button label="Tentar novamente" onPress={() => void reload()} />
          </EmptyState>
        </View>
      ) : null}
      {status !== "error" && (status === "success" || books.length > 0) ? (
        <FlatList
          ref={listRef}
          testID="library-book-list"
          data={(groupRows ?? visibleBooks) as Array<LibraryBook | GroupRow>}
          key={groupRows ? `groups-${columns}-${layout}` : `columns-${columns}-${layout}`}
          numColumns={groupRows ? 1 : columns}
          keyExtractor={item => "key" in item ? item.key : item.id}
          renderItem={renderRow}
          contentContainerStyle={[styles.list, { paddingHorizontal: gutter, paddingTop }]}
          columnWrapperStyle={!groupRows && columns > 1 ? styles.gridRow : undefined}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={header}
          ListEmptyComponent={
            <EmptyState
              icon={books.length === 0 ? "library-outline" : "search-outline"}
              title={books.length === 0 ? "Sua estante começa aqui" : "Nenhum livro encontrado"}
              description={books.length === 0 ? "Importe um livro do aparelho, conecte o Google Drive ou busque em catálogos públicos." : catalogQuery ? `“${catalogQuery}” não está na sua biblioteca. Procure no catálogo e guarde o livro mesmo sem o arquivo.` : "Tente outro termo ou remova os filtros."}
            >
              {books.length && catalogQuery ? <Button label="Procurar no catálogo" icon="search" variant="primary" onPress={() => router.push({ pathname: "/catalog", params: { q: catalogQuery } } as never)} /> : null}
              {books.length ? <Button label="Limpar filtros" onPress={clearFilters} /> : <Button label="Adicionar livros" icon="add" variant="primary" onPress={() => setOpenMenu("add")} />}
            </EmptyState>
          }
        />
      ) : null}
      </View>
      <StatusBarScrim />
      {focusedBook ? (
        <DesktopBookPanel
          title={focusedCard!.title}
          author={focusedCard!.author}
          cover={<BookCover identity={focusedBook.id} title={focusedCard!.title} author={focusedCard!.author} format={focusedCard!.formatLabel ?? focusedCard!.format} source={getBookCover(focusedCard!)} />}
          details={focusedDetails}
          readLabel={isRecordBook(focusedBook) ? "Ver ficha" : focusedBook.progress > 0 ? "Continuar lendo" : "Ler"}
          onRead={() => openBook(focusedBook)}
          onOrganize={() => organizeBook(focusedBook, focusedCard!)}
          organizeDisabled={organizationDisabled}
          onClose={() => setFocusedId(null)}
          footer={<BookCloudControls book={focusedBook} title={focusedCard!.title} organizeDisabled={organizationDisabled} onOpen={() => openBook(focusedBook)} onOrganize={() => organizeBook(focusedBook, focusedCard!)} />}
        />
      ) : null}
      {dragging ? (
        <View pointerEvents="none" style={[styles.dropOverlay, { borderColor: palette.accent, backgroundColor: palette.background }]}>
          <AppText variant="heading">Solte para importar</AppText>
          <AppText variant="bodySmall" tone="secondary">Um arquivo por vez: {SUPPORTED_FORMATS_TEXT}.</AppText>
        </View>
      ) : null}
      <ActionMenu visible={openMenu === "add"} title="Adicionar livros" items={addItems} onClose={() => setOpenMenu(null)} />
      <ActionMenu visible={openMenu === "more"} title="Biblioteca" items={moreItems} onClose={() => setOpenMenu(null)} />
      <ActionMenu visible={openMenu === "format"} title="Formato" items={formatItems} onClose={() => setOpenMenu(null)} />
      <ActionMenu visible={openMenu === "sort"} title="Ordenar e agrupar" items={sortItems} onClose={() => setOpenMenu(null)} />
      <ActionMenu visible={collectionMenu !== null} title={collectionMenu ?? ""} items={collectionItems} onClose={() => setCollectionMenu(null)} />
      {editing ? <CollectionBooksModal name={editing.name} onClose={() => setEditing(null)}
        books={books.filter(book => !book.isDeleted).map(book => { const card = toCardBook(book, organization[book.id]); return { id: book.id, title: card.title, author: card.author, member: editing.name !== null && (organization[book.id]?.collections.includes(editing.name) ?? false) }; })}
        onSaved={async (name, count) => {
          setNotice(editing.name === null ? `Coleção “${name}” criada com ${count} ${count === 1 ? "livro" : "livros"}.` : `Coleção “${name}” atualizada: ${count} ${count === 1 ? "livro" : "livros"}.`);
          await refreshOrganization();
        }} /> : null}
      {organizing ? <BookOrganizationModal book={organizing} record={organization[organizing.id]} onClose={() => setOrganizing(null)} onSaved={refreshOrganization} /> : null}
      {bulkOpen || rename ? <LibraryBulkModal bookIds={rename ? books.filter(book => organization[book.id]?.collections.includes(rename)).map(book => book.id) : selectedIds} collections={collections} rename={rename ?? undefined} onClose={() => { setBulkOpen(false); setRename(null); }} onSaved={async (count, replacement) => {
        await refreshOrganization(); if (rename && collection === rename && replacement) setCollection(replacement);
        setNotice(rename && replacement ? `Coleção renomeada para “${replacement}”.` : `${count} ${count === 1 ? 'livro atualizado' : 'livros atualizados'}. ${count ? 'As alterações estão salvas no dispositivo.' : 'A organização já estava atualizada.'}`);
        setSelecting(false); setSelection(new Set());
      }} /> : null}
      <BookImportModal
        state={bookImport.state}
        onCancel={bookImport.cancel}
        onClose={bookImport.dismiss}
        onImportAnother={() => { bookImport.dismiss(); void bookImport.start(); }}
        duplicate={bookImport.duplicate}
        restoredTitle={bookImport.restored ? bookImport.importedBook?.title ?? null : null}
        onOpenDuplicate={bookImport.openDuplicate}
        onImportDuplicate={bookImport.importDuplicateAnyway}
        onFindInCatalog={bookImport.importedBook && !bookImport.importedBook.catalogId && !bookImport.restored ? () => {
          const book = bookImport.importedBook!;
          bookImport.dismiss();
          router.push({ pathname: "/catalog", params: { link: book.id, q: readableBookTitle(book) } } as never);
        } : undefined}
        onOpenBook={() => {
          const bookId = bookImport.importedBook?.id;
          bookImport.dismiss();
          if (bookId) router.push({ pathname: "/reader/[bookId]", params: { bookId } });
        }}
      />
    </View>
  );
}

/** Título de um grupo; tocar recolhe ou mostra os livros dele. */
const GroupHeader = memo(function GroupHeader({ group, collapsed, onToggle }: { group: BookGroup; collapsed: boolean; onToggle(key: string): void }) {
  const { palette } = useAppTheme();
  const count = `${group.books.length} ${group.books.length === 1 ? "livro" : "livros"}`;
  return (
    <Pressable accessibilityRole="button" aria-expanded={!collapsed} accessibilityState={{ expanded: !collapsed }} accessibilityLabel={`${group.title}, ${count}`} onPress={() => onToggle(group.key)}
      android_ripple={{ color: palette.surfaceSecondary }} style={[styles.groupHeader, { borderBottomColor: palette.separator }]}>
      <AppText variant="heading" numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>{group.title}</AppText>
      <AppText variant="caption" tone="secondary">{count}</AppText>
      <Ionicons name={collapsed ? "chevron-down" : "chevron-up"} size={18} color={palette.secondaryText} />
    </Pressable>
  );
});

interface LibraryBookCellProps {
  hideCounts: boolean;
  item: LibraryBook;
  record: BookOrganization | undefined;
  selecting: boolean;
  selected: boolean;
  layout: "grid" | "list";
  cellWidth: number;
  palette: ReturnType<typeof useAppTheme>["palette"];
  themeMode: ReturnType<typeof useAppTheme>["resolvedTheme"];
  organizationDisabled: boolean;
  onOpen(item: LibraryBook): void;
  onToggle(id: string): void;
  onOrganize(item: LibraryBook, card: Book): void;
  /** Só no PC: clique com Ctrl/Shift e painel de detalhes. */
  onPointerPress?(item: LibraryBook, keys: PointerKeys): void;
  focused?: boolean;
}

/**
 * Uma célula da grade/lista. Memoizada: digitar na busca, abrir menus ou marcar um livro não redesenha os demais cartões
 * (com 1000 livros, cada mudança redesenhava todos os ~72 cartões montados). Só recebe dados do próprio livro e callbacks estáveis.
 */
const LibraryBookCell = memo(function LibraryBookCell({ hideCounts, item, record, selecting, selected, layout, cellWidth, palette, themeMode, organizationDisabled, onOpen, onToggle, onOrganize, onPointerPress, focused }: LibraryBookCellProps) {
  const cardBook = useMemo(() => toCardBook(item, record), [item, record]);
  const manual = isRecordBook(item) && !hideCounts ? manualProgressLabel(record?.manualProgress, item.recordFormat) : null;
  const open = useCallback(() => onOpen(item), [item, onOpen]);
  const toggle = useCallback(() => onToggle(item.id), [item.id, onToggle]);
  const pointer = useMemo(() => onPointerPress ? (_book: Book, keys: PointerKeys) => onPointerPress(item, keys) : undefined, [item, onPointerPress]);
  return (
    <View style={{ width: cellWidth, minWidth: 0, gap: space.xs, marginBottom: space.lg }}>
      {selecting ? <SharedBookCard layout={layout} book={cardBook} themeMode={themeMode} colors={palette} selection={selected} onPress={toggle} onPointerPress={pointer} showProgress={!hideCounts} /> : <>
        <SharedBookCard layout={layout} book={cardBook} themeMode={themeMode} colors={palette} onPress={open} onPointerPress={pointer} focused={focused} showProgress={!hideCounts} />
        {/* Uma linha só: situação de leitura · disponibilidade, e o menu "⋯" com abrir, organizar e remover. */}
        <BookCloudControls book={item} title={cardBook.title} organizeDisabled={organizationDisabled} onOpen={open} onOrganize={() => onOrganize(item, cardBook)}
          status={`${record?.favorite ? "★ · " : ""}${record?.wantToRead ? "Quero ler · " : ""}${readingStatusLabels[inferredReadingStatus(item, record)]}${manual ? ` · ${manual}` : ""}${record?.series ? ` · ${record.series}${record.volume ? ` ${record.volume}` : ""}` : ""}`} />
      </>}
    </View>
  );
});

const SANE_DATE = Date.UTC(2000, 0, 1);

function isBookFile(file: File): boolean {
  return isBookFileName(file.name) || file.type === "application/pdf" || file.type === "application/epub+zip";
}

/** Linhas do painel do PC: só o que o livro tem. Porcentagem some com "Ocultar porcentagem e páginas". */
export function desktopBookDetails(book: LibraryBook, record: BookOrganization | undefined, hideCounts: boolean): Array<{ label: string; value: string }> {
  const details: Array<{ label: string; value: string }> = [];
  const card = toCardBook(book, record);
  details.push({ label: "Formato", value: (card.formatLabel ?? card.format).toUpperCase() });
  const marks = [record?.favorite ? "Favorito" : null, record?.wantToRead ? "Quero ler" : null].filter(Boolean).join(" · ");
  details.push({ label: "Situação", value: readingStatusLabels[inferredReadingStatus(book, record)] + (marks ? ` · ${marks}` : "") });
  if (!hideCounts) {
    const manual = isRecordBook(book) ? manualProgressLabel(record?.manualProgress, book.recordFormat) : null;
    const percent = Math.round(Math.max(0, Math.min(1, book.progress)) * 100);
    if (manual) details.push({ label: "Progresso", value: manual }); else if (!isRecordBook(book) && percent > 0) details.push({ label: "Progresso", value: `${percent}%` });
  }
  if (record?.series) details.push({ label: "Série", value: record.volume ? `${record.series} ${record.volume}` : record.series });
  if (record?.collections.length) details.push({ label: "Coleções", value: record.collections.join(", ") });
  if (!isRecordBook(book) && book.fileSize > 0) details.push({ label: "Tamanho", value: formatBytes(book.fileSize) });
  // Data só quando é uma data de verdade (o Aldus não existia antes de 2000): registro sem data não vira "31/12/1969".
  if (book.addedDate >= SANE_DATE) details.push({ label: "Adicionado em", value: new Date(book.addedDate).toLocaleDateString("pt-BR") });
  const last = book.lastReadAt ?? book.lastOpenedDate;
  if (last && last >= SANE_DATE) details.push({ label: "Última leitura", value: new Date(last).toLocaleDateString("pt-BR") });
  return details;
}

function toCardBook(book: LibraryBook, record?: BookOrganization): Book {
  const mockBook = catalogBookFor(book), hasOrganization = Boolean(record);
  return {
    id: book.id,
    title: hasOrganization ? book.title : mockBook?.title ?? book.title,
    author: hasOrganization ? book.author : mockBook?.author ?? book.author,
    format: book.mimeType === "application/pdf" ? "pdf" : "epub",
    ...(isRecordBook(book) ? { formatLabel: RECORD_FORMAT_LABELS[book.recordFormat ?? "physical"] } : {}),
    coverUri: hasOrganization ? book.coverImagePath ?? mockBook?.coverUri : mockBook?.coverUri ?? book.coverImagePath ?? undefined,
    fileUri: book.filePath,
    // Livro sem arquivo: só o progresso que a pessoa informou (sem total, nenhum).
    progress: libraryBookProgress(book, record),
  };
}


const styles = StyleSheet.create({
  screen: { flex: 1, width: "100%" },
  desktopRow: { flexDirection: "row" },
  column: { flex: 1, minWidth: 0 },
  dropOverlay: { position: "absolute", top: 16, right: 16, bottom: 16, left: 16, borderWidth: 2, borderStyle: "dashed", borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 8, opacity: 0.94 },
  frame: { width: "100%", flex: 1 },
  headerBlock: { gap: space.md, marginBottom: space.lg },
  toolbar: { flexDirection: "row", alignItems: "center", gap: space.xs, marginLeft: -space.sm },
  toolbarShrink: { flexShrink: 1, minWidth: 0 },
  toolbarSpacer: { flexGrow: 1 },
  panel: { gap: space.md },
  confirm: { gap: space.sm, padding: space.md, borderRadius: radius.lg },
  groupHeader: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, marginBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  groupRow: { flexDirection: "row" },
  panelActions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  selectionBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, padding: space.sm, paddingLeft: space.lg, borderRadius: radius.lg },
  inlineError: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  continueReading: { flexDirection: "row", alignItems: "center", gap: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, },
  continueIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  shelf: { gap: space.sm, marginTop: space.xs },
  shelfHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  shelfRow: { gap: space.md, paddingRight: space.lg },
  shelfTrack: { height: 3, borderRadius: 2, overflow: "hidden", marginTop: space.xs },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 36 },
  loading: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, paddingVertical: space.section },
  list: { paddingBottom: space.xxxl },
  gridRow: { justifyContent: "flex-start", gap: space.md },
});
