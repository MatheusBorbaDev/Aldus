import { FIRST_STEPS_KEY } from "@/src/data/local/ScreenTipsStore";
import { Tip, TipsCard } from "./TipsCard";

export { FIRST_STEPS_KEY };

export const FIRST_STEPS: Tip[] = [
  { icon: "add-circle-outline", title: "Traga seus livros", body: "Toque em + para importar livros do aparelho (EPUB, PDF, MOBI e outros formatos), conectar uma pasta do Google Drive ou buscar em catálogos públicos." },
  { icon: "book-outline", title: "Leia do seu jeito", body: "Toque no centro da página para mostrar ou esconder os controles. Em Aa você ajusta letra, tema e brilho; segure um trecho para grifar." },
  { icon: "school-outline", title: "Revise o que leu", body: "Transforme grifos em flashcards e revise em Estudo. Lá você vê o que está para revisar hoje." },
];

/** Primeiro uso guiado (onda A5): cartão no topo da Biblioteca. Aparece até o leitor tocar em "Entendi" ou "Pular". */
export function FirstStepsCard() {
  return <TipsCard storageKey={FIRST_STEPS_KEY} name="Primeiros passos" tips={FIRST_STEPS} skip="Pular" skipLabel="Pular primeiros passos" />;
}
