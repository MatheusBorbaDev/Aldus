/**
 * "Comprar" (03/12/2026, decisão do dono: Amazon e Estante Virtual). Abre a busca da loja com o título e o autor, nada mais: nenhum dado da
 * conta, da leitura ou da biblioteca vai junto. O código de afiliado da Amazon vem do painel (vazio: a busca vai sem código). A Política
 * 0.21 explica o que a loja recebe.
 */
export interface StoreLink { store: "amazon" | "estante"; label: string; url: string }

/** Título e autor limpos, como alguém digitaria na busca da loja. */
export function storeQuery(title: string | null | undefined, author: string | null | undefined): string {
  const clean = (value: string | null | undefined) => (value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return [clean(title), clean(author)].filter(Boolean).join(" ").slice(0, 200).trim();
}

export function storeLinks(title: string | null | undefined, author: string | null | undefined, amazonAffiliateTag: string | null): StoreLink[] {
  const query = storeQuery(title, author);
  if (!query) return [];
  const amazon = new URL("https://www.amazon.com.br/s");
  amazon.searchParams.set("k", query);
  amazon.searchParams.set("i", "stripbooks");
  if (amazonAffiliateTag && /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(amazonAffiliateTag)) amazon.searchParams.set("tag", amazonAffiliateTag);
  const estante = new URL("https://www.estantevirtual.com.br/busca");
  estante.searchParams.set("q", query);
  return [
    { store: "amazon", label: "Amazon", url: amazon.toString() },
    { store: "estante", label: "Estante Virtual (usados)", url: estante.toString() },
  ];
}
