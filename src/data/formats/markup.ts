import * as cheerio from "cheerio/slim";

/** Nó mínimo da árvore do htmlparser2 (usado pelo cheerio), comum a HTML e XML. */
export interface MarkupNode {
  type: string;
  name?: string;
  data?: string;
  attribs?: Record<string, string>;
  children?: MarkupNode[];
}

function rootNodes(text: string, xmlMode: boolean): MarkupNode[] {
  const api = cheerio.load(text, { xml: { xmlMode, decodeEntities: true, recognizeSelfClosing: true, ...(xmlMode ? {} : { lowerCaseTags: true, lowerCaseAttributeNames: true }) } }, false);
  return (api.root().get(0) as unknown as MarkupNode | undefined)?.children ?? [];
}
export function parseXml(text: string): MarkupNode[] { return rootNodes(text, true); }
/** HTML tolerante (tags sem fechar), aceitando também `<a/>` do XHTML. */
export function parseHtml(text: string): MarkupNode[] { return rootNodes(text, false); }

/** Nome sem o prefixo (`w:p` → `p`). */
export const localName = (node: MarkupNode): string => (node.name ?? "").replace(/^.*:/, "");
export const elements = (node: MarkupNode | undefined): MarkupNode[] => (node?.children ?? []).filter(item => item.type === "tag");
export const childNamed = (node: MarkupNode | undefined, name: string): MarkupNode | undefined => elements(node).find(item => localName(item) === name);
export const childrenNamed = (node: MarkupNode | undefined, name: string): MarkupNode[] => elements(node).filter(item => localName(item) === name);

/** Atributo sem o prefixo (`l:href`, `xlink:href` e `href` valem igual). */
export function attribute(node: MarkupNode | undefined, name: string): string | undefined {
  const attribs = node?.attribs ?? {};
  const key = Object.keys(attribs).find(item => item.replace(/^.*:/, "") === name);
  return key === undefined ? undefined : attribs[key];
}

export function findFirst(nodes: readonly MarkupNode[], name: string): MarkupNode | undefined {
  const stack = [...nodes].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if (localName(node) === name) return node;
    const inner = node.children ?? [];
    for (let i = inner.length - 1; i >= 0; i--) stack.push(inner[i]);
  }
  return undefined;
}

export function textOf(node: MarkupNode | undefined): string {
  if (!node) return "";
  let out = "";
  const stack = [node];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.type === "text") out += current.data ?? "";
    const inner = current.children ?? [];
    for (let i = inner.length - 1; i >= 0; i--) stack.push(inner[i]);
  }
  return out;
}

// Caracteres de controle não existem em XML; um só deles invalidaria o capítulo.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
export const escapeText = (value: string): string => value.replace(CONTROL, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, "&quot;");

const words = (value: string) => new Set(value.split(" "));
const ALLOWED = words("p div span h1 h2 h3 h4 h5 h6 em strong i b u s strike del ins sub sup small big tt code pre br hr ul ol li dl dt dd blockquote q cite table thead tbody tfoot tr td th caption a figure figcaption section article aside header footer center ruby rt rp");
const DROPPED = words("head metadata title link meta base iframe object embed form input button select textarea video audio noscript template guide reference");
const VOID = words("br hr");
const ATTRIBUTES = words("id class title colspan rowspan start align lang dir");
const RENAMED: Record<string, string> = { strike: "s", tt: "code", center: "div", big: "span" };

export interface SerializeOptions {
  /** Endereço interno da imagem, ou `null` para tirá-la. */
  image(node: MarkupNode): string | null;
  /** Destino do link, ou `null` para manter só o texto. */
  link(node: MarkupNode): string | null;
}

/**
 * XHTML bem formado só com marcas de texto: sem scripts, eventos, estilos soltos ou imagens externas. Sem recursão, porque livros
 * antigos aninham milhares de marcas.
 */
export function serialize(nodes: readonly MarkupNode[], options: SerializeOptions): string {
  const out: string[] = [];
  const stack: Array<MarkupNode | string> = [...nodes].reverse();
  while (stack.length) {
    const item = stack.pop()!;
    if (typeof item === "string") { out.push(item); continue; }
    if (item.type === "text") { out.push(escapeText(item.data ?? "")); continue; }
    const inner = [...(item.children ?? [])].reverse();
    if (item.type === "cdata") { for (const node of inner) stack.push(node); continue; }
    if (item.type !== "tag") continue;
    const name = (item.name ?? "").toLowerCase();
    if (DROPPED.has(name)) continue;
    if (name === "img" || name === "image") {
      const source = options.image(item);
      if (source) out.push(`<img src="${escapeAttribute(source)}" alt="${escapeAttribute(item.attribs?.alt ?? "")}"/>`);
      continue;
    }
    if (!ALLOWED.has(name)) { for (const node of inner) stack.push(node); continue; }
    const tag = RENAMED[name] ?? name;
    let attributes = name === "center" ? ' align="center"' : "";
    for (const [key, value] of Object.entries(item.attribs ?? {})) {
      if (!ATTRIBUTES.has(key) || (key === "align" && (name === "center" || !/^(?:left|right|center|justify)$/i.test(value)))) continue;
      attributes += ` ${key}="${escapeAttribute(value)}"`;
    }
    if (name === "a") {
      const href = options.link(item);
      if (href) attributes += ` href="${escapeAttribute(href)}"`;
    }
    if (VOID.has(tag)) { out.push(`<${tag}${attributes}/>`); continue; }
    out.push(`<${tag}${attributes}>`);
    stack.push(`</${tag}>`);
    for (const node of inner) stack.push(node);
  }
  return out.join("");
}
