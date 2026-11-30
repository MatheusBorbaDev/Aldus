import { BookFormatError } from "@/src/domain/import/bookFormats";
import { base64ToBytes, createPause, decodeXml, IMAGE_EXTENSION, imageType } from "./bytes";
import { BookContent, BookResource, BookSection, imageHref, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { attribute, childNamed, childrenNamed, elements, escapeAttribute, escapeText, localName, MarkupNode, parseXml, textOf } from "./markup";

const INLINE: Record<string, string> = { emphasis: "em", strong: "strong", strikethrough: "s", sub: "sub", sup: "sup", code: "code", style: "span" };
const TABLE = new Set(["table", "tr", "td", "th"]);
const clean = (value: string | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

/** FB2 (FictionBook) → capítulos: cada seção de primeiro nível, e as partes com subseções são abertas. As notas viram capítulos no fim. */
export async function fb2Book(bytes: Uint8Array, fileName: string, signal?: AbortSignal): Promise<BookContent> {
  const pause = createPause(signal);
  const root = parseXml(decodeXml(bytes)).find(node => localName(node) === "FictionBook");
  if (!root) throw new BookFormatError("Este arquivo não é um FB2 válido.");
  await pause();

  const resources: BookResource[] = [], images = new Map<string, string>();
  for (const binary of childrenNamed(root, "binary")) {
    await pause();
    const id = attribute(binary, "id");
    if (!id || images.has(id)) continue;
    const data = base64ToBytes(textOf(binary)), type = imageType(data);
    if (!type) continue;
    const name = `i${String(resources.length + 1).padStart(4, "0")}.${IMAGE_EXTENSION[type]}`;
    resources.push({ name, type, data });
    images.set(id, name);
  }
  const imageOf = (node: MarkupNode | undefined) => images.get((attribute(node, "href") ?? "").replace(/^#/, ""));

  const inline = (nodes: readonly MarkupNode[] | undefined): string => (nodes ?? []).map(node => {
    if (node.type === "text") return escapeText(node.data ?? "");
    if (node.type === "cdata") return inline(node.children);
    if (node.type !== "tag") return "";
    const name = localName(node);
    if (name === "image") { const image = imageOf(node); return image ? `<img src="${imageHref(image)}" alt="${escapeAttribute(attribute(node, "alt") ?? "")}"/>` : ""; }
    if (name === "a") {
      const href = attribute(node, "href") ?? "", text = inline(node.children);
      const shown = attribute(node, "type") === "note" ? `<sup>${text}</sup>` : text;
      return /^(?:#|https?:|mailto:)/i.test(href) ? `<a href="${escapeAttribute(href)}">${shown}</a>` : shown;
    }
    const tag = INLINE[name];
    return tag ? `<${tag}>${inline(node.children)}</${tag}>` : inline(node.children);
  }).join("");
  const idOf = (node: MarkupNode) => { const id = attribute(node, "id"); return id ? ` id="${escapeAttribute(id)}"` : ""; };
  const heading = (node: MarkupNode, level: number) => {
    const text = elements(node).map(line => inline(line.children).trim()).filter(Boolean).join("<br/>");
    return text ? `<h${level}${idOf(node)}>${text}</h${level}>` : "";
  };
  const blocks = (nodes: readonly MarkupNode[], level: number): string => nodes.map(node => {
    const name = localName(node), inner = elements(node);
    if (name === "title") return heading(node, Math.min(level, 6));
    if (name === "subtitle") return `<h${Math.min(level + 1, 6)}${idOf(node)}>${inline(node.children)}</h${Math.min(level + 1, 6)}>`;
    if (name === "p") return `<p${idOf(node)}>${inline(node.children)}</p>`;
    if (name === "text-author" || name === "date") return `<p${idOf(node)}><em>${inline(node.children)}</em></p>`;
    if (name === "empty-line") return "<p>&#160;</p>";
    if (name === "image") return `<p>${inline([node])}</p>`;
    if (name === "stanza") {
      const verses = inner.filter(line => localName(line) === "v");
      return `${blocks(inner.filter(line => localName(line) !== "v"), level + 1)}<p>${verses.map(verse => inline(verse.children)).join("<br/>")}</p>`;
    }
    if (name === "poem") return `<div${idOf(node)}>${blocks(inner, level + 1)}</div>`;
    if (name === "cite" || name === "epigraph") return `<blockquote${idOf(node)}>${blocks(inner, level + 1)}</blockquote>`;
    if (TABLE.has(name)) {
      const content = name === "td" || name === "th" ? inline(node.children) : blocks(inner, level);
      const span = ["colspan", "rowspan"].map(key => /^\d{1,3}$/.test(attribute(node, key) ?? "") ? ` ${key}="${attribute(node, key)}"` : "").join("");
      return `<${name}${span}>${content}</${name}>`;
    }
    if (name === "section") return `<div${idOf(node)}>${blocks(inner, level + 1)}</div>`;
    return blocks(inner, level);
  }).join("\n");

  const sections: BookSection[] = [];
  const addSection = async (section: MarkupNode, depth: number): Promise<void> => {
    await pause();
    const inner = elements(section), nested = inner.filter(node => localName(node) === "section");
    if (!nested.length || depth >= 2) {
      sections.push({ html: `<div${idOf(section)}>${blocks(inner, 1)}</div>` });
      return;
    }
    const own = blocks(inner.filter(node => localName(node) !== "section"), 1);
    if (own.trim() || attribute(section, "id")) sections.push({ html: `<div${idOf(section)}>${own}</div>` });
    for (const item of nested) await addSection(item, depth + 1);
  };

  const description = childNamed(root, "description"), info = childNamed(description, "title-info");
  const authors = childrenNamed(info, "author").map(author =>
    clean(["first-name", "middle-name", "last-name"].map(name => textOf(childNamed(author, name))).join(" ")) || clean(textOf(childNamed(author, "nickname"))));
  const annotation = childNamed(info, "annotation");
  if (annotation && clean(textOf(annotation))) sections.push({ html: blocks(elements(annotation), 2) });
  for (const body of childrenNamed(root, "body")) await addSection({ ...body, attribs: {} }, 0);

  const cover = imageOf(childNamed(childNamed(info, "coverpage"), "image"));
  return {
    title: clean(textOf(childNamed(info, "book-title"))) || titleFromFile(fileName),
    author: authors.filter(Boolean).join(", ") || UNKNOWN_AUTHOR,
    language: clean(textOf(childNamed(info, "lang"))) || null,
    sections, resources, cover,
  };
}
