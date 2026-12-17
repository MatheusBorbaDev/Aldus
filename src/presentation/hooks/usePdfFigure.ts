// Cartão de figura (15/12/2026): o leitor pede ao visualizador do PDF Original a imagem de uma página e espera a resposta com o
// mesmo número. Um pedido por vez: um novo encerra o anterior com `null`, como acontece se o visualizador sair da tela ou não responder.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PdfFigureImage, PdfFigureRegion, PdfFigureRequest } from "@/src/domain/reader/pdfFigure";

type Waiter = { resolve: (image: PdfFigureImage | null) => void; timer: ReturnType<typeof setTimeout> };
export type RenderPdfFigure = (page: number, region: PdfFigureRegion | null, size: { maxSide: number; maxChars: number }) => Promise<PdfFigureImage | null>;

/** `timeoutMs`: quanto esperar uma página pesada (um mapa cheio de traços num aparelho simples) antes de desistir. */
export function usePdfFigure(timeoutMs = 20_000) {
  const [request, setRequest] = useState<PdfFigureRequest | null>(null);
  const sequence = useRef(0), waiting = useRef(new Map<number, Waiter>());

  const onFigure = useCallback((id: number, image: PdfFigureImage | null) => {
    const waiter = waiting.current.get(id);
    if (!waiter) return;
    waiting.current.delete(id);
    clearTimeout(waiter.timer);
    setRequest(current => (current?.id === id ? null : current));
    waiter.resolve(image);
  }, []);

  const render = useCallback<RenderPdfFigure>((page, region, size) => new Promise(resolve => {
    for (const id of [...waiting.current.keys()]) onFigure(id, null);
    const id = ++sequence.current;
    waiting.current.set(id, { resolve, timer: setTimeout(() => onFigure(id, null), timeoutMs) });
    setRequest({ id, page, region, maxSide: size.maxSide, maxChars: size.maxChars });
  }), [onFigure, timeoutMs]);

  useEffect(() => () => {
    for (const [, waiter] of waiting.current) { clearTimeout(waiter.timer); waiter.resolve(null); }
    waiting.current.clear();
  }, []);

  return { request, render, onFigure };
}
