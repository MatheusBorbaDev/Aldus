import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Pressable, Switch, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { copyInvite, shareInvite } from "../adapters/invite";
import { CLUB_DRM_NOTICE, messageLimitNotice, parseMilestoneLines, publicLabel, type ClubComment, type ClubDetail, type CommunityClubsGateway } from "../domain/clubs";
import { milestoneChange, milestoneName, postDate, readableMilestones } from "../domain/reading";
import { COMMUNITY_CLUB_EDIT_ENABLED, COMMUNITY_MODERATION_ENABLED, COMMUNITY_READING_TOGETHER_ENABLED } from "../domain/serverFeatures";
import { ClubBookFields, ClubPartsFields, readyBook } from "./ClubFields";
import { HeroAction } from "./CommunityClubsScreen";
import { useCommunity, useCommunityFocus, useCommunityLoad } from "./CommunityProvider";
import { Action, Card, Choice, CommunityGate, CommunityPage, Copy, Dialog, Field, Notice, styles, Tabs } from "./components";
import { ConfirmDialog, ReportDialog, SafetyMenu, socialMessage } from "./SafetyMenu";
import { failureMessage } from "@/src/domain/errors/failure";

type Area = "talk" | "members" | "about";
const AREAS: Array<{ id: Area; label: string }> = [{ id: "talk", label: "Conversa" }, { id: "members", label: "Membros" }, { id: "about", label: "Sobre" }];

/**
 * Um clube (redesign de 30/11/2026): o livro e o trecho atual no topo; depois Conversa, Membros e Sobre. A conversa começa no trecho
 * atual, e o servidor só envia o que vem até ele. A lista de membros só mostra o trecho de quem permitiu (leitura em conjunto).
 */
