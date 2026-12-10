import { useState } from "react";
import { router, type Href } from "expo-router";
import { DesktopGrid } from "@/src/presentation/components/desktop/DesktopColumns";
import { useCommunity, useCommunityFocus } from "./CommunityProvider";
import { Action, Card, CommunityGate, CommunityPage, Copy, Meter, ProfileIdentity, Stats, Timeline } from "./components";
import { canView, goalProgress } from "../domain/profile";
import { achievements } from "../domain/progression";
import { failureMessage } from "@/src/domain/errors/failure";

export function CommunityProfileScreen() {
  useCommunityFocus();
  const { view, refresh, service } = useCommunity(), [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<string | null>(null);
  const toggle = async () => {
    if (!view || !service || busy) return;
    setBusy(true); setFailure(null);
    try { await service.setIncludeDeviceLibrary(!view.state.includeDeviceLibrary); await refresh(); }
    catch (e) { setFailure(failureMessage(e, "Não foi possível salvar.")); }
    finally { setBusy(false); }
  };
  const profile = view?.state.profile;
  const visible = profile && (!preview || canView(profile.privacy, profile.userId, null));
  const goal = profile && view ? goalProgress(profile.readingGoal, view.stats.booksByYear) : null;
  return <CommunityPage title="Perfil literário" wide><CommunityGate>{profile && view && <>
    <Copy secondary>Perfil salvo neste dispositivo. Ele só aparece para outros leitores se você publicar em Pessoas.</Copy>
    <Action label={preview ? "Voltar ao meu perfil" : "Prévia para outros leitores"} icon={preview ? undefined : "eye-outline"} onPress={() => setPreview(!preview)} />
    {!preview && <Action label="Editar perfil e meta" icon="create-outline" onPress={() => router.push("/community/edit-profile" as Href)} />}
    {visible ? <>
      <DesktopGrid>
      <Card><ProfileIdentity profile={profile} /><Copy>{profile.bio || "Uma nova jornada literária."}</Copy></Card>
      <Card title="Entre suas leituras"><Copy>Gêneros favoritos: {profile.favoriteGenres.join(", ") || "Ainda não informados"}</Copy>
        <Copy>Autores favoritos: {profile.favoriteAuthors.join(", ") || "Ainda não informados"}</Copy>
        <Copy>Livros favoritos: {profile.favoriteBooks.join(", ") || "Ainda não informados"}</Copy>
      </Card>
      {!preview && <Card title="Sua jornada literária"><Meter fraction={view.progression.fraction} label={view.progression.level.name} />
        <Copy secondary>{view.progression.points} pontos de leitura{view.progression.level.nextThreshold !== null ? ` · próximo nível em ${view.progression.level.nextThreshold}` : ""}. Só você vê.</Copy>
        <Copy secondary>10 pontos por início e 100 por conclusão, uma vez por livro. O hábito só conta quando há dias de leitura medidos.</Copy>
        {achievements(view.state).filter(a => a.unlockedAt !== null).map(a => <Copy key={a.id}>{a.name} · {a.description}</Copy>)}
      </Card>}
      <Card title="Meta anual">{profile.readingGoal ? <><Copy>{profile.readingGoal.books} livros em {profile.readingGoal.year}</Copy>
        {goal ? <Meter fraction={goal.fraction} label={`${goal.completed} de ${goal.target} livros`} /> : <Copy secondary>Progresso anual não disponível sem datas de conclusão.</Copy>}</> : <Copy secondary>Meta ainda não definida.</Copy>}</Card>
      {(!preview || view.snapshot.scope === "account" || view.state.includeDeviceLibrary) && <Card title={view.snapshot.scope === "device" ? "Biblioteca deste dispositivo" : "Suas leituras"}>
        {view.snapshot.scope === "device" && <Copy secondary>Esta biblioteca ainda é compartilhada no dispositivo. As contagens abaixo não identificam quem leu cada obra.</Copy>}
        {view.stats.total ? <Stats stats={view.stats} /> : <Copy secondary>Sua biblioteca está vazia. Adicione um livro para começar.</Copy>}
        {!preview && view.snapshot.scope === "device" && <>
          <Copy secondary>Inclua apenas se estas leituras forem suas. A inclusão registra estados atuais na sua jornada local, sem inventar datas. Nenhum dado será publicado.</Copy>
          <Action label={view.state.includeDeviceLibrary ? "Pausar inclusão na jornada local" : "Incluir estas leituras na minha jornada local"} disabled={busy} onPress={() => void toggle()} />
          {failure && <Copy>{failure}</Copy>}
        </>}
        {!preview && <Action label="Atualizar leituras" disabled={busy} onPress={() => void refresh()} />}
      </Card>}
      </DesktopGrid>
      <Timeline activities={view.state.activities.filter(a => !preview || canView(a.privacy, a.userId, null))} />
    </> : <Card title={profile.privacy === "FOLLOWERS" ? "Perfil para seguidores" : "Perfil privado"}><Copy secondary>Este perfil não está disponível para outros leitores.</Copy></Card>}
  </>}</CommunityGate></CommunityPage>;
}
