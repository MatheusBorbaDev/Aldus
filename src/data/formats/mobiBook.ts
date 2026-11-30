import { BookFormatError } from "@/src/domain/import/bookFormats";
import { binaryString, concatBytes, createPause, decodeText, IMAGE_EXTENSION, imageType } from "./bytes";
import { BookContent, BookResource, BookSection, imageHref, sectionFile, titleFromFile, UNKNOWN_AUTHOR } from "./epubBuilder";
import { attribute, findFirst, MarkupNode, parseHtml, serialize } from "./markup";
import { Bytes, MobiFile, MobiHeader, NONE } from "./mobiFile";
import { txtBook } from "./txtBook";

const EXTH = { author: 100, boundary: 121, cover: 201, title: 503, language: 524 };
const externalLink = (href: string) => /^(?:https?|mailto):/i.test(href) ? href : null;

/**
 * MOBI e AZW3 sem DRM → capítulos. Num arquivo que traz as duas versões, usa a mais nova (KF8). Fontes embutidas e áudio/vídeo ficam de
 * fora. Se a parte KF8 estiver quebrada, a versão antiga do mesmo arquivo é usada.
 */
export async function mobiBook(bytes: Uint8Array, fileName: string, signal?: AbortSignal): Promise<BookContent> {
  const pause = createPause(signal);
  const file = new MobiFile(bytes);
  const simple = file.palmDoc();
  if (file.kind === "TEXtREAd") {
    const header: MobiHeader = {
      start: 0, version: 1, ...simple, encoding: 1252, resourceStart: simple.textRecords + 1, trailingFlags: 0, huff: NONE, huffCount: 0,
      fdst: NONE, fdstCount: 0, fragments: NONE, skeletons: NONE, title: new Uint8Array(0), exth: new Map(),
    };
    const text = await file.text(header, pause);
    // Os Mobipocket mais antigos guardam HTML; os PalmDOC comuns, texto puro.
    return /^\s*<(?:!doctype|html|\?xml|head|body)/i.test(binaryString(text.subarray(0, 200))) ? oldBook(file, header, fileName, pause) : txtBook(text, fileName);
  }
  const main = file.header(0);
  const boundaryData = main.exth.get(EXTH.boundary)?.[0];
  const boundary = boundaryData?.length === 4 ? new Bytes(boundaryData).u32(0) : NONE;
  if (main.version >= 8) return newBook(file, main, main, fileName, pause);
  if (boundary !== NONE && boundary > 0 && boundary < file.count) {
    try {
      const modern = file.header(boundary);
      if (modern.version >= 8) return await newBook(file, modern, main, fileName, pause);
    } catch (error) {
      if (!(error instanceof BookFormatError)) throw error;
    }
  }
  return oldBook(file, main, fileName, pause);
}

const decode = (header: MobiHeader, data: Uint8Array) => decodeText(data, header.encoding === 1252 ? "windows-1252" : "utf-8");

/** Imagens do livro, guardadas só quando usadas. O índice começa em zero no primeiro recurso. */
class Images {
  readonly resources: BookResource[] = [];
  private readonly names = new Map<number, string | null>();
  constructor(private readonly file: MobiFile, private readonly start: number) {}
  name(index: number): string | null {
    if (this.start === NONE || !Number.isInteger(index) || index < 0 || this.start + index >= this.file.count) return null;
    if (!this.names.has(index)) {
      const data = this.file.record(this.start + index), type = imageType(data);
      const name = type ? `i${String(index + 1).padStart(4, "0")}.${IMAGE_EXTENSION[type]}` : null;
      if (type && name) this.resources.push({ name, type, data });
      this.names.set(index, name);
    }
    return this.names.get(index)!;
  }
}

/** Título, autoria, idioma e capa. Num arquivo combinado, o cabeçalho antigo completa o que faltar no novo. */
function finish(header: MobiHeader, main: MobiHeader, fileName: string, images: Images, sections: BookSection[], css?: string): BookContent {
  const values = (type: number) => (header.exth.get(type) ?? main.exth.get(type) ?? []).map(item => decode(header, item).trim()).filter(Boolean);
  const plain = (value: string) => value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\u0000/g, "").trim();
  const coverData = (header.exth.get(EXTH.cover) ?? main.exth.get(EXTH.cover))?.[0];
  const cover = coverData?.length === 4 ? images.name(new Bytes(coverData).u32(0)) : null;
  return {
    title: plain(values(EXTH.title)[0] ?? decode(header, header.title)) || titleFromFile(fileName),
    author: values(EXTH.author).map(plain).join(", ") || UNKNOWN_AUTHOR,
    language: values(EXTH.language)[0] ?? null,
    sections, resources: images.resources, cover, css,
  };
}

