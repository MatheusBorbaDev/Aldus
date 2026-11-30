import { useEffect, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import { ActionMenu, IconButton, type ActionMenuItem } from "@/src/ui";
import type { PublicName } from "../domain/clubs";
import { reportReasonLabels, reportReasons, SocialError, type ReportReason } from "../domain/social";
import { Action, Choice, Copy, Dialog, Field } from "./components";

export const socialMessage = (error: unknown) => error instanceof SocialError ? error.message : "Não foi possível concluir. Tente de novo.";

/** Confirmação de algo que muda para outras pessoas ou não tem volta. O erro aparece na própria janela, que continua aberta. */
export function ConfirmDialog({ title, text, confirm, danger = false, onConfirm, onClose }: { title: string; text: string; confirm: string; danger?: boolean; onConfirm(): Promise<void>; onClose(): void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), live = useLive();
  const run = async () => {
    setBusy(true); setError(null);
    try { await onConfirm(); if (live.current) onClose(); }
    catch (failure) { if (live.current) { setError(socialMessage(failure)); setBusy(false); } }
  };
  return <Dialog title={title} busy={busy} error={error} onClose={onClose} actions={<Action label={confirm} variant={danger ? "danger" : "primary"} disabled={busy} onPress={() => void run()} />}><Copy>{text}</Copy></Dialog>;
}

/** Denúncia sem motivo escolhido antes: o envio só é liberado depois da escolha. */
export function ReportDialog({ subject, onSend, onClose }: { subject: string; onSend(reason: ReportReason, details: string): Promise<void>; onClose(): void }) {
  const [reason, setReason] = useState<ReportReason | null>(null), [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), live = useLive();
  const send = async () => {
    if (!reason) return;
    setBusy(true); setError(null);
    try { await onSend(reason, details); if (live.current) onClose(); }
    catch (failure) { if (live.current) { setError(socialMessage(failure)); setBusy(false); } }
  };
  return <Dialog title={`Denunciar ${subject}`} busy={busy} error={error} onClose={onClose}
    actions={<Action label="Enviar denúncia" variant="primary" disabled={busy || reason === null} onPress={() => void send()} />}>
    <Copy secondary>Escolha o motivo. A denúncia fica registrada para a administração do Aldus, e os outros leitores não veem quem denunciou.</Copy>
    {reportReasons.map(value => <Choice key={value} label={reportReasonLabels[value]} selected={reason === value} disabled={busy} onPress={() => setReason(value)} />)}
    <Field label="Detalhes da denúncia (opcional)" value={details} onChange={setDetails} busy={busy} multiline maxLength={1000} />
  </Dialog>;
}

export interface SafetyMenuProps {
  /** Com artigo, para as frases: "o comentário", "a resposta", "o tópico". Sem conteúdo (membro ou perfil), só as ações da pessoa. */
  content?: { name: string; article: "o" | "a"; report?(reason: ReportReason, details: string): Promise<void>; remove?: { text: string; run(): Promise<void> } };
  author: PublicName;
  mine: boolean;
  /** Página para onde o perfil volta. Sem isso, o menu não mostra "Ver perfil". */
  from?: string;
  reportPerson?(reason: ReportReason, details: string): Promise<void>;
  block(): Promise<void>;
  extra?: ActionMenuItem[];
  onDone(message: string): void;
}

/**
 * Menu "⋯" de tudo o que outra pessoa escreveu e da própria pessoa: denunciar e bloquear ficam sempre no mesmo lugar e não dependem
 * de ela ter publicado o perfil. Remover pede confirmação.
 */
export function SafetyMenu({ content, author, mine, from, reportPerson, block, extra = [], onDone }: SafetyMenuProps) {
  const [open, setOpen] = useState(false), [dialog, setDialog] = useState<"report" | "person" | "block" | "remove" | null>(null);
  const handle = `@${author.username}`, subject = content ? `${content.article} ${content.name}` : handle;
  const items: ActionMenuItem[] = [
    ...(!mine && from ? [{ key: "profile", label: `Ver perfil de ${handle}`, icon: "person-outline" as const, onPress: () => router.push(`/community/reader/${author.username}?from=${encodeURIComponent(from)}` as Href) }] : []),
    ...(content?.remove ? [{ key: "remove", label: `Remover ${content.name}`, icon: "trash-outline" as const, onPress: () => setDialog("remove") }] : []),
    ...extra,
    ...(!mine && content?.report ? [{ key: "report", label: `Denunciar ${content.name}`, icon: "flag-outline" as const, onPress: () => setDialog("report") }] : []),
    ...(!mine && reportPerson ? [{ key: "person", label: `Denunciar ${handle}`, icon: "flag-outline" as const, onPress: () => setDialog("person") }] : []),
    ...(!mine ? [{ key: "block", label: `Bloquear ${handle}`, icon: "ban-outline" as const, onPress: () => setDialog("block") }] : []),
  ];
  if (!items.length) return null;
  const close = () => setDialog(null);
  return <>
    <IconButton icon="ellipsis-horizontal" label={!content ? `Opções de ${handle}` : mine ? `Opções d${content.article} ${content.article === "a" ? "sua" : "seu"} ${content.name}` : `Opções d${subject} de ${handle}`} onPress={() => setOpen(true)} />
    <ActionMenu visible={open} title={!content ? handle : mine ? `${content.article === "a" ? "Sua" : "Seu"} ${content.name}` : `${content.name[0].toUpperCase()}${content.name.slice(1)} de ${handle}`} items={items} onClose={() => setOpen(false)} />
    {dialog === "report" && content?.report ? <ReportDialog subject={content.name} onClose={close} onSend={async (reason, details) => { await content.report!(reason, details); onDone("Denúncia enviada. Se quiser, você também pode bloquear a pessoa."); }} /> : null}
    {dialog === "person" && reportPerson ? <ReportDialog subject={handle} onClose={close} onSend={async (reason, details) => { await reportPerson(reason, details); onDone("Denúncia enviada. Se quiser, você também pode bloquear a pessoa."); }} /> : null}
    {dialog === "block" ? <ConfirmDialog title={`Bloquear ${handle}?`} confirm={`Bloquear ${handle}`} danger onClose={close}
      text="Vocês deixam de ver o que o outro escreve em clubes e fóruns, e quem segue quem é desfeito nos dois sentidos. A pessoa não é avisada. Para desbloquear, abra Pessoas."
      onConfirm={async () => { await block(); onDone(`Você bloqueou ${handle}.`); }} /> : null}
    {dialog === "remove" && content?.remove ? <ConfirmDialog title={`Remover ${subject}?`} text={content.remove.text} confirm={`Remover ${content.name}`} danger onClose={close} onConfirm={content.remove.run} /> : null}
  </>;
}

function useLive() {
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  return live;
}
