/**
 * Dicas de cada tela (plano Bitlab, Onda 3, C4; 14/12/2026): três por tela, uma de cada vez, dispensáveis. Textos aprovados pelo dono em
 * 14/12; texto público: muda só com o OK dele. A Biblioteca usa o cartão Primeiros passos (`FirstStepsCard`). O leitor não tem dicas.
 */
export type TipScreen = "discover" | "study" | "annotations";
export interface ScreenTip { title: string; body: string }

export const SCREEN_TIPS: Readonly<Record<TipScreen, readonly ScreenTip[]>> = {
  discover: [
    { title: "Sem saber o que ler?", body: "Toque em Sortear um livro ou escolha uma prateleira." },
    { title: "Guarde também o que não é arquivo", body: "Na ficha, diga que tem o livro físico ou em audiolivro. Ele entra na Biblioteca do mesmo jeito." },
    { title: "Sua busca é discreta", body: "Só o texto buscado ou a categoria escolhida sai do aparelho." },
  ],
  study: [
    { title: "Comece pela fila do dia", body: "Quando há revisões, Revisar junta os flashcards de todos os decks." },
    { title: "Cada livro tem um caderno", body: "Em Seus livros ficam os grifos, flashcards e capítulos." },
    { title: "Vai prestar vestibular?", body: "Leituras de vestibular mostra as obras que cada prova pede." },
  ],
  annotations: [
    { title: "Ache pelo que você lembra", body: "A busca olha trechos, notas, capítulos e livros, com ou sem acento." },
    { title: "Leve só o que precisa", body: "Marque algumas anotações e toque em Exportar marcadas." },
    { title: "Guarde uma busca", body: "Depois de buscar ou filtrar, toque em Salvar vista." },
  ],
};
