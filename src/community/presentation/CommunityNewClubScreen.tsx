import { useEffect, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import { View } from "react-native";
import { CLUB_DRM_NOTICE, parseMilestoneLines } from "../domain/clubs";
import { MAX_PARTS, MIN_PARTS, resizeParts } from "../domain/reading";
import { useCommunity, useCommunityFocus } from "./CommunityProvider";
import { Action, Card, CommunityGate, CommunityPage, Copy, Field, Notice } from "./components";
import { socialMessage } from "./SafetyMenu";

const TITLES = ["1 de 3: o livro", "2 de 3: os trechos", "3 de 3: revisão"];

/** Criar um clube em três etapas (30/11/2026): livro, trechos e revisão. Nada é enviado antes da última. */
export function CommunityNewClubScreen() {
  useCommunityFocus();
  const { social } = useCommunity();
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [bookTitle, setBookTitle] = useState(""), [name, setName] = useState(""), [description, setDescription] = useState("");
  const [parts, setParts] = useState(() => resizeParts([], 4));
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const ready = step === 0 ? bookTitle.trim().length >= 1 && name.trim().length >= 2 : parts.every(part => part.trim());

  const create = async () => {
    if (!social || busy) return;
    setBusy(true); setError(null);
    try {
      const { clubId } = await social.createClub(name.trim(), description.trim(), bookTitle.trim(), parseMilestoneLines(parts.join("\n")));
      // A página do clube toma o lugar desta: voltar dela leva aos clubes, não a um formulário já enviado.
      if (live.current) router.replace(`/community/club/${clubId}` as Href);
    } catch (failure) { if (live.current) { setError(socialMessage(failure)); setBusy(false); } }
  };
  return <CommunityPage title="Criar um clube" footer={<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
    {step > 0 ? <Action label="Etapa anterior" disabled={busy} onPress={() => { setError(null); setStep(step - 1); }} /> : null}
    {step < 2 ? <Action label="Continuar" variant="primary" disabled={!ready} onPress={() => setStep(step + 1)} />
      : <Action label={busy ? "Criando…" : "Criar clube"} variant="primary" disabled={busy || !social} onPress={() => void create()} />}
  </View>}><CommunityGate>
    <Card title={TITLES[step]}>
      {step === 0 ? <>
        <Field label="Título do livro" value={bookTitle} onChange={setBookTitle} busy={busy} maxLength={200} />
        <Field label="Nome do clube" value={name} onChange={setName} busy={busy} maxLength={80} />
        <Field label="Como vocês combinaram a leitura (opcional)" value={description} onChange={setDescription} busy={busy} multiline maxLength={600} />
        <Copy secondary>{CLUB_DRM_NOTICE}</Copy>
      </> : step === 1 ? <>
        <Copy>Divida o livro em trechos. A conversa de cada um só aparece para quem já chegou nele.</Copy>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Action label="Menos um trecho" icon="remove" disabled={parts.length <= MIN_PARTS} onPress={() => setParts(resizeParts(parts, parts.length - 1))} />
          <Copy>{parts.length} trechos</Copy>
          <Action label="Mais um trecho" icon="add" disabled={parts.length >= MAX_PARTS} onPress={() => setParts(resizeParts(parts, parts.length + 1))} />
        </View>
        {parts.map((part, index) => <Field key={index} label={`Nome do trecho ${index + 1}`} value={part} onChange={value => setParts(parts.map((old, at) => at === index ? value : old))} busy={busy} maxLength={120} />)}
        <Copy secondary>Troque pelos nomes que fizerem sentido na edição de vocês, como “Capítulos 1 a 20”. Evite nomes que contem o que acontece.</Copy>
      </> : <>
        <Copy>{bookTitle.trim()}</Copy><Copy secondary>{name.trim()}</Copy>
        {description.trim() ? <Copy>{description.trim()}</Copy> : null}
        {parts.map((part, index) => <Copy key={index}>{index + 1}. {part.trim()}</Copy>)}
        <Copy secondary>Depois de criado, o clube não pode ser editado. Ele recebe um código de convite, e só entra quem tiver o código.</Copy>
      </>}
      <Notice text={error} />
    </Card>
  </CommunityGate></CommunityPage>;
}
