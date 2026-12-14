import { ExportedBook, ExportedHighlight, SENTENCES_TITLE } from "@/src/domain/study/highlightExport";

/**
 * Grifos e notas em Word (.docx) e PDF (03/12/2026, grátis). O mesmo conteúdo do Markdown: título, autor, capítulo, trecho, nota, cor e
 * data, e as notas dos marcadores. Nada é cortado nem estimado. O texto da pessoa e do livro é sempre escapado: nunca vira marcação.
 */
export type DocumentBlock =
  | { kind: "title" | "book" | "author" | "chapter" | "quote" | "note" | "meta" | "place" | "bookmarkNote"; text: string }
  | { kind: "rule" };

const pad = (value: number) => String(value).padStart(2, "0");
function localDate(value: number | null): string {
  if (value === null) return "";
  const date = new Date(value);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const details = (item: ExportedHighlight) => [item.color && `Cor: ${item.color}`, localDate(item.createdAt)].filter(Boolean).join(" · ");

export function documentBlocks(books: ExportedBook[]): DocumentBlock[] {
  const blocks: DocumentBlock[] = books.length > 1 ? [{ kind: "title", text: "Grifos e notas" }] : [];
  for (const book of books) {
    blocks.push({ kind: "book", text: book.title || "Livro sem título" });
    if (book.author) blocks.push({ kind: "author", text: book.author });
    if (book.sentences?.length) {
      blocks.push({ kind: "chapter", text: SENTENCES_TITLE });
      for (const item of book.sentences) blocks.push({ kind: "place", text: item.chapter || "Sem capítulo registrado" }, { kind: "bookmarkNote", text: item.text });
    }
    let chapter: string | null = null;
    for (const item of book.highlights) {
      if (item.chapter !== chapter) { chapter = item.chapter; blocks.push({ kind: "chapter", text: chapter || "Sem capítulo registrado" }); }
      blocks.push({ kind: "quote", text: item.text });
      if (item.note) blocks.push({ kind: "note", text: item.note });
      if (details(item)) blocks.push({ kind: "meta", text: details(item) });
      blocks.push({ kind: "rule" });
    }
    if (book.bookmarkNotes.length) {
      blocks.push({ kind: "chapter", text: "Notas dos marcadores" });
      for (const item of book.bookmarkNotes) {
        const place = [...new Set([item.name, item.place].filter(Boolean))].join(" · ");
        if (place) blocks.push({ kind: "place", text: place });
        blocks.push({ kind: "bookmarkNote", text: item.note });
        if (item.createdAt !== null) blocks.push({ kind: "meta", text: localDate(item.createdAt) });
        blocks.push({ kind: "rule" });
      }
    }
  }
  return blocks;
}

/** Caracteres que o XML não aceita (controle) saem; o resto é escapado. */
const xmlText = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f￾￿]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Página para imprimir como PDF: tipografia de livro, quebras de linha da pessoa mantidas, sem script nem recurso externo. */
export function highlightHtml(books: ExportedBook[], title: string): string {
  const tags: Record<string, string> = { title: "h1", book: "h2", author: "p", chapter: "h3", quote: "blockquote", note: "p", meta: "p", place: "p", bookmarkNote: "p" };
  const body = documentBlocks(books).map(block => {
    if (block.kind === "rule") return "<hr/>";
    const lines = xmlText(block.text).split("\n").join("<br/>");
    const prefix = block.kind === "note" ? "<strong>Nota:</strong> " : "";
    return `<${tags[block.kind]} class="${block.kind}">${prefix}${lines}</${tags[block.kind]}>`;
  }).join("\n");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${xmlText(title)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>@page{margin:2cm}body{font-family:Georgia,'Times New Roman',serif;color:#1c1c1c;line-height:1.5;font-size:12pt;margin:0}
h1{font-size:20pt;margin:0 0 12pt}h2{font-size:17pt;margin:18pt 0 2pt;break-after:avoid}h3{font-size:13pt;margin:14pt 0 6pt;break-after:avoid}
.author{font-style:italic;margin:0 0 10pt}blockquote{margin:6pt 0;padding-left:10pt;border-left:3px solid #b9a27a;break-inside:avoid}
.note,.bookmarkNote{margin:4pt 0}.place{font-weight:bold;margin:6pt 0 2pt}.meta{color:#666;font-size:10pt;margin:2pt 0}hr{border:0;border-top:1px solid #ddd;margin:10pt 0}</style>
</head><body>
${body}
</body></html>`;
}

/** Parágrafos com quebras de linha da pessoa (versos, diálogos). */
function run(text: string, props = ""): string {
  const lines = xmlText(text).split("\n").map((line, index) => `${index ? "<w:br/>" : ""}<w:t xml:space="preserve">${line}</w:t>`).join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${lines}</w:r>`;
}

/** Arquivos de um .docx mínimo e válido (Word, LibreOffice, Google Docs): estilos de título, citação e nota. */
export function highlightDocxParts(books: ExportedBook[], title: string): Record<string, string> {
  const style: Record<string, string> = { title: "Title", book: "Heading1", author: "Author", chapter: "Heading2", quote: "Quote", note: "Normal", meta: "Meta", place: "Place", bookmarkNote: "Normal" };
  const body = documentBlocks(books).map(block => {
    if (block.kind === "rule") return `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="DDDDDD"/></w:pBdr></w:pPr></w:p>`;
    const content = block.kind === "note" ? run("Nota: ", "<w:b/>") + run(block.text) : run(block.text);
    return `<w:p><w:pPr><w:pStyle w:val="${style[block.kind]}"/></w:pPr>${content}</w:p>`;
  }).join("");
  const font = `<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia" w:eastAsia="Georgia"/>`;
  const styleXml = (id: string, name: string, ppr: string, rpr: string) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  return {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    "docProps/core.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>Aldus Reader</dc:creator><dc:language>pt-BR</dc:language></cp:coreProperties>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
      + styleXml("Title", "Title", `<w:spacing w:after="240"/>`, `<w:b/><w:sz w:val="40"/>`)
      + styleXml("Heading1", "heading 1", `<w:keepNext/><w:spacing w:before="360" w:after="40"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:sz w:val="34"/>`)
      + styleXml("Heading2", "heading 2", `<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/>`, `<w:b/><w:sz w:val="26"/>`)
      + styleXml("Author", "Autor", `<w:spacing w:after="200"/>`, `<w:i/>`)
      + styleXml("Quote", "Quote", `<w:keepLines/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="B9A27A"/></w:pBdr><w:ind w:left="240"/>`, ``)
      + styleXml("Place", "Marcador", `<w:spacing w:before="120"/>`, `<w:b/>`)
      + styleXml("Meta", "Detalhes", ``, `<w:color w:val="666666"/><w:sz w:val="20"/>`)
      + `</w:styles>`,
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
}