export function CommunityClubScreen() {
  useCommunityFocus();
  const { id: raw } = useLocalSearchParams<{ id: string }>();
  const clubId = typeof raw === "string" ? raw : "";
  const { social, view } = useCommunity(), { palette } = useAppTheme();
  const myId = view?.state.profile?.userId ?? null;
  const [state, setState] = useState<{ gateway: CommunityClubsGateway; clubId: string; detail: ClubDetail; comments: ClubComment[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null);
  const [area, setArea] = useState<Area>("talk"), [closed, setClosed] = useState<Record<number, boolean>>({});
  const [dialog, setDialog] = useState<"milestone" | "comment" | "invite" | "leave" | "delete" | "report" | "edit" | { remove: string; username: string } | null>(null);
  // O rascunho fica na página: fechar a janela ou falhar o envio não apaga o que foi escrito.
  const [draft, setDraft] = useState({ text: "", milestone: 0 });
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    setFailure(null);
    if (!social) return;
    try {
      const [detail, comments] = await Promise.all([social.clubDetail(clubId), social.listClubComments(clubId)]);
      if (run.current === current) setState({ gateway: social, clubId, detail, comments });
    } catch (error) { if (run.current === current) setFailure(socialMessage(error)); }
  }, [social, clubId]);
  useEffect(() => { setNotice(null); setDialog(null); setArea("talk"); setClosed({}); setDraft({ text: "", milestone: 0 }); }, [social, clubId]);
  useCommunityLoad(load);

  const current = state?.gateway === social && state.clubId === clubId ? state : null;
  const detail = current?.detail, reached = detail?.me.reachedMilestone ?? 0, owner = detail?.me.role === "owner";
  const milestones = detail?.club.milestones ?? [], here = `/community/club/${clubId}`;
  // Quem cuida do clube pode sair quando há outra pessoa para assumir; o servidor confere de novo.
  const canLeave = !owner || (COMMUNITY_READING_TOGETHER_ENABLED && (detail?.members.length ?? 0) > 1);
  const close = () => setDialog(null);
  const done = (message: string) => { setNotice(message); void load(); };
  const invite = detail ? `Entre no clube "${detail.club.name}" no Aldus com o código ${detail.club.inviteCode}. ${CLUB_DRM_NOTICE}` : "";
  const sendInvite = async (work: (text: string) => Promise<boolean | void>, message: string | null) => {
    try { const result = await work(invite); setNotice(result === false ? null : message); }
    catch (error) { setNotice(failureMessage(error, "Não foi possível concluir. Tente de novo.")); }
  };

  const limited = messageLimitNotice(current?.comments.length ?? 0);
  return <CommunityPage title="Clube" footer={detail && area === "talk" && reached > 0
    ? <Action label={draft.text.trim() ? "Continuar comentário" : "Comentar"} icon="chatbubble-outline" variant="primary" onPress={() => { setDraft(value => ({ ...value, milestone: value.milestone >= 1 && value.milestone <= reached ? value.milestone : reached })); setDialog("comment"); }} /> : undefined}>
    <CommunityGate>
      {!detail ? failure ? <Card title="Clube indisponível"><Notice text={failure} /><Action label="Tentar novamente" onPress={() => void load()} /></Card> : <Copy secondary>Consultando…</Copy> : <>
        <View style={styles.hero}>
          <Text style={styles.heroText}>{detail.club.name}</Text>
          <Text accessibilityRole="header" style={styles.heroTitle}>{detail.club.bookTitle}</Text>
          <Text style={styles.heroStrong}>{reached ? `Você está em: ${milestoneName(milestones, reached, reached)}` : "Você ainda não começou"}</Text>
          <HeroAction label="Mudar meu trecho" onPress={() => setDialog("milestone")} />
        </View>
        <Tabs label="Partes do clube" value={area} items={AREAS} onChange={id => setArea(id)} />
        <Notice text={notice} />
        {failure ? <><Notice text={failure} /><Action label="Tentar novamente" onPress={() => void load()} /></> : null}

        {area === "talk" ? <>
          {reached === 0 ? <Copy>Quando você terminar o primeiro trecho, toque em Mudar meu trecho. A conversa dele aparece aqui.</Copy> : null}
          {limited ? <Copy secondary>{limited}</Copy> : null}
          {readableMilestones(reached).map(milestone => <Conversation key={milestone} title={milestones[milestone - 1]} open={!(closed[milestone] ?? milestone !== reached)}
            onToggle={() => setClosed(value => ({ ...value, [milestone]: !(value[milestone] ?? milestone !== reached) }))}>
            {current!.comments.filter(comment => comment.milestone === milestone).map(comment => <Card key={comment.id}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}><Copy>{publicLabel(comment.author)}</Copy><Copy secondary>{postDate(comment.createdAt)}</Copy></View>
                <SafetyMenu author={comment.author} mine={comment.mine} from={here} onDone={done} block={() => social!.block(comment.author.userId)}
                  content={{ name: "comentário", article: "o", report: (reason, details) => social!.reportContent("club_comment", comment.id, reason, details),
                    ...(comment.mine || owner ? { remove: { text: "O comentário deixa de aparecer para todo o clube. Não dá para desfazer.", run: async () => { await social!.removeClubComment(comment.id); done("Comentário removido."); } } } : {}) }} />
              </View>
              <Copy>{comment.body}</Copy>
            </Card>)}
            {!current!.comments.some(comment => comment.milestone === milestone) ? <Copy secondary>{limited ? "Nenhum comentário recente neste trecho." : "Ninguém comentou este trecho ainda."}</Copy> : null}
          </Conversation>)}
          {reached > 0 && reached < milestones.length ? <Copy secondary>As conversas dos próximos trechos aparecem quando você chegar neles.</Copy> : null}
        </> : null}

        {area === "members" && COMMUNITY_READING_TOGETHER_ENABLED ? <SharingSwitch key={`${clubId}:${myId}`} value={detail.me.sharesMilestone}
          onChange={async share => { await social!.setMilestoneSharing(clubId, share); done(share ? "Os membros agora veem em que trecho você está." : "Os membros não veem mais em que trecho você está."); }} /> : null}
        {area === "members" ? detail.members.map(member => <Card key={member.userId}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}><Copy>{publicLabel(member)}</Copy>{member.role === "owner" ? <Copy secondary>{COMMUNITY_READING_TOGETHER_ENABLED ? "Cuida do clube" : "Criou o clube"}</Copy> : null}
              {COMMUNITY_READING_TOGETHER_ENABLED && member.userId !== myId && member.sharedMilestone !== null
                ? <Copy secondary>{member.sharedMilestone ? `Está em: ${milestoneName(milestones, member.sharedMilestone, reached)}` : "Ainda não começou"}</Copy> : null}</View>
            {member.userId === myId ? null : <SafetyMenu author={member} mine={false} from={here} onDone={done} block={() => social!.block(member.userId)}
              reportPerson={(reason, details) => social!.report(member.userId, reason, details)}
              extra={owner && member.role !== "owner" ? [{ key: "kick", label: `Remover @${member.username} do clube`, icon: "person-remove-outline", onPress: () => setDialog({ remove: member.userId, username: member.username }) }] : []} />}
          </View>
        </Card>) : null}

        {area === "about" ? <>
          {detail.club.description ? <Card title="Como combinamos a leitura"><Copy>{detail.club.description}</Copy></Card> : null}
          <Card title="Como funciona">
            <Copy>{COMMUNITY_READING_TOGETHER_ENABLED ? "Cada conversa aparece só para quem chegou ao trecho dela. Os membros só veem em que trecho você está se você permitir, em Membros."
              : "Cada conversa aparece só para quem chegou ao trecho dela. Ninguém vê até onde você leu nesta versão; versões antigas do app ainda mostram."}</Copy>
            <Copy secondary>{CLUB_DRM_NOTICE}</Copy>
          </Card>
          {owner ? <Card title="Convite">
            <Text selectable accessibilityLabel={`Código do convite: ${detail.club.inviteCode?.split("").join(" ")}`} style={[styles.rowTitle, { letterSpacing: 2, color: palette.text }]}>{detail.club.inviteCode}</Text>
            <Copy secondary>Quem tiver o código pode entrar.</Copy>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Action label="Copiar convite" icon="copy-outline" variant="primary" onPress={() => void sendInvite(copyInvite, "Convite copiado.")} />
              <Action label="Compartilhar convite" icon="share-social-outline" onPress={() => void sendInvite(shareInvite, null)} />
              <Action label="Gerar outro código" variant="ghost" onPress={() => setDialog("invite")} />
            </View>
          </Card> : null}
          {COMMUNITY_CLUB_EDIT_ENABLED && owner ? <Action label="Editar o clube" icon="create-outline" onPress={() => setDialog("edit")} /> : null}
          {COMMUNITY_MODERATION_ENABLED && !owner ? <Action label="Denunciar este clube" icon="flag-outline" onPress={() => setDialog("report")} /> : null}
          {canLeave ? <Action label="Sair do clube" icon="exit-outline" onPress={() => setDialog("leave")} /> : null}
          {owner ? <Action label="Excluir o clube" icon="trash-outline" onPress={() => setDialog("delete")} /> : null}
        </> : null}

        {dialog === "milestone" ? <MilestoneDialog milestones={milestones} reached={reached} onClose={close} onSave={async next => {
          await social!.setClubMilestone(clubId, next); setClosed({}); close(); done(next ? `Seu trecho agora é: ${milestones[next - 1]}.` : "Você voltou ao começo.");
        }} /> : null}
        {dialog === "comment" ? <CommentDialog milestones={milestones} reached={reached} draft={draft} onDraft={setDraft} onClose={close} onSend={async () => {
          const sent = draft.milestone; await social!.addClubComment(clubId, sent, draft.text); setDraft({ text: "", milestone: 0 }); setClosed(value => ({ ...value, [sent]: false })); close(); done("Comentário publicado para o clube.");
        }} /> : null}
        {dialog === "edit" ? <EditDialog club={detail.club} onClose={close} onSave={async (book, parts) => {
          await social!.updateClub(clubId, book.name.trim(), book.description.trim(), book.bookTitle.trim(), parts); close(); done("Clube atualizado para todos os membros.");
        }} /> : null}
        {dialog === "invite" ? <ConfirmDialog title="Gerar outro código?" text="O código atual deixa de valer, e quem ainda não entrou vai precisar do novo. Os membros continuam no clube." confirm="Gerar outro código" onClose={close}
          onConfirm={async () => { await social!.regenerateInvite(clubId); done("Novo código gerado. O anterior não vale mais."); }} /> : null}
        {dialog === "leave" ? <ConfirmDialog title="Sair do clube?" text={`${owner ? "O clube continua, e o membro ativo mais antigo passa a cuidar dele. " : ""}Seu trecho marcado é apagado. Seus comentários continuam no clube. Para voltar, você vai precisar de um convite.`} confirm="Sair do clube" danger onClose={close}
          onConfirm={async () => { await social!.leaveClub(clubId); router.dismissTo("/community" as Href); }} /> : null}
        {dialog === "delete" ? <ConfirmDialog title="Excluir o clube?" text="O clube, os comentários e a participação de todos são apagados. Não dá para desfazer." confirm="Excluir o clube" danger onClose={close}
          onConfirm={async () => { await social!.deleteClub(clubId); router.dismissTo("/community" as Href); }} /> : null}
        {dialog === "report" ? <ReportDialog subject="este clube" onClose={close} onSend={async (reason, details) => { await social!.reportContent("club", clubId, reason, details); done("Denúncia enviada."); }} /> : null}
        {dialog && typeof dialog === "object" ? <ConfirmDialog title={`Remover @${dialog.username} do clube?`} text="A pessoa perde o acesso ao clube. Os comentários dela continuam. Ela pode entrar de novo se ainda tiver o código; para evitar isso, gere outro em Sobre."
          confirm="Remover do clube" danger onClose={close} onConfirm={async () => { await social!.removeClubMember(clubId, dialog.remove); done("Membro removido."); }} /> : null}
      </>}
    </CommunityGate>
  </CommunityPage>;
}