/** MOBI antigo: um HTML só, com links por posição em bytes (`filepos`) e imagens por número (`recindex`). */
async function oldBook(file: MobiFile, header: MobiHeader, fileName: string, pause: () => Promise<void>): Promise<BookContent> {
  const raw = await file.text(header, pause);
  const ascii = binaryString(raw);
  const targets = new Set<number>();
  for (const match of ascii.matchAll(/\bfilepos\s*=\s*["']?0*(\d{1,10})/gi)) {
    const target = Number(match[1]);
    if (target > 0 && target < raw.length) targets.add(target);
  }
  // As âncoras entram nos bytes, antes de decodificar, para as posições continuarem valendo.
  const parts: Uint8Array[] = [];
  let previous = 0;
  for (const target of [...targets].sort((a, b) => a - b)) {
    let at = target;
    const opened = ascii.lastIndexOf("<", at - 1);
    if (opened >= 0 && ascii.lastIndexOf(">", at - 1) < opened) at = opened;
    if (at < previous) at = previous;
    const marker = `<a id="filepos${target}"></a>`;
    parts.push(raw.subarray(previous, at), Uint8Array.from(marker, char => char.charCodeAt(0)));
    previous = at;
  }
  parts.push(raw.subarray(previous));
  await pause();
  const images = new Images(file, header.resourceStart);
  const sections: BookSection[] = [];
  for (const piece of decode(header, concatBytes(parts)).split(/<\s*\/?\s*mbp:pagebreak\b[^>]*>/i)) {
    await pause();
    const html = serialize(parseHtml(piece), {
      image: node => {
        const name = images.name(Number.parseInt(attribute(node, "recindex") ?? "", 10) - 1);
        return name ? imageHref(name) : null;
      },
      link: node => {
        const position = attribute(node, "filepos"), href = attribute(node, "href");
        if (position) return `#filepos${Number.parseInt(position, 10)}`;
        return href ? externalLink(href) : null;
      },
    });
    if (html.trim()) sections.push({ html });
  }
  return finish(header, header, fileName, images, sections);
}

/** KF8 (AZW3): esqueletos de página mais fragmentos inseridos em posições conhecidas; CSS em trechos separados. */
async function newBook(file: MobiFile, header: MobiHeader, main: MobiHeader, fileName: string, pause: () => Promise<void>): Promise<BookContent> {
  const raw = await file.text(header, pause);
  const flows: Uint8Array[] = [];
  if (header.fdst !== NONE && header.fdstCount > 1) {
    const table = new Bytes(file.record(header.start + header.fdst));
    if (table.magic(0) === "FDST") {
      for (let i = 0; i < table.u32(8); i++) flows.push(raw.subarray(table.u32(12 + i * 8), table.u32(16 + i * 8)));
    }
  }
  const text = flows[0] ?? raw;
  const skeletons = header.skeletons === NONE ? [] : file.index(header.start + header.skeletons).map(entry => ({
    fragments: entry.tags.get(1)?.[0] ?? 0, offset: entry.tags.get(6)?.[0] ?? 0, length: entry.tags.get(6)?.[1] ?? 0,
  }));
  const fragments = header.fragments === NONE ? [] : file.index(header.start + header.fragments).map(entry => ({
    insert: Number.parseInt(entry.name, 10), length: entry.tags.get(6)?.[1] ?? 0,
  }));

  const pages: Uint8Array[] = [], fragmentPage: number[] = [];
  let next = 0;
  for (const skeleton of skeletons) {
    await pause();
    let page = text.subarray(skeleton.offset, skeleton.offset + skeleton.length);
    let from = skeleton.offset + skeleton.length;
    for (let i = 0; i < skeleton.fragments && next < fragments.length; i++, next++) {
      const fragment = fragments[next], at = Math.max(0, Math.min(page.length, fragment.insert - skeleton.offset));
      page = concatBytes([page.subarray(0, at), text.subarray(from, from + fragment.length), page.subarray(at)]);
      from += fragment.length;
      fragmentPage.push(pages.length);
    }
    pages.push(page);
  }
  if (!pages.length) pages.push(text);

  // Num arquivo combinado, as imagens são as mesmas do começo do arquivo, contadas pelo cabeçalho antigo.
  const images = new Images(file, main.resourceStart !== NONE ? main.resourceStart : header.resourceStart);
  const embedded = (href: string) => {
    const match = /^kindle:embed:([0-9A-V]+)/i.exec(href);
    const name = match ? images.name(Number.parseInt(match[1], 32) - 1) : null;
    return name ? imageHref(name) : null;
  };
  const cssFlows = new Set<number>();
  const sections: BookSection[] = [];
  for (const page of pages) {
    await pause();
    const source = decode(header, page);
    for (const match of source.matchAll(/kindle:flow:([0-9A-V]+)\?mime=text\/css/gi)) cssFlows.add(Number.parseInt(match[1], 32));
    const nodes: MarkupNode[] = parseHtml(source.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, ""));
    const body = findFirst(nodes, "body");
    sections.push({ html: serialize(body?.children ?? nodes, {
      image: node => embedded(attribute(node, "src") ?? attribute(node, "href") ?? ""),
      link: node => {
        const href = attribute(node, "href") ?? "";
        const position = /^kindle:pos:fid:([0-9A-V]+)/i.exec(href);
        if (!position) return externalLink(href);
        const target = fragmentPage[Number.parseInt(position[1], 32)];
        return target === undefined ? null : sectionFile(target);
      },
    }) });
  }
  // Estilos do livro, sem fontes nem endereços: o resto é aparência de texto (recuos, alinhamento, capitulares).
  const css = [...cssFlows].sort((a, b) => a - b).map(index => flows[index] ? decode(header, flows[index]) : "").join("\n")
    .replace(/@font-face\s*\{[^}]*\}/gi, "").replace(/@import[^;]*;/gi, "").replace(/url\([^)]*\)/gi, "none");
  return finish(header, main, fileName, images, sections, css);
}
