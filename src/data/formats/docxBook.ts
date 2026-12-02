import type JSZip from "jszip";
import { withAbort } from "@/src/core/utils/cancellation";
import { BookFormatError } from "@/src/domain/import/bookFormats";
import { createPause, decodeXml, IMAGE_EXTENSION, imageType } from "./bytes";
import { BookContent, BookResource, BookSection, imageHref, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { attribute, childNamed, childrenNamed, elements, escapeAttribute, escapeText, findFirst, localName, MarkupNode, parseXml, textOf } from "./markup";

const OFF = /^(?:0|false|off|none)$/i;
interface List { ordered: boolean; id: string }

// Revisão de 02/12/2026 (pedido do dono: símbolos e espaços corretos). Caracteres de `w:sym`: a fonte Symbol põe letras gregas e
// sinais de matemática no lugar das letras; a Wingdings, marcadores. Só os sinais conhecidos; um desconhecido sai, como antes.
const SYMBOL_LETTERS = "ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ";
const SYMBOL_EXTRA: Record<number, string> = {
  0x22: "∀", 0x24: "∃", 0x27: "∋", 0x2a: "∗", 0x2d: "−", 0x40: "≅", 0x5c: "∴", 0x5e: "⊥", 0x7e: "∼", 0xa2: "′", 0xa3: "≤", 0xa5: "∞", 0xa7: "♣",
  0xa8: "♦", 0xa9: "♥", 0xaa: "♠", 0xab: "↔", 0xac: "←", 0xad: "↑", 0xae: "→", 0xaf: "↓", 0xb0: "°", 0xb1: "±", 0xb2: "″", 0xb3: "≥", 0xb4: "×",
  0xb5: "∝", 0xb6: "∂", 0xb7: "•", 0xb8: "÷", 0xb9: "≠", 0xba: "≡", 0xbb: "≈", 0xbc: "…", 0xc4: "⊗", 0xc5: "⊕", 0xc6: "∅", 0xc7: "∩", 0xc8: "∪",
  0xc9: "⊃", 0xca: "⊇", 0xcc: "⊂", 0xcd: "⊆", 0xce: "∈", 0xcf: "∉", 0xd0: "∠", 0xd1: "∇", 0xd5: "∏", 0xd6: "√", 0xd7: "⋅", 0xd8: "¬", 0xd9: "∧",
  0xda: "∨", 0xdb: "⇔", 0xdc: "⇐", 0xdd: "⇑", 0xde: "⇒", 0xdf: "⇓", 0xe0: "◊", 0xe5: "∑", 0xf2: "∫",
};
const WINGDINGS: Record<number, string> = { 0x4a: "☺", 0x4c: "☹", 0x6c: "●", 0x6e: "■", 0x71: "❑", 0x76: "❖", 0xa7: "▪", 0xd8: "➢", 0xfb: "✗", 0xfc: "✓" };
function symbolText(font: string | undefined, value: string | undefined): string {
  if (!value || !/^[0-9a-f]{1,4}$/i.test(value)) return "";
  let code = Number.parseInt(value, 16);
  if (code >= 0xf000) code -= 0xf000;
  const name = (font ?? "").toLowerCase();
  if (name.startsWith("symbol")) {
    if (code >= 0x41 && code <= 0x5a) return SYMBOL_LETTERS[code - 0x41];
    if (code >= 0x61 && code <= 0x7a) return SYMBOL_LETTERS[code - 0x61].toLowerCase().replace("ϑ", "ϕ").replace("ς", "ϖ");
    return SYMBOL_EXTRA[code] ?? (code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : "");
  }
  if (name.startsWith("wingdings")) return WINGDINGS[code] ?? "";
  return code >= 0x20 && !(code >= 0x7f && code < 0xa0) ? String.fromCharCode(code) : "";
}
const LIST_TYPES: Record<string, string> = { lowerLetter: "a", upperLetter: "A", lowerRoman: "i", upperRoman: "I" };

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
  const bullets = new Set<string>(), listTypes = new Map<string, string>();
  for (const item of childrenNamed(numbering, "num")) {
    const abstract = abstracts.get(attribute(childNamed(item, "abstractNumId"), "val"));
    for (const level of childrenNamed(abstract, "lvl")) {
      const format = attribute(childNamed(level, "numFmt"), "val") ?? "", key = `${attribute(item, "numId")}:${attribute(level, "ilvl")}`;
      if (/^(?:bullet|none)$/.test(format)) bullets.add(key);
      // "a) b) c)" e "I. II." continuam com letras e romanos, em vez de virar 1. 2. 3.
      if (LIST_TYPES[format]) listTypes.set(key, LIST_TYPES[format]);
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
    // "Todas em maiúsculas" do Word muda só a aparência; no livro convertido, a palavra fica escrita como era vista.
    const caps = on("caps");
    let text = elements(node).map(part => {
      const name = localName(part);
      if (name === "t") return escapeText(caps ? textOf(part).toLocaleUpperCase() : textOf(part));
      if (name === "sym") return escapeText(symbolText(attribute(part, "font"), attribute(part, "char")));
      if (name === "tab") return " ";
      if (name === "br" || name === "cr") return attribute(part, "type") === "page" ? "" : "<br/>";
      // H\u00edfen comum: o U+2011 falta em v\u00e1rias fontes de leitura e apareceria como um quadrado.
      if (name === "noBreakHyphen") return "-";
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
  let chapterLevel = 1, list: List | null = null, sceneBreaks = false, pendingBreak = false, lastWasText = false;
  const closeList = () => { const open = list; list = null; return open ? open.ordered ? "</ol>" : "</ul>" : ""; };
  const paragraph = (node: MarkupNode): string => {
    const content = inline(node), level = paragraphLevel(node);
    if (level !== null) {
      pendingBreak = false; lastWasText = false;
      const tag = `h${level <= chapterLevel ? 1 : Math.min(6, level - chapterLevel + 1)}`;
      return `${closeList()}<${tag}>${content}</${tag}>`;
    }
    const number = childNamed(childNamed(node, "pPr"), "numPr"), numberId = attribute(childNamed(number, "numId"), "val");
    if (numberId && numberId !== "0" && content.trim()) {
      const key = `${numberId}:${attribute(childNamed(number, "ilvl"), "val") ?? "0"}`, ordered = !bullets.has(key);
      let prefix = "";
      if (!list || list.id !== key) {
        const type = listTypes.get(key);
        prefix = closeList() + (ordered ? `<ol start="${(counters.get(key) ?? 0) + 1}"${type ? ` type="${type}"` : ""}>` : "<ul>");
        list = { ordered, id: key };
      }
      counters.set(key, (counters.get(key) ?? 0) + 1);
      return `${prefix}<li>${content}</li>`;
    }
    if (!content.trim()) {
      // Linha vazia entre parágrafos: é a quebra de cena do autor, salvo quando o documento põe uma depois de cada parágrafo.
      if (sceneBreaks && lastWasText) pendingBreak = true;
      return closeList();
    }
    const spacer = pendingBreak ? "<p>&#160;</p>" : "";
    pendingBreak = false; lastWasText = true;
    return `${closeList()}${spacer}<p>${content}</p>`;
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
  const textParagraphs = all.filter(node => localName(node) === "p" && textOf(node).trim()).length;
  const blankParagraphs = all.filter(node => localName(node) === "p" && !textOf(node).trim() && !findFirst([node], "drawing") && !findFirst([node], "pict")).length;
  sceneBreaks = blankParagraphs > 0 && blankParagraphs < textParagraphs * 0.4;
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