/** Permissão para mostrar o próprio trecho aos membros. Começa desligada e só muda depois que o servidor confirma. */
function SharingSwitch({ value, onChange }: { value: boolean; onChange(share: boolean): Promise<void> }) {
  const { palette } = useAppTheme();
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const change = async (share: boolean) => {
    setBusy(true); setError(null);
    try { await onChange(share); } catch (failure) { if (live.current) setError(socialMessage(failure)); } finally { if (live.current) setBusy(false); }
  };
  return <Card>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}>
      <View style={{ flex: 1, minWidth: 0 }}><Text style={{ ...typography.body, color: palette.text, fontWeight: "600" }}>Mostrar meu trecho aos membros</Text>
        <Copy secondary>Vale só para este clube. Você pode desligar quando quiser.</Copy></View>
      <Switch accessibilityLabel="Mostrar meu trecho aos membros" value={value} disabled={busy} onValueChange={share => void change(share)} />
    </View>
    <Notice text={error} />
  </Card>;
}

function Conversation({ title, open, onToggle, children }: PropsWithChildren<{ title: string; open: boolean; onToggle(): void }>) {
  const { palette } = useAppTheme();
  return <View style={{ gap: 10 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Conversa: ${title}`} aria-expanded={open} accessibilityState={{ expanded: open }} onPress={onToggle} android_ripple={{ color: palette.border }}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderBottomWidth: 1, borderBottomColor: palette.border }}>
      <Text style={[styles.rowTitle, { color: palette.text, flex: 1 }]}>{title}</Text><Text aria-hidden style={{ ...typography.subheading, color: palette.secondaryText }}>{open ? "−" : "+"}</Text>
    </Pressable>
    {open ? children : null}
  </View>;
}

/** Corrigir o clube: o livro, o combinado e os nomes dos trechos. Os que já existem não saem nem mudam de lugar. */
function EditDialog({ club, onSave, onClose }: { club: ClubDetail["club"]; onSave(book: { bookTitle: string; name: string; description: string }, parts: string[]): Promise<void>; onClose(): void }) {
  const [book, setBook] = useState({ bookTitle: club.bookTitle, name: club.name, description: club.description }), [parts, setParts] = useState(club.milestones);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const changed = JSON.stringify([book, parts]) !== JSON.stringify([{ bookTitle: club.bookTitle, name: club.name, description: club.description }, club.milestones]);
  const save = async () => {
    setBusy(true); setError(null);
    try { await onSave(book, parseMilestoneLines(parts.join("\n"))); } catch (failure) { setError(socialMessage(failure)); setBusy(false); }
  };
  return <Dialog title="Editar o clube" busy={busy} error={error} onClose={onClose}
    actions={<Action label={busy ? "Salvando…" : "Salvar alterações"} variant="primary" disabled={busy || !changed || !readyBook(book) || !parts.every(part => part.trim())} onPress={() => void save()} />}>
    <ClubBookFields value={book} onChange={setBook} busy={busy} />
    <Copy>Os trechos que já existem só mudam de nome: cada pessoa continua no mesmo ponto, e as conversas ficam onde estão. Trechos novos entram no fim.</Copy>
    <ClubPartsFields parts={parts} onChange={setParts} busy={busy} min={club.milestones.length} />
    <Copy secondary>Evite nomes que contem o que acontece.</Copy>
  </Dialog>;
}

/** Escolher o trecho e, só depois de ver a consequência, confirmar. */
function MilestoneDialog({ milestones, reached, onSave, onClose }: { milestones: string[]; reached: number; onSave(next: number): Promise<void>; onClose(): void }) {
  const [next, setNext] = useState(reached), [revealed, setRevealed] = useState(false), [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const change = milestoneChange(reached, next);
  const save = async () => {
    setBusy(true); setError(null);
    try { await onSave(next); } catch (failure) { setError(socialMessage(failure)); setBusy(false); }
  };
  return confirming && change ? <Dialog title={`Mudar para: ${milestoneName(milestones, next, reached, revealed)}?`} busy={busy} error={error} onClose={onClose}
    actions={<><Action label="Confirmar mudança" variant="primary" disabled={busy} onPress={() => void save()} /><Action label="Escolher outro" disabled={busy} onPress={() => setConfirming(false)} /></>}>
    <Copy>{change}</Copy>
  </Dialog> : <Dialog title="Até onde você leu?" onClose={onClose} actions={<Action label="Continuar" variant="primary" disabled={!change} onPress={() => setConfirming(true)} />}>
    <Choice label="Ainda não comecei" selected={next === 0} onPress={() => setNext(0)} />
    {milestones.map((_, index) => <Choice key={index} label={milestoneName(milestones, index + 1, reached, revealed)} detail={index + 1 === reached ? "Você está aqui" : undefined} selected={next === index + 1} onPress={() => setNext(index + 1)} />)}
    {reached < milestones.length && !revealed ? <><Copy secondary>Os nomes dos próximos trechos estão ocultos porque podem conter spoilers.</Copy><Action label="Mostrar os nomes" variant="ghost" onPress={() => setRevealed(true)} /></> : null}
  </Dialog>;
}

function CommentDialog({ milestones, reached, draft, onDraft, onSend, onClose }: { milestones: string[]; reached: number; draft: { text: string; milestone: number }; onDraft(value: { text: string; milestone: number }): void; onSend(): Promise<void>; onClose(): void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true); setError(null);
    try { await onSend(); } catch (failure) { setError(socialMessage(failure)); setBusy(false); }
  };
  return <Dialog title="Comentar" busy={busy} error={error} onClose={onClose} actions={<Action label={busy ? "Publicando…" : "Publicar comentário"} variant="primary" disabled={busy || !draft.text.trim()} onPress={() => void send()} />}>
    <Field label="Seu comentário" value={draft.text} onChange={text => onDraft({ ...draft, text })} busy={busy} multiline maxLength={2000} />
    <Copy>Sobre qual trecho?</Copy>
    {readableMilestones(reached).map(milestone => <Choice key={milestone} label={milestones[milestone - 1]} selected={draft.milestone === milestone} disabled={busy} onPress={() => onDraft({ ...draft, milestone })} />)}
    <Copy secondary>Só quem já chegou a esse trecho vai ver. Não conte o que vem depois dele.</Copy>
  </Dialog>;
}
