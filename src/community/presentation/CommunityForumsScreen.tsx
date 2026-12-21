import { useCallback, useEffect, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import { Switch, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { publicLabel, type CommunityClubsGateway, type ThreadSummary } from "../domain/clubs";
import { HIDDEN_TITLE, postDate } from "../domain/reading";
import { useCommunity, useCommunityFocus, useCommunityLoad } from "./CommunityProvider";
import { Action, CommunityGate, CommunityPage, Copy, Dialog, Field, Notice, Row } from "./components";
import { socialMessage } from "./SafetyMenu";

const threadHref = (id: string) => `/community/thread/${id}` as Href;

/** Fóruns (redesign de 30/11/2026): a lista primeiro, por data, sem respostas contadas nem popularidade. Título com spoiler fica oculto. */
export function CommunityForumsScreen() {
  useCommunityFocus();
  const { social } = useCommunity();
  const [threads, setThreads] = useState<{ gateway: CommunityClubsGateway; search: string; list: ThreadSummary[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [query, setQuery] = useState(""), [search, setSearch] = useState(""), [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [writing, setWriting] = useState(false), [draft, setDraft] = useState(emptyDraft);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    setFailure(null);
    if (!social) return;
    try { const list = await social.listThreads(search); if (run.current === current) setThreads({ gateway: social, search, list }); }
    catch (error) { if (run.current === current) setFailure(socialMessage(error)); }
  }, [social, search]);
  useEffect(() => { setWriting(false); setDraft(emptyDraft); setRevealed(new Set()); }, [social]);
  useCommunityLoad(load);
  const list = threads?.gateway === social && threads.search === search ? threads.list : null;
  // Tocar em Buscar com o mesmo texto procura de novo.
  const find = () => { if (query === search) void load(); else setSearch(query); };

  return <CommunityPage title="Comunidade" section="forums" footer={social ? <Action label={draft.title.trim() || draft.body.trim() ? "Continuar tópico" : "Novo tópico"} icon="add" variant="primary" onPress={() => setWriting(true)} /> : undefined}><CommunityGate>
    <Field label="Buscar pelo título" value={query} onChange={setQuery} busy={false} maxLength={80} onSubmit={find} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Action label="Buscar" icon="search" onPress={find} />
      {search ? <Action label="Limpar busca" variant="ghost" onPress={() => { setQuery(""); setSearch(""); }} /> : null}
    </View>
    {failure ? <><Notice text={failure} /><Action label="Tentar novamente" onPress={() => void load()} /></>
      : list === null ? <Copy secondary>Consultando…</Copy>
      : list.length === 0 ? <Copy>{search.trim() ? "Nenhum tópico com esse título." : "Ainda não há tópicos. Que tal começar um?"}</Copy>
      : list.map(thread => {
        const hidden = thread.containsSpoilers && !revealed.has(thread.id), detail = `${publicLabel(thread.author)} · ${postDate(thread.createdAt)}`;
        return <View key={thread.id} style={{ gap: 4 }}>
          <Row title={hidden ? HIDDEN_TITLE : thread.title} detail={thread.containsSpoilers && !hidden ? `Contém spoiler · ${detail}` : detail} onPress={() => router.push(threadHref(thread.id))} />
          {hidden ? <Action label="Mostrar título" variant="ghost" onPress={() => setRevealed(previous => new Set(previous).add(thread.id))} /> : null}
        </View>;
      })}
    {writing && social ? <NewThread gateway={social} draft={draft} onDraft={setDraft} onClose={() => setWriting(false)}
      onCreated={id => { setWriting(false); setDraft(emptyDraft); router.push(threadHref(id)); }} /> : null}
  </CommunityGate></CommunityPage>;
}

interface Draft { title: string; body: string; spoilers: boolean }
/** A opção de spoiler começa ligada: esquecer de marcar não estraga a leitura de ninguém. */
const emptyDraft: Draft = { title: "", body: "", spoilers: true };

function NewThread({ gateway, draft, onDraft, onCreated, onClose }: { gateway: CommunityClubsGateway; draft: Draft; onDraft(value: Draft): void; onCreated(id: string): void; onClose(): void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const send = async () => {
    setBusy(true); setError(null);
    try { const id = await gateway.createThread(draft.title, draft.body, draft.spoilers); if (live.current) onCreated(id); }
    catch (failure) { if (live.current) { setError(socialMessage(failure)); setBusy(false); } }
  };
  return <Dialog title="Novo tópico" busy={busy} error={error} onClose={onClose}
    actions={<Action label={busy ? "Publicando…" : "Publicar tópico"} variant="primary" disabled={busy || draft.title.trim().length < 3 || !draft.body.trim()} onPress={() => void send()} />}>
    <Field label="Título" value={draft.title} onChange={title => onDraft({ ...draft, title })} busy={busy} maxLength={140} />
    <Field label="Texto" value={draft.body} onChange={body => onDraft({ ...draft, body })} busy={busy} multiline maxLength={4000} />
    <SpoilerSwitch value={draft.spoilers} busy={busy} onChange={spoilers => onDraft({ ...draft, spoilers })} detail="Oculta o título e o texto até a pessoa tocar." />
    <Copy secondary>Todas as contas do Aldus podem ler os fóruns.</Copy>
  </Dialog>;
}

export function SpoilerSwitch({ value, busy, detail, onChange }: { value: boolean; busy: boolean; detail: string; onChange(value: boolean): void }) {
  const { palette } = useAppTheme();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}>
    <View style={{ flex: 1, minWidth: 0 }}><Text style={{ ...typography.body, color: palette.text, fontWeight: "600" }}>Contém spoiler</Text><Copy secondary>{detail}</Copy></View>
    <Switch accessibilityLabel="Contém spoiler" value={value} disabled={busy} onValueChange={onChange} />
  </View>;
}
