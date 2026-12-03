import { useCallback, useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { View } from "react-native";
import {
  type CommunitySocialGateway, type PublishedProfile, type ReaderLookup,
  normalizeUsernameQuery, relationAction,
} from "../domain/social";
import { communityParent } from "../domain/reading";
import { useCommunity, useCommunityFocus, useCommunityLoad } from "./CommunityProvider";
import { Action, Card, CommunityGate, CommunityPage, Copy, Notice, ProfileIdentity } from "./components";
import { SafetyMenu, socialMessage as message } from "./SafetyMenu";

/** Perfil de outro leitor. Mostra só o que o servidor liberou para esta conta; nada de biblioteca, progresso ou números. */
export function CommunityReaderScreen() {
  useCommunityFocus();
  const { username: raw, from } = useLocalSearchParams<{ username: string; from?: string }>();
  const parent = communityParent(from, "/community/people");
  const username = normalizeUsernameQuery(typeof raw === "string" ? raw : "");
  const { social } = useCommunity();
  const [state, setState] = useState<{ social: CommunitySocialGateway; username: string; reader: ReaderLookup | null; profile: PublishedProfile | null; supporter: boolean } | null>(null);
  const [failure, setFailure] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    setFailure(null);
    if (!social) return;
    try {
      const reader = await social.findReader(username);
      const profile = reader && reader.relation !== "self" ? await social.readProfile(reader.userId) : null;
      // O selo nunca impede o perfil de abrir: sem resposta, ele só não aparece.
      const supporter = reader ? await social.isSupporter(reader.userId).catch(() => false) : false;
      if (run.current === current) setState({ social, username, reader, profile, supporter });
    } catch (error) { if (run.current === current) setFailure(message(error)); }
  }, [social, username]);
  useEffect(() => { setNotice(null); }, [social, username]);
  useCommunityLoad(load);

  const act = async (work: (gateway: CommunitySocialGateway) => Promise<string | void>, reload = true) => {
    if (!social || busy) return;
    setBusy(true); setNotice(null);
    try { const done = await work(social); if (reload) await load(); if (done) setNotice(done); }
    catch (error) { setNotice(message(error)); }
    finally { setBusy(false); }
  };
  const current = state?.social === social && state.username === username ? state : null;
  const reader = current?.reader ?? null, profile = current?.profile ?? null, supporter = current?.supporter === true;
  const main = reader ? relationAction(reader) : null;

  return <CommunityPage title={reader ? `@${reader.username}` : "Leitor"} parent={parent}><CommunityGate>
    <Notice text={notice} />
    {failure ? <Card title="Não foi possível abrir"><Notice text={failure} /><Action label="Tentar novamente" disabled={busy} onPress={() => void load()} /></Card>
      : !current ? <Copy secondary>Consultando a rede…</Copy>
      : !reader ? <Card title="Leitor não encontrado"><Copy secondary>Este @usuário não existe, é privado ou não está disponível para você.</Copy></Card>
      : reader.relation === "self" ? <Card><Copy>Este é o seu perfil.</Copy><Action label="Abrir meu perfil literário" onPress={() => router.replace("/community/profile" as Href)} /></Card>
      : <>
        <Card>
          <View style={{ alignItems: "flex-end" }}><SafetyMenu author={{ userId: reader.userId, username: reader.username, displayName: reader.displayName }} mine={false}
            reportPerson={async (reason, details) => { await social!.report(reader.userId, reason, details); }}
            block={async () => { await social!.block(reader.userId); router.dismissTo(parent as Href); }} onDone={setNotice} /></View>
          <ProfileIdentity profile={{ displayName: profile?.displayName ?? reader.displayName ?? reader.username, username: reader.username, avatar: profile?.avatar ?? reader.avatar }} />
          {supporter ? <Copy secondary>❦ Apoiador do Aldus</Copy> : null}
          {reader.followsMe ? <Copy secondary>Segue você.</Copy> : null}
          {profile ? <Copy>{profile.bio || "Sem bio."}</Copy> : <Copy secondary>{reader.relation === "pending" ? "Pedido enviado. O perfil completo aparece quando for aceito." : "Este perfil é só para seguidores."}</Copy>}
          {main?.action ? <Action label={main.label} variant={main.action === "follow" ? "primary" : "secondary"} disabled={busy} onPress={() => void act(async gateway => {
            if (main.action === "unfollow") { await gateway.unfollow(reader.userId); return; }
            return await gateway.follow(reader.userId) === "pending" ? "Pedido enviado." : "Você agora segue este leitor.";
          })} /> : null}
        </Card>
        {profile ? <Card title="Entre as leituras">
          <Copy>Gêneros favoritos: {profile.favoriteGenres.join(", ") || "não informados"}</Copy>
          <Copy>Autores favoritos: {profile.favoriteAuthors.join(", ") || "não informados"}</Copy>
          <Copy>Livros favoritos: {profile.favoriteBooks.join(", ") || "não informados"}</Copy>
          {profile.readingGoal ? <Copy>Meta: {profile.readingGoal.books} livros em {profile.readingGoal.year}</Copy> : null}
        </Card> : null}
      </>}
  </CommunityGate></CommunityPage>;
}
