/**
 * Recursos que o pdf.js 6 usa e alguns navegadores não têm (PDF WEB 01 e 02, 01/12/2026; só no site):
 *  - `getOrInsert` e `getOrInsertComputed` em Map e WeakMap (faltam no Firefox 142: nenhum PDF abria);
 *  - ler um ReadableStream com `for await` (falta no WebKit 26: a Leitura Livre falhava; a versão "legacy" do pdf.js não resolve).
 * Só acrescenta o que falta. Precisa ser importado ANTES do pdf.js, na página (`pdfjsRuntime.web.ts`) e no worker (`pdfjs.worker.ts`).
 */
interface Keyed { has(key: unknown): boolean; get(key: unknown): unknown; set(key: unknown, value: unknown): unknown }

function add(target: object, name: PropertyKey, value: unknown): void {
  if (!(name in target)) Object.defineProperty(target, name, { configurable: true, enumerable: false, writable: true, value });
}

for (const target of [Map.prototype, WeakMap.prototype]) {
  add(target, "getOrInsert", function getOrInsert(this: Keyed, key: unknown, value: unknown) {
    if (!this.has(key)) this.set(key, value);
    return this.get(key);
  });
  add(target, "getOrInsertComputed", function getOrInsertComputed(this: Keyed, key: unknown, compute: (key: unknown) => unknown) {
    if (!this.has(key)) this.set(key, compute(key));
    return this.get(key);
  });
}

/** Como o padrão: quem para no meio cancela a leitura, e o leitor é sempre liberado (no fim, no erro e na parada). */
function values(this: ReadableStream<unknown>, options?: { preventCancel?: boolean }) {
  const reader = this.getReader();
  let finished = false;
  const finish = () => { finished = true; reader.releaseLock(); };
  return {
    async next(): Promise<{ done: boolean; value: unknown }> {
      if (finished) return { done: true, value: undefined };
      try {
        const result = await reader.read();
        if (!result.done) return { done: false, value: result.value };
      } catch (error) { if (!finished) finish(); throw error; }
      if (!finished) finish();
      return { done: true, value: undefined };
    },
    async return(value?: unknown): Promise<{ done: boolean; value: unknown }> {
      if (!finished) {
        const cancelled = options?.preventCancel ? undefined : reader.cancel(value);
        finish();
        await cancelled;
      }
      return { done: true, value };
    },
    [Symbol.asyncIterator]() { return this; },
  };
}

if (typeof ReadableStream === "function") {
  add(ReadableStream.prototype, "values", values);
  add(ReadableStream.prototype, Symbol.asyncIterator, values);
}

export {};
