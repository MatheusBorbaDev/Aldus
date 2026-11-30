import { create } from "zustand";

/**
 * Alturas medidas do cabeçalho e do rodapé do leitor, que mudam com a tela e o tamanho da letra. Separadas do `readerStore` para a
 * medição não redesenhar a tela do livro; só quem fica entre os dois usa. Zero = ainda não medido.
 */
export const useReaderChromeStore = create<{ header: number; footer: number }>(() => ({ header: 0, footer: 0 }));
