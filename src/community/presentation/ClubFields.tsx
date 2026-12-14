import { View } from "react-native";
import { MAX_PARTS, MIN_PARTS, resizeParts } from "../domain/reading";
import { Action, Copy, Field } from "./components";

/** Campos de um clube, iguais ao criar e ao editar. */
export interface ClubBook { bookTitle: string; name: string; description: string }
export const readyBook = ({ bookTitle, name }: ClubBook) => bookTitle.trim().length >= 1 && name.trim().length >= 2;

export function ClubBookFields({ value, onChange, busy }: { value: ClubBook; onChange(value: ClubBook): void; busy: boolean }) {
  return <>
    <Field label="Título do livro" value={value.bookTitle} onChange={bookTitle => onChange({ ...value, bookTitle })} busy={busy} maxLength={200} />
    <Field label="Nome do clube" value={value.name} onChange={name => onChange({ ...value, name })} busy={busy} maxLength={80} />
    <Field label="Como vocês combinaram a leitura (opcional)" value={value.description} onChange={description => onChange({ ...value, description })} busy={busy} multiline maxLength={600} />
  </>;
}

/** `min`: num clube que já existe, os trechos gravados não saem (o ponto de cada pessoa e os comentários são guardados pelo número). */
export function ClubPartsFields({ parts, onChange, busy, min = MIN_PARTS }: { parts: string[]; onChange(parts: string[]): void; busy: boolean; min?: number }) {
  return <>
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <Action label="Menos um trecho" icon="remove" disabled={busy || parts.length <= min} onPress={() => onChange(resizeParts(parts, parts.length - 1))} />
      <Copy>{parts.length} trechos</Copy>
      <Action label="Mais um trecho" icon="add" disabled={busy || parts.length >= MAX_PARTS} onPress={() => onChange(resizeParts(parts, parts.length + 1))} />
    </View>
    {parts.map((part, index) => <Field key={index} label={`Nome do trecho ${index + 1}`} value={part} onChange={value => onChange(parts.map((old, at) => at === index ? value : old))} busy={busy} maxLength={120} />)}
  </>;
}
