import JSZip from "jszip";
import { highlightDocxParts } from "@/src/domain/study/highlightDocument";
import { ExportedBook } from "@/src/domain/study/highlightExport";

/** O .docx (03/12/2026) montado neste aparelho, em base64 para salvar ou compartilhar. "[Content_Types].xml" vai primeiro, como o Word espera. */
export async function highlightDocxBase64(books: ExportedBook[], title: string): Promise<string> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(highlightDocxParts(books, title))) zip.file(name, content);
  return zip.generateAsync({ type: "base64", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
