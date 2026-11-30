import type JSZip from "jszip";
import { withAbort } from "@/src/core/utils/cancellation";
import { BookFormatError } from "@/src/domain/import/bookFormats";
import { createPause, decodeXml, IMAGE_EXTENSION, imageType } from "./bytes";
import { BookContent, BookResource, BookSection, imageHref, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { attribute, childNamed, childrenNamed, elements, escapeAttribute, escapeText, findFirst, localName, MarkupNode, parseXml, textOf } from "./markup";

const OFF = /^(?:0|false|off|none)$/i;
interface List { ordered: boolean; id: string }

/**
 * DOCX → capítulos. Mantém títulos, negrito, itálico, listas, tabelas, links, imagens e notas; a aparência do Word (fontes, colunas,
 * caixas) fica de fora, porque quem manda na leitura são os ajustes do leitor. Cada título do nível mais alto começa um capítulo.
 */
export async function docxBook(zip: JSZip, fileName: string, signal?: AbortSignal): Promise<BookContent> {
  const pause = createPause(signal);
  const read = async (path: string): Promise<MarkupNode[]> => {
    const file = zip.file(path);
    return file ? parseXml(decodeXml(await withAbort(file.async("uint8array"), signal))) : [];
  };
  const body = findFirst(await read("word/document.xml"), "body");
  if (!body) throw new BookFormatError("Este arquivo não é um DOCX válido.");

  // Títulos: pelo nome do estilo ("heading 1" em qualquer idioma do Word) ou pelo nível de tópico.
  const levels = new Map<string, number>(), parents = new Map<string, string>();
  for (const style of childrenNamed(findFirst(await read("word/styles.xml"), "styles"), "style")) {
    const id = attribute(style, "styleId");
    if (!id) continue;
    const name = (attribute(childNamed(style, "name"), "val") ?? "").toLowerCase();
    const outline = attribute(childNamed(childNamed(style, "pPr"), "outlineLvl"), "val");
    const numbered = /^heading (\d)$/.exec(name);
    if (name === "title") levels.set(id, 0);
    else if (numbered) levels.set(id, Number(numbered[1]));
    else if (outline !== undefined && /^[0-8]$/.test(outline)) levels.set(id, Number(outline) + 1);
    const parent = attribute(childNamed(style, "basedOn"), "val");
    if (parent) parents.set(id, parent);
  }
  const styleLevel = (id: string | undefined): number | null => {
    for (let current = id, steps = 0; current && steps < 12; current = parents.get(current), steps++) if (levels.has(current)) return levels.get(current)!;
    return null;
  };
  const paragraphLevel = (paragraph: MarkupNode): number | null => {
    const properties = childNamed(paragraph, "pPr"), outline = attribute(childNamed(properties, "outlineLvl"), "val");
    if (!textOf(paragraph).trim()) return null;
    return outline !== undefined && /^[0-8]$/.test(outline) ? Number(outline) + 1 : styleLevel(attribute(childNamed(properties, "pStyle"), "val"));
  };

  const numbering = findFirst(await read("word/numbering.xml"), "numbering");
  const abstracts = new Map(childrenNamed(numbering, "abstractNum").map(item => [attribute(item, "abstractNumId"), item]));
  const bullets = new Set<string>();
  for (const item of childrenNamed(numbering, "num")) {
    const abstract = abstracts.get(attribute(childNamed(item, "abstractNumId"), "val"));
    for (const level of childrenNamed(abstract, "lvl")) {
      if (/^(?:bullet|none)$/.test(attribute(childNamed(level, "numFmt"), "val") ?? "")) bullets.add(`${attribute(item, "numId")}:${attribute(level, "ilvl")}`);
    }
  }
  const links = new Map<string, { target: string; external: boolean }>();
  for (const item of elements(findFirst(await read("word/_rels/document.xml.rels"), "Relationships"))) {
    links.set(attribute(item, "Id") ?? "", { target: attribute(item, "Target") ?? "", external: attribute(item, "TargetMode") === "External" });
  }

  // As imagens usadas são lidas antes, porque a montagem do texto é síncrona.
  const resources: BookResource[] = [], images = new Map<string, string>();
  for (const [id, link] of links) {
    if (link.external || !/\.(?:png|jpe?g|gif|webp|bmp)$/i.test(link.target)) continue;
    await pause();
    const file = zip.file(link.target.startsWith("/") ? link.target.slice(1) : `word/${link.target.replace(/^\.\//, "")}`);
    if (!file) continue;
    const data = await withAbort(file.async("uint8array"), signal), type = imageType(data);
    if (!type) continue;
    const name = `i${String(resources.length + 1).padStart(4, "0")}.${IMAGE_EXTENSION[type]}`;
    resources.push({ name, type, data });
    images.set(id, name);
  }

  const notes: string[] = [];
  let inMain = true;
  const run = (node: MarkupNode): string => {
    const properties = childNamed(node, "rPr");
    const on = (name: string) => { const item = childNamed(properties, name); return !!item && !OFF.test(attribute(item, "val") ?? ""); };
    if (on("vanish")) return "";
    let text = elements(node).map(part => {
      const name = localName(part);
      if (name === "t") return escapeText(textOf(part));
      if (name === "tab") return " ";
      if (name === "br" || name === "cr") return attribute(part, "type") === "page" ? "" : "<br/>";
      if (name === "noBreakHyphen") return "\u2011";
      if ((name === "footnoteReference" || name === "endnoteReference") && inMain) {
        const id = attribute(part, "id");
        if (!id || Number(id) < 1) return "";
        const key = `${name === "footnoteReference" ? "f" : "e"}${id}`;
        if (!notes.includes(key)) notes.push(key);
        return `<sup><a href="#nota-${key}">${notes.indexOf(key) + 1}</a></sup>`;
      }
      if (name === "drawing" || name === "pict" || name === "object") {
        const image = images.get(attribute(findFirst([part], "blip"), "embed") ?? attribute(findFirst([part], "imagedata"), "id") ?? "");
        const described = attribute(findFirst([part], "docPr"), "descr") ?? "";
        return image ? `<img src="${imageHref(image)}" alt="${escapeAttribute(described)}"/>` : "";
      }
      // Versões alternativas do mesmo conteúdo: só uma entra.
      if (name === "AlternateContent") return run({ ...node, children: [...(properties ? [properties] : []), ...elements(childNamed(part, "Choice") ?? childNamed(part, "Fallback"))] });
      return "";
    }).join("");
    if (!text.trim()) return text;
    const position = attribute(childNamed(properties, "vertAlign"), "val");
    if (position === "superscript") text = `<sup>${text}</sup>`;
    if (position === "subscript") text = `<sub>${text}</sub>`;
    if (on("strike") || on("dstrike")) text = `<s>${text}</s>`;
    if (on("u")) text = `<u>${text}</u>`;
    if (on("i")) text = `<em>${text}</em>`;
    if (on("b")) text = `<strong>${text}</strong>`;
    return text;
  };
  const inline = (node: MarkupNode): string => elements(node).map(part => {
    const name = localName(part);
    if (name === "r") return run(part);
    if (name === "bookmarkStart") { const id = attribute(part, "name"); return id && id !== "_GoBack" ? `<a id="${escapeAttribute(id)}"></a>` : ""; }
    if (name === "hyperlink") {
      const anchor = attribute(part, "anchor"), target = links.get(attribute(part, "id") ?? "");
      const href = anchor ? `#${anchor}` : target?.external && /^(?:https?|mailto):/i.test(target.target) ? target.target : null;
      return href ? `<a href="${escapeAttribute(href)}">${inline(part)}</a>` : inline(part);
    }
    if (name === "del" || name === "moveFrom" || name === "pPr") return "";
    return inline(part);
  }).join("");

  const counters = new Map<string, number>();
  let chapterLevel = 1, list: List | null = null;
  const closeList = () => { const open = list; list = null; return open ? open.ordered ? "</ol>" : "</ul>" : ""; };
  const paragraph = (node: MarkupNode): string => {
    const content = inline(node), level = paragraphLevel(node);
    if (level !== null) {
      const tag = `h${level <= chapterLevel ? 1 : Math.min(6, level - chapterLevel + 1)}`;
      return `${closeList()}<${tag}>${content}</${tag}>`;
    }
    const number = childNamed(childNamed(node, "pPr"), "numPr"), numberId = attribute(childNamed(number, "numId"), "val");
    if (numberId && numberId !== "0" && content.trim()) {
      const key = `${numberId}:${attribute(childNamed(number, "ilvl"), "val") ?? "0"}`, ordered = !bullets.has(key);
      let prefix = "";
      if (!list || list.id !== key) {
        prefix = closeList() + (ordered ? `<ol start="${(counters.get(key) ?? 0) + 1}">` : "<ul>");
        list = { ordered, id: key };
      }
      counters.set(key, (counters.get(key) ?? 0) + 1);
      return `${prefix}<li>${content}</li>`;
    }
    return content.trim() ? `${closeList()}<p>${content}</p>` : closeList();
  };
  const block = (node: MarkupNode): string => {
    const name = localName(node);
    if (name === "p") return paragraph(node);
    if (name === "tbl") {
      const before = closeList();
      const rows = childrenNamed(node, "tr").map(row => `<tr>${childrenNamed(row, "tc").map(cell => {
        const span = attribute(childNamed(childNamed(cell, "tcPr"), "gridSpan"), "val");
        return `<td${/^\d{1,3}$/.test(span ?? "") ? ` colspan="${span}"` : ""}>${elements(cell).map(block).join("")}${closeList()}</td>`;
      }).join("")}</tr>`).join("");
      return `${before}<table>${rows}</table>`;
    }
    return name === "sdt" || name === "sdtContent" || name === "ins" || name === "customXml" ? elements(node).map(block).join("") : "";
  };
  // Blocos dentro de controles de conteúdo (sumários, capas) contam como parte do documento.
  const flat = (node: MarkupNode): MarkupNode[] => elements(node).flatMap(item => ["sdt", "sdtContent", "customXml", "ins"].includes(localName(item)) ? flat(item) : [item]);

  const all = flat(body);
  const used = all.filter(node => localName(node) === "p").map(paragraphLevel).filter((level): level is number => level !== null && level > 0);
  chapterLevel = used.length ? Math.min(...used) : 1;
  const sections: BookSection[] = [];
  let current: string[] = [];
  const flush = () => {
    const html = current.join("\n") + closeList();
    if (html.trim()) sections.push({ html });
    current = [];
  };
  for (const node of all) {
    await pause();
    const level = localName(node) === "p" ? paragraphLevel(node) : null;
    if (level !== null && level <= chapterLevel && current.length) flush();
    current.push(block(node));
  }
  flush();

  if (notes.length) {
    inMain = false;
    const sources = {
      f: childrenNamed(findFirst(await read("word/footnotes.xml"), "footnotes"), "footnote"),
      e: childrenNamed(findFirst(await read("word/endnotes.xml"), "endnotes"), "endnote"),
    };
    // Links e imagens dentro das notas usam outra lista de endereços; só o texto entra.
    links.clear(); images.clear();
    const entries = notes.map((key, index) => {
      const note = sources[key[0] as "f" | "e"].find(item => attribute(item, "id") === key.slice(1));
      const content = childrenNamed(note, "p").map(inline).map(item => item.trim()).filter(Boolean).join("<br/>");
      return `<p id="nota-${key}">${index + 1}. ${content}</p>`;
    });
    sections.push({ html: `<h1>Notas</h1>${entries.join("\n")}` });
  }

  const properties = findFirst(await read("docProps/core.xml"), "coreProperties");
  return {
    title: textOf(childNamed(properties, "title")).trim() || titleFromFile(fileName),
    author: textOf(childNamed(properties, "creator")).trim() || UNKNOWN_AUTHOR,
    language: textOf(childNamed(properties, "language")).trim() || null,
    sections, resources,
  };
}
