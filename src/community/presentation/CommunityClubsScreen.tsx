import { useCallback, useEffect, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { DesktopGrid } from "@/src/presentation/components/desktop/DesktopColumns";
import { CLUB_DRM_NOTICE, normalizeInviteCode, type ClubPreview, type ClubSummary, type CommunityClubsGateway } from "../domain/clubs";
import { COMMUNITY_MODERATION_ENABLED } from "../domain/serverFeatures";
import { useCommunity, useCommunityFocus, useCommunityLoad } from "./CommunityProvider";
import { Action, CommunityGate, CommunityPage, Copy, Dialog, Field, Notice, Row, styles } from "./components";
import { socialMessage } from "./SafetyMenu";

const clubHref = (id: string) => `/community/club/${id}` as Href;
const STEPS = ["Entre num clube com um convite ou crie o seu.", "Marque até onde você leu, no seu ritmo.", "Converse sobre cada trecho, sem spoilers do que vem depois."];

/** Página inicial da Comunidade (30/11/2026): os clubes da conta ou, no primeiro uso, como funciona e por onde começar. */
export function CommunityClubsScreen() {
  useCommunityFocus();
  const { social } = useCommunity();
  const [clubs, setClubs] = useState<{ gateway: CommunityClubsGateway; list: ClubSummary[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null), [joining, setJoining] = useState(false);
  const run = useRef(0);

  const load = useCallback(async () => {
    const current = ++run.current;
    setFailure(null);
    if (!social) return;
    try { const list = await social.listMyClubs(); if (run.current === current) setClubs({ gateway: social, list }); }
    catch (error) { if (run.current === current) setFailure(socialMessage(error)); }
  }, [social]);
  useEffect(() => { setJoining(false); }, [social]);
  useCommunityLoad(load);
  const list = clubs?.gateway === social ? clubs.list : null;

  return <CommunityPage title="Comunidade" section="clubs" wide><CommunityGate>
    {failure ? <><Notice text={failure} /><Action label="Tentar novamente" onPress={() => void load()} /></>
      : list === null ? <Copy secondary>Consultando seus clubes…</Copy>
      : list.length === 0 ? <View style={styles.hero}>
        <Text accessibilityRole="header" style={styles.heroTitle}>Leia junto, no seu ritmo</Text>
        {STEPS.map((step, index) => <Text key={step} style={styles.heroText}><Text style={styles.heroStrong}>{index + 1}. </Text>{step}</Text>)}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
          <HeroAction label="Tenho um convite" onPress={() => setJoining(true)} />
          <HeroAction label="Criar um clube" onPress={() => router.push("/community/new-club" as Href)} />
        </View>
      </View>
      : <>
        <DesktopGrid>{list.map(club => <Row key={club.id} title={club.bookTitle} onPress={() => router.push(clubHref(club.id))}
          detail={`${club.name} · ${club.reachedMilestone ? `você está no trecho ${club.reachedMilestone} de ${club.milestoneCount}` : "você ainda não começou"}`} />)}</DesktopGrid>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Action label="Tenho um convite" icon="ticket-outline" onPress={() => setJoining(true)} />
          <Action label="Criar um clube" icon="add" onPress={() => router.push("/community/new-club" as Href)} />
        </View>
      </>}
    {list !== null ? <Copy secondary>{`Os clubes são só para quem recebe o convite. ${CLUB_DRM_NOTICE}`}</Copy> : null}
    {joining && social ? <JoinDialog gateway={social} onClose={() => setJoining(false)} onJoined={id => { setJoining(false); router.push(clubHref(id)); }} /> : null}
  </CommunityGate></CommunityPage>;
}

/** Botão creme sobre o azul-noite. */
export function HeroAction({ label, onPress, disabled = false }: { label: string; onPress(): void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} android_ripple={{ color: "#CFC7BA" }}
    style={[styles.heroAction, { opacity: disabled ? .6 : 1 }]}><Text style={styles.heroActionText}>{label}</Text></Pressable>;
}

function JoinDialog({ gateway, onClose, onJoined }: { gateway: CommunityClubsGateway; onClose(): void; onJoined(id: string): void }) {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  // Com o servidor novo, o convite mostra o clube e o livro antes de a pessoa decidir entrar.
  const [preview, setPreview] = useState<ClubPreview | null>(null);
  const live = useRef(true), looking = COMMUNITY_MODERATION_ENABLED && !preview;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const ready = normalizeInviteCode(code).length === 10 && !busy;
  const join = async () => {
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      if (looking) { const found = await gateway.previewClub(code); if (live.current) { setPreview(found); setBusy(false); } return; }
      const id = await gateway.joinClub(code); if (live.current) onJoined(id);
    }
    catch (failure) { if (live.current) { setError(socialMessage(failure)); setBusy(false); } }
  };
  return <Dialog title="Entrar com um convite" busy={busy} error={error} onClose={onClose} actions={<Action label={looking ? "Ver convite" : "Entrar no clube"} variant="primary" disabled={!ready} onPress={() => void join()} />}>
    <Field label="Código do convite" value={code} onChange={value => { setCode(value); setPreview(null); }} busy={busy} maxLength={14} onSubmit={() => void join()} />
    {preview ? <View style={styles.hero}><Text style={styles.heroText}>{preview.name}</Text><Text style={styles.heroTitle}>{preview.bookTitle}</Text></View> : null}
    <Copy secondary>O código tem 10 letras e números. Ao entrar, os membros veem o seu @usuário e o que você comentar.</Copy>
  </Dialog>;
}
