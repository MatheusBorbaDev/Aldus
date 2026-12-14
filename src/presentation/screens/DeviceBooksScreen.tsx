import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, BackHandler, FlatList, Pressable, StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, EmptyState, IconButton, ListGroup, ListRow, Screen, ScreenHeader, space } from "@/src/ui";
import { libraryAccountScope } from "@/src/data/library/LibraryAccountScope";
import type { DeviceImportResult, DeviceScan } from "@/src/data/imports/DeviceBooksService";
import { isBookFileName, PICKER_MIME_TYPES, stripBookExtension, SUPPORTED_FORMATS_TEXT } from "@/src/domain/import/bookFormats";
import { DeviceCandidate, DeviceFile, DeviceFileStatus, DeviceFolder } from "@/src/domain/import/deviceBooks";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { appDependencies } from "@/src/presentation/services/dependencies";
import { useLibraryStore } from "@/src/presentation/stores/libraryStore";
import { failureMessage } from "@/src/domain/errors/failure";

const STATUS: Record<Exclude<DeviceFileStatus, "new">, string> = { library: "Já na Biblioteca", removed: "Removido da Biblioteca", ignored: "Oculto por você" };
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Livros do aparelho (30/11/2026): a pessoa escolhe pastas no seletor do Android (só leitura, sem permissão ampla) e marca o que quer
 * importar. Nada começa marcado: uma pasta pode ter contas e documentos, e o que entra na Biblioteca vai para a nuvem privada da conta.
 */
export function DeviceBooksScreen() {
  const generation = useSyncExternalStore(listener => libraryAccountScope.subscribe(listener), () => libraryAccountScope.generation, () => 0);
  if (!appDependencies.deviceBooks.available) {
    return (
      <Screen header={<ScreenHeader title="Livros do aparelho" back />}>
        <EmptyState icon="phone-portrait-outline" title="Disponível no app para Android" description="Aqui, use Importar arquivo, no botão + da Biblioteca.">
          <Button label="Ir para a Biblioteca" variant="primary" onPress={() => router.replace("/library" as never)} />
        </EmptyState>
      </Screen>
    );
  }
  return <DeviceBooksContent key={generation} />;
}

