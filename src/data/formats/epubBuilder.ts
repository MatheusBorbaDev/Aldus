import JSZip from "jszip";
import { sha256 } from "@noble/hashes/sha2.js";
import { throwIfAborted, withAbort } from "@/src/core/utils/cancellation";
import { BookFormatError, stripBookExtension } from "@/src/domain/import/bookFormats";
import { escapeAttribute, escapeText } from "./markup";

export interface BookResource { name: string; type: string; data: Uint8Array }
/** `html`: XHTML do corpo, já limpo. O título aparece no sumário do leitor quando o corpo tem um `<h1>`. */
export interface BookSection { html: string }
export interface BookContent {
  title: string;
  author: string;
  language?: string | null;
  sections: BookSection[];
  resources: BookResource[];
  /** Nome do recurso usado como capa. */
  cover?: string | null;
  css?: string;
}

export const UNKNOWN_AUTHOR = "Autor desconhecido";
/** Nome do capítulo dentro do EPUB; as imagens ficam em `../images/`. */
export const sectionFile = (index: number): string => `s${String(index + 1).padStart(4, "0")}.xhtml`;
export const imageHref = (name: string): string => `../images/${name}`;

/** Título a partir do nome do arquivo, quando o livro não traz um. */
export function titleFromFile(fileName: string): string {
  return stripBookExtension(fileName).replace(/_+/g, " ").replace(/\s+/g, " ").trim() || "Sem título";
}

const DEFAULT_CSS = "p{margin:0 0 .6em}img{max-width:100%;height:auto}blockquote{margin:1em 1.5em}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid;padding:.2em .4em;vertical-align:top}";
// Data fixa: o mesmo arquivo sempre gera o mesmo EPUB (aviso de duplicado e cópia da conta).
const FIXED_DATE = new Date(Date.UTC(2000, 0, 1));

/** Capítulo sem `<h1>`: o primeiro subtítulo vira o título do capítulo. */
function withHeading(html: string): string {
  if (/<h1\b/i.test(html)) return html;
  const heading = /<(h[2-6])\b([^>]*)>([\s\S]*?)<\/\1>/i.exec(html);
  if (!heading || !heading[3].replace(/<[^>]+>/g, "").trim()) return html;
  return `${html.slice(0, heading.index)}<h1${heading[2]}>${heading[3]}</h1>${html.slice(heading.index + heading[0].length)}`;
}

/** EPUB 3 sempre igual para a mesma origem. Links `#id` de outro capítulo passam a apontar para o arquivo certo. */
export async function buildEpub(book: BookContent, source: Uint8Array, signal?: AbortSignal): Promise<Uint8Array> {
  throwIfAborted(signal);
  if (!book.sections.some(section => section.html.replace(/<[^>]+>/g, "").replace(/&#160;/g, " ").trim())) {
    throw new BookFormatError("Não há texto para ler neste arquivo.");
  }
  const owners = new Map<string, number>();
  book.sections.forEach((section, index) => {
    for (const match of section.html.matchAll(/\sid="([^"]+)"/g)) if (!owners.has(match[1])) owners.set(match[1], index);
  });
  const language = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(book.language ?? "") ? book.language! : "und";
  const digest = Array.from(sha256(source), byte => byte.toString(16).padStart(2, "0")).join("");
  const zip = new JSZip();
  const add = (name: string, data: string | Uint8Array, stored = false) =>
    zip.file(name, data, { date: FIXED_DATE, createFolders: false, compression: stored ? "STORE" : "DEFLATE" });
  add("mimetype", "application/epub+zip", true);
  add("META-INF/container.xml", '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const items: string[] = [], spine: string[] = [], contents: string[] = [];
  const page = (title: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}"><head><title>${escapeText(title)}</title><link rel="stylesheet" type="text/css" href="../style.css"/></head><body>${body}</body></html>`;
  book.sections.forEach((section, index) => {
    const file = sectionFile(index);
    const html = withHeading(section.html).replace(/ href="#([^"]+)"/g, (whole, id: string) => {
      const owner = owners.get(id);
      return owner === undefined ? "" : owner === index ? whole : ` href="${sectionFile(owner)}#${id}"`;
    });
    const label = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    add(`OEBPS/text/${file}`, page(book.title, html));
    items.push(`<item id="s${index + 1}" href="text/${file}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="s${index + 1}"/>`);
    contents.push(`<li><a href="${file}">${label || `Capítulo ${index + 1}`}</a></li>`);
  });
  add("OEBPS/text/nav.xhtml", page("Sumário", `<nav epub:type="toc"><ol>${contents.join("")}</ol></nav>`));
  add("OEBPS/style.css", `${DEFAULT_CSS}\n${book.css ?? ""}`);
  book.resources.forEach((resource, index) => {
    add(`OEBPS/images/${resource.name}`, resource.data, true);
    items.push(`<item id="r${index + 1}" href="images/${escapeAttribute(resource.name)}" media-type="${escapeAttribute(resource.type)}"${resource.name === book.cover ? ' properties="cover-image"' : ""}/>`);
  });
  add("OEBPS/content.opf", `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:aldus:converted:${digest}</dc:identifier><dc:title>${escapeText(book.title)}</dc:title><dc:creator>${escapeText(book.author)}</dc:creator><dc:language>${language}</dc:language><meta property="dcterms:modified">2000-01-01T00:00:00Z</meta></metadata><manifest><item id="nav" href="text/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${items.join("")}</manifest><spine>${spine.join("")}</spine></package>`);
  return withAbort(zip.generateAsync({ type: "uint8array", compression: "DEFLATE", platform: "DOS" }), signal);
}
