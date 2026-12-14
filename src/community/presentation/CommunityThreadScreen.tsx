import { useCallback, useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { View } from "react-native";
import { messageLimitNotice, publicLabel, type CommunityClubsGateway, type PublicName, type ThreadDetail } from "../domain/clubs";
import { HIDDEN_TITLE, postDate } from "../domain/reading";
import { SpoilerSwitch } from "./CommunityForumsScreen";
import { useCommunity, useCommunityFocus, useCommunityLoad } from "./CommunityProvider";
import { Action, Card, CommunityGate, CommunityPage, Copy, Dialog, Field, Notice } from "./components";
import { SafetyMenu, socialMessage, type SafetyMenuProps } from "./SafetyMenu";

const PARENT = "/community/forums";

/** Um tópico do fórum: título e textos com spoiler ocultos até o toque, data em tudo e o menu de segurança em cada mensagem. */
export function CommunityThreadScreen() {
  useCommunityFocus();
  const { id: raw } = useLocalSearchParams<{ id: string }>();
  const threadId = typeof raw === "string" ? raw : "";
  const { social } = useCommunity();
  const [state, setState] = useState<{ gateway: CommunityClubsGateway; threadId: string; detail: ThreadDetail } | null>(null);
  const [failure, setFailure] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set()), [replying, setReplying] = useState(false), [draft, setDraft] = useState(emptyReply);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    setFailure(null);
    if (!social) return;
    try { const detail = await social.threadDetail(threadId); if (run.current === current) setState({ gateway: social, threadId, detail }); }
    catch (error) { if (run.current === current) { setState(null); setFailure(socialMessage(error)); } }
  }, [social, threadId]);
  useEffect(() => { setNotice(null); setRevealed(new Set()); setReplying(false); setDraft(emptyReply); }, [social, threadId]);
  useCommunityLoad(load);

  const detail = state?.gateway === social && state.threadId === threadId ? state.detail : null;
  const here = `/community/thread/${threadId}`, thread = detail?.thread;
  const hidden = (id: string, spoiler: boolean) => spoiler && !revealed.has(id);
  const reveal = (id: string) => setRevealed(previous => new Set(previous).add(id));
  const done = (message: string) => { setNotice(message); void load(); };
  const message = (item: { id: string; body: string; containsSpoilers: boolean; createdAt: number; author: PublicName; mine: boolean }, content: SafetyMenuProps["content"], block: () => Promise<void>) => <>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}><Copy>{publicLabel(item.author)}</Copy><Copy secondary>{postDate(item.createdAt)}</Copy></View>
      <SafetyMenu author={item.author} mine={item.mine} from={here} content={content} onDone={done} block={block} />
    </View>
    {hidden(item.id, item.containsSpoilers) ? <Action label="Contém spoiler · mostrar" icon="eye-outline" onPress={() => reveal(item.id)} /> : <Copy>{item.body}</Copy>}
  </>;

  const limited = messageLimitNotice(detail?.posts.length ?? 0);
  return <CommunityPage title={!thread ? "Tópico" : hidden(thread.id, thread.containsSpoilers) ? HIDDEN_TITLE : thread.title} parent={PARENT}
    footer={detail ? <Action label={draft.body.trim() ? "Continuar resposta" : "Responder"} icon="chatbubble-outline" variant="primary" onPress={() => setReplying(true)} /> : undefined}><CommunityGate>
    <Notice text={notice} />
    {failure ? <Card title="Tópico indisponível"><Notice text={failure} /><Action label="Tentar novamente" onPress={() => void load()} /></Card>
      : !detail || !thread ? <Copy secondary>Consultando…</Copy> : <>
        <Card>{message(thread, { name: "tópico", article: "o", report: (reason, text) => social!.reportContent("thread", threadId, reason, text),
          ...(thread.mine ? { remove: { text: "O tópico deixa de aparecer, junto com as respostas. Não dá para desfazer.", run: async () => { await social!.removeThread(threadId); router.dismissTo(PARENT as Href); } } } : {}) },
        // Depois do bloqueio o tópico deixa de existir para esta conta.
        async () => { await social!.block(thread.author.userId); router.dismissTo(PARENT as Href); })}</Card>
        {limited ? <Copy secondary>{limited}</Copy> : null}
        {detail.posts.map(post => <Card key={post.id}>{message(post, { name: "resposta", article: "a", report: (reason, text) => social!.reportContent("post", post.id, reason, text),
          ...(post.mine || thread.mine ? { remove: { text: "A resposta deixa de aparecer para todos. Não dá para desfazer.", run: async () => { await social!.removePost(post.id); done("Resposta removida."); } } } : {}) },
        () => social!.block(post.author.userId))}</Card>)}
        {!detail.posts.length ? <Copy secondary>Ninguém respondeu ainda.</Copy> : null}
      </>}
    {replying && social && detail ? <Reply draft={draft} onDraft={setDraft} onClose={() => setReplying(false)} onSend={async () => {
      await social.addPost(threadId, draft.body, draft.spoilers); setDraft(emptyReply); setReplying(false); done("Resposta publicada.");
    }} /> : null}
  </CommunityGate></CommunityPage>;
}

interface ReplyDraft { body: string; spoilers: boolean }
const emptyReply: ReplyDraft = { body: "", spoilers: true };

function Reply({ draft, onDraft, onSend, onClose }: { draft: ReplyDraft; onDraft(value: ReplyDraft): void; onSend(): Promise<void>; onClose(): void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true); setError(null);
    try { await onSend(); } catch (failure) { setError(socialMessage(failure)); setBusy(false); }
  };
  return <Dialog title="Responder" busy={busy} error={error} onClose={onClose} actions={<Action label={busy ? "Publicando…" : "Publicar resposta"} variant="primary" disabled={busy || !draft.body.trim()} onPress={() => void send()} />}>
    <Field label="Sua resposta" value={draft.body} onChange={body => onDraft({ ...draft, body })} busy={busy} multiline maxLength={4000} />
    <SpoilerSwitch value={draft.spoilers} busy={busy} onChange={spoilers => onDraft({ ...draft, spoilers })} detail="Oculta a resposta até a pessoa tocar." />
  </Dialog>;
}