function DeviceBooksContent() {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const service = appDependencies.deviceBooks;
  const [folders, setFolders] = useState<DeviceFolder[]>([]);
  const [scan, setScan] = useState<DeviceScan | null>(null);
  const [picked, setPicked] = useState<DeviceCandidate[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<"searching" | "importing" | "saving" | null>("searching");
  const [progress, setProgress] = useState<{ index: number; total: number; name: string } | null>(null);
  const [results, setResults] = useState<DeviceImportResult[] | null>(null);
  const [stopped, setStopped] = useState(false);
  const [removing, setRemoving] = useState<DeviceFolder | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const importing = busy === "importing";

  /** Uma operação por vez; sair da tela ou trocar de conta interrompe. */
  const run = useCallback(async (kind: "searching" | "importing" | "saving", job: (signal: AbortSignal) => Promise<void>) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(kind); setError(null); setNotice(null);
    try {
      await job(current.signal);
    } catch (failure) {
      if (live.current && !current.signal.aborted) setError(failureMessage(failure, "Não foi possível concluir. Tente de novo."));
    } finally {
      if (live.current && controller.current === current) { controller.current = null; setBusy(null); setProgress(null); }
    }
  }, []);

  const search = useCallback(async (signal: AbortSignal, files?: DeviceFile[]) => {
    const known = await service.listFolders();
    if (live.current && !signal.aborted) setFolders(known);
    const found = await service.scan(signal);
    const again = files?.length ? await service.recognize(files, signal) : undefined;
    if (!live.current || signal.aborted) return;
    setScan(found);
    if (again) setPicked(again);
    setChosen(new Set());
  }, [service]);

  useEffect(() => {
    live.current = true;
    void run("searching", signal => search(signal));
    return () => { live.current = false; controller.current?.abort(); };
  }, [run, search]);
  useEffect(() => {
    if (!importing) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setNotice("Para sair, primeiro toque em Parar."); return true; });
    return () => subscription.remove();
  }, [importing]);

  const all = useMemo(() => {
    const uris = new Set(picked.map(file => file.uri));
    return [...picked, ...(scan?.files ?? []).filter(file => !uris.has(file.uri))];
  }, [scan, picked]);
  const fresh = useMemo(() => all.filter(file => file.status === "new"), [all]);
  const hidden = all.length - fresh.length;
  const visible = showAll ? all : fresh;
  const selected = useMemo(() => visible.filter(file => file.status !== "library" && chosen.has(file.uri)), [visible, chosen]);

  const addFolder = () => run("searching", async signal => {
    if (!await service.addFolder()) return;
    setResults(null);
    await search(signal, picked);
  });
  const chooseFiles = () => run("searching", async signal => {
    const result = await DocumentPicker.getDocumentAsync({ type: [...PICKER_MIME_TYPES], multiple: true, copyToCacheDirectory: false });
    if (result.canceled) return;
    const books = result.assets.filter(asset => isBookFileName(asset.name));
    const files = await service.recognize(books.map(asset => ({ uri: asset.uri, name: asset.name, path: "Arquivos escolhidos", size: asset.size ?? 0, modified: asset.lastModified > 0 ? Math.round(asset.lastModified) : 0 })), signal);
    if (!live.current || signal.aborted) return;
    const uris = new Set(files.map(file => file.uri));
    setResults(null);
    setPicked(current => [...files, ...current.filter(file => !uris.has(file.uri))]);
    // Estes a pessoa acabou de escolher um a um; os de uma pasta nunca começam marcados.
    setChosen(current => new Set([...current, ...files.filter(file => file.status !== "library").map(file => file.uri)]));
    if (files.some(file => file.status !== "new")) setShowAll(true);
    if (books.length < result.assets.length) setNotice(`${plural(result.assets.length - books.length, "arquivo não é", "arquivos não são")} de um formato aceito: ${SUPPORTED_FORMATS_TEXT}.`);
  });
  const removeFolder = (folder: DeviceFolder) => run("saving", async signal => {
    setRemoving(null);
    await service.removeFolder(folder.uri);
    await search(signal, picked);
  });
  const hide = () => run("saving", async signal => {
    await service.ignore(selected);
    await search(signal, picked);
  });
  const importSelected = () => run("importing", async signal => {
    const done: DeviceImportResult[] = [], files = selected;
    setResults(null); setStopped(false);
    try {
      await service.import(files, {
        signal,
        onStart: (index, file) => { if (live.current) setProgress({ index: index + 1, total: files.length, name: file.name }); },
        onResult: result => { done.push(result); },
      });
    } finally {
      // Também ao parar ou falhar: mostra e atualiza o que já entrou.
      if (done.length) void useLibraryStore.getState().refresh().catch(() => undefined);
      if (live.current) { setResults(done); setStopped(signal.aborted); }
    }
    if (live.current) setBusy("searching");
    await search(signal, picked);
  });
  const stop = () => {
    controller.current?.abort();
    void run("searching", signal => search(signal, picked));
  };
  const toggle = useCallback((uri: string) => setChosen(current => {
    const next = new Set(current);
    if (next.has(uri)) next.delete(uri); else next.add(uri);
    return next;
  }), []);

  const header = (
    <View style={styles.head}>
      <AppText variant="body">Escolha as pastas onde você guarda livros. O Aldus recebe acesso só de leitura a elas e mostra o que pode ser importado: {SUPPORTED_FORMATS_TEXT}.</AppText>
      <View style={styles.actions}>
        <Button label="Escolher pasta" icon="folder-open-outline" variant="primary" disabled={!!busy} onPress={() => void addFolder()} />
        <Button label="Escolher vários arquivos" icon="documents-outline" disabled={!!busy} onPress={() => void chooseFiles()} />
      </View>
      <AppText variant="caption" tone="secondary">O Android 11 ou mais novo não deixa escolher a pasta Download inteira. Para os livros de lá, use Escolher vários arquivos.</AppText>
      <AppText variant="caption" tone="secondary">Nada é importado sem você marcar. A lista de pastas fica só neste aparelho; os livros importados vão para a sua Biblioteca e a nuvem privada da sua conta.</AppText>
      {folders.length ? (
        <ListGroup title="Suas pastas">
          {folders.map(folder => {
            const lost = scan?.unavailable.includes(folder.uri);
            return (
              <ListRow key={folder.uri} title={folder.name} icon={lost ? "alert-circle-outline" : "folder-outline"}
                description={lost ? "Sem acesso. A pasta pode ter sido movida ou apagada. Escolha-a de novo ou remova-a." : undefined}
                trailing={<IconButton icon="close" label={`Remover a pasta ${folder.name}`} disabled={!!busy} onPress={() => setRemoving(folder)} />} />
            );
          })}
        </ListGroup>
      ) : null}
      {removing ? (
        <View style={[styles.box, { backgroundColor: palette.surfaceSecondary }]}>
          <AppText variant="label" accessibilityRole="alert">Remover “{removing.name}”?</AppText>
          <AppText variant="bodySmall" tone="secondary">Os arquivos continuam no aparelho, e os livros importados, na Biblioteca.</AppText>
          <View style={styles.actions}>
            <Button label="Remover pasta" disabled={!!busy} onPress={() => void removeFolder(removing)} />
            <Button label="Cancelar" variant="ghost" onPress={() => setRemoving(null)} />
          </View>
        </View>
      ) : null}
      {folders.length ? <Button label="Procurar livros novos" icon="refresh" disabled={!!busy} onPress={() => { setResults(null); void run("searching", signal => search(signal, picked)); }} /> : null}
      {results ? <ImportSummary results={results} stopped={stopped} background={palette.surfaceSecondary} /> : null}
      {scan?.truncated ? <AppText variant="bodySmall" tone="secondary">Há arquivos ou subpastas demais, e a lista está incompleta. Escolha uma pasta menor.</AppText> : null}
      {scan?.unreadable ? <AppText variant="bodySmall" tone="secondary">O Android não deixou ler {plural(scan.unreadable, "subpasta", "subpastas")}.</AppText> : null}
      {all.length ? (
        <View style={styles.actions}>
          <AppText variant="heading" accessibilityRole="header" style={styles.grow}>{plural(fresh.length, "livro novo", "livros novos")}</AppText>
          {fresh.length && !importing ? <Button label={selected.length ? "Desmarcar todos" : "Marcar todos"} variant="ghost" disabled={!!busy} onPress={() => setChosen(selected.length ? new Set() : new Set(fresh.map(file => file.uri)))} /> : null}
        </View>
      ) : null}
      {hidden ? <Button label={showAll ? "Mostrar só os novos" : `Mostrar também ${plural(hidden, "já conhecido", "já conhecidos")}`} variant="ghost" onPress={() => setShowAll(!showAll)} /> : null}
    </View>
  );

  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <Screen scroll={false} header={<ScreenHeader title="Livros do aparelho" back={!importing} />}>
          <FlatList
            testID="device-book-list"
            data={visible}
            keyExtractor={file => file.uri}
            extraData={chosen}
            initialNumToRender={15}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={header}
            renderItem={({ item }) => <FileRow file={item} checked={chosen.has(item.uri)} disabled={!!busy} onToggle={toggle} />}
            ListEmptyComponent={busy ? null : (
              <AppText variant="body" tone="secondary" style={styles.empty}>
                {folders.length || all.length ? "Nenhum livro novo." : "Escolha uma pasta ou os arquivos para começar."}
              </AppText>
            )}
            contentContainerStyle={styles.list}
          />
        </Screen>
      </View>
      {busy || selected.length || error || notice ? (
        <View style={[styles.footer, { backgroundColor: palette.panel, borderTopColor: palette.separator, paddingBottom: Math.max(insets.bottom, space.md) }]}>
          <View style={styles.footerInner}>
            {error ? <AppText variant="bodySmall" tone="danger" accessibilityRole="alert">{error}</AppText> : null}
            {notice ? <AppText variant="bodySmall" accessibilityLiveRegion="polite">{notice}</AppText> : null}
            {busy ? (
              <View style={styles.actions} accessibilityLiveRegion="polite">
                <ActivityIndicator color={palette.accent} />
                <AppText variant="bodySmall" numberOfLines={2} style={styles.grow}>
                  {importing ? progress ? `Importando ${progress.index} de ${progress.total}: ${progress.name}` : "Preparando…" : busy === "searching" ? "Procurando livros…" : "Salvando…"}
                </AppText>
                {importing ? <Button label="Parar" variant="ghost" onPress={stop} /> : null}
              </View>
            ) : selected.length ? (
              <View style={styles.actions}>
                <Button label={`Importar ${plural(selected.length, "livro", "livros")}`} variant="primary" onPress={() => void importSelected()} />
                <Button label="Não mostrar mais" variant="ghost" accessibilityLabel={`Não mostrar mais ${plural(selected.length, "arquivo marcado", "arquivos marcados")}`} onPress={() => void hide()} />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function FileRow({ file, checked, disabled, onToggle }: { file: DeviceCandidate; checked: boolean; disabled: boolean; onToggle(uri: string): void }) {
  const { palette } = useAppTheme();
  const inLibrary = file.status === "library";
  const off = disabled || inLibrary;
  const title = stripBookExtension(file.name) || file.name;
  const details = [file.name.slice(title.length + 1).toUpperCase(), file.size ? formatBytes(file.size) : null, file.path].filter(Boolean).join(" · ");
  const status = file.status === "new" ? null : STATUS[file.status];
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={checked && !inLibrary} accessibilityState={{ checked: checked && !inLibrary, disabled: off }} accessibilityLabel={[title, details, status].filter(Boolean).join(", ")}
      disabled={off} onPress={() => onToggle(file.uri)} style={[styles.row, { borderBottomColor: palette.separator }]}>
      <Ionicons name={inLibrary ? "checkmark-circle-outline" : checked ? "checkbox" : "square-outline"} size={24} color={checked && !inLibrary ? palette.accent : palette.secondaryText} />
      <View style={styles.rowText}>
        <AppText variant="label" numberOfLines={2}>{title}</AppText>
        <AppText variant="caption" tone="secondary" numberOfLines={2}>{details}</AppText>
        {status ? <AppText variant="caption" tone="accent">{status}</AppText> : null}
      </View>
    </Pressable>
  );
}

function ImportSummary({ results, stopped, background }: { results: DeviceImportResult[]; stopped: boolean; background: string }) {
  const of = (...outcomes: DeviceImportResult["outcome"][]) => results.filter(result => outcomes.includes(result.outcome));
  const imported = of("imported").length, restored = of("restored").length, repeated = of("duplicate").length, failed = of("error");
  const lines = [
    imported ? plural(imported, "livro importado.", "livros importados.") : null,
    restored ? plural(restored, "livro voltou para a sua conta, com o progresso e as anotações.", "livros voltaram para a sua conta, com o progresso e as anotações.") : null,
    repeated ? plural(repeated, "já estava na Biblioteca e não foi repetido.", "já estavam na Biblioteca e não foram repetidos.") : null,
    failed.length ? plural(failed.length, "não entrou:", "não entraram:") : null,
  ].filter(Boolean);
  return (
    <View style={[styles.box, { backgroundColor: background }]} accessibilityLiveRegion="polite">
      <AppText variant="label">{stopped ? "Importação interrompida" : "Importação concluída"}</AppText>
      {lines.length ? lines.map(line => <AppText key={line} variant="bodySmall">{line}</AppText>) : <AppText variant="bodySmall">Nenhum livro foi importado.</AppText>}
      {failed.slice(0, 20).map(result => <AppText key={result.file.uri} variant="caption" tone="danger">{result.file.name}: {result.message}</AppText>)}
      {failed.length > 20 ? <AppText variant="caption" tone="secondary">E mais {failed.length - 20}. Eles continuam na lista de novos.</AppText> : null}
      {imported + restored ? <Button label="Ir para a Biblioteca" variant="ghost" onPress={() => router.replace("/library" as never)} /> : null}
    </View>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  head: { gap: space.md, paddingVertical: space.md },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  box: { borderRadius: 12, padding: space.md, gap: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  list: { paddingBottom: space.xxxl },
  empty: { paddingVertical: space.xl },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, paddingHorizontal: space.lg },
  footerInner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: space.sm },
});
