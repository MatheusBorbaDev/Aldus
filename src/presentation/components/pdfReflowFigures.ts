/**
 * Onde estão as figuras de uma página de PDF, só no site (01/12/2026). Fotos são convertidas direto; desenhos vetoriais, tabelas com linhas,
 * máscaras e imagens em pedaços são recortados da página desenhada. Só geometria: o desenho fica em `pdfReflowImages.ts`.
 * Todas as posições usam o sentido de leitura da página, com `y` contado do topo.
 */

export interface Box { x: number; y: number; width: number; height: number }
export interface Drawing {
  kind: "image" | "painted" | "path" | "rule";
  bounds: Box;
  /** Só em `image`: o que o pdf.js entregou (nome ou dados) e se ela está de pé, sem espelhar nem girar. */
  source?: unknown;
  upright?: boolean;
  /** Ordem em que foi desenhada, para saber se fica por cima ou por baixo do texto. */
  order: number;
}
export interface TextBox { text: string; bounds: Box }
export interface Figure { kind: "image" | "crop" | "scan"; bounds: Box; image?: Drawing; table?: boolean; parts: number; label: TextBox[] }
export interface PageDrawings { drawings: Drawing[]; invisibleText: boolean; firstText: number; lastText: number }
type Ops = Record<string, number>;

/** Menor lado de uma imagem própria e de uma figura recortada, em pontos. */
const SMALL_IMAGE = 24, SMALL_FIGURE = 36, CELL = 6;

export function multiply(first: number[], second: number[]): number[] {
  const [a, b, c, d, e, f] = first, [g, h, i, j, k, l] = second;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

/** Retângulo [x0, y0, x1, y1] passado pela matriz e cortado pela página. */
function boxOf(matrix: number[], [x0, y0, x1, y1]: ArrayLike<number> & Iterable<number>, page: { width: number; height: number }): Box {
  const [a, b, c, d, e, f] = matrix, points = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = points.map(([x]) => Math.max(0, Math.min(page.width, x))), ys = points.map(([, y]) => Math.max(0, Math.min(page.height, y)));
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Segue os comandos da página. `view` é a matriz que leva os pontos do PDF ao sentido de leitura. */
export function readDrawings(operators: ArrayLike<number>, argumentsList: ArrayLike<unknown>, OPS: Ops, view: number[], page: { width: number; height: number }): PageDrawings {
  const drawings: Drawing[] = [], stack: Array<{ matrix: number[]; mode: number }> = [], unit = [0, 0, 1, 1];
  const texts = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
  const painted = new Set([OPS.paintImageMaskXObject, OPS.paintSolidColorImageMask]), unpainted = new Set([OPS.endPath, OPS.clip, OPS.eoClip]);
  let matrix = view, mode = 0, hidden = 0, shown = 0, firstText = Infinity, lastText = -1;
  const pop = () => { const last = stack.pop(); if (last) ({ matrix, mode } = last); };
  for (let order = 0; order < operators.length; order += 1) {
    const op = operators[order], args = (argumentsList[order] ?? []) as unknown[];
    const add = (kind: Drawing["kind"], bounds: Box, more: Partial<Drawing> = {}) => { if (bounds.width > 0 || bounds.height > 0) drawings.push({ kind, bounds, order, ...more }); };
    if (op === OPS.save) stack.push({ matrix, mode });
    else if (op === OPS.restore || op === OPS.paintFormXObjectEnd) pop();
    else if (op === OPS.transform && args.length >= 6) matrix = multiply(matrix, args.slice(0, 6).map(Number));
    else if (op === OPS.paintFormXObjectBegin) {
      stack.push({ matrix, mode });
      const own = args[0] as ArrayLike<number> | null | undefined;
      if (own?.length === 6) matrix = multiply(matrix, Array.from(own));
    } else if (op === OPS.setTextRenderingMode) mode = Number(args[0]);
    else if (texts.has(op)) {
      if (mode === 3 || mode === 7) hidden += 1; else shown += 1;
      firstText = Math.min(firstText, order); lastText = order;
    } else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject || op === OPS.paintXObject) {
      // Na tela, o `y` cresce para baixo: uma imagem de pé tem a largura positiva e a altura negativa.
      const upright = Math.abs(matrix[1]) < 0.01 && Math.abs(matrix[2]) < 0.01 && matrix[0] > 0 && matrix[3] < 0;
      add("image", boxOf(matrix, unit, page), { source: args[0], upright });
    } else if (painted.has(op)) add("painted", boxOf(matrix, unit, page));
    else if (op === OPS.paintImageXObjectRepeat || op === OPS.paintImageMaskXObjectRepeat) {
      // As posições vêm aos pares; a escala é comum (na máscara, vem com duas inclinações no meio).
      const mask = op === OPS.paintImageMaskXObjectRepeat, [sx, kx, ky, sy] = mask ? args.slice(1, 5).map(Number) : [Number(args[1]), 0, 0, Number(args[2])], places = (mask ? args[5] : args[3]) as ArrayLike<number>;
      for (let n = 0; n + 1 < (places?.length ?? 0); n += 2) add("painted", boxOf(multiply(matrix, [sx, kx, ky, sy, places[n], places[n + 1]]), unit, page));
    } else if (op === OPS.paintInlineImageXObjectGroup || op === OPS.paintImageMaskXObjectGroup) {
      const list = (op === OPS.paintInlineImageXObjectGroup ? args[1] : args[0]) as Array<{ transform?: number[] }> | undefined;
      for (const entry of Array.isArray(list) ? list : []) if (entry.transform) add("painted", boxOf(multiply(matrix, entry.transform), unit, page));
    } else if (op === OPS.constructPath && !unpainted.has(Number(args[0]))) {
      const limits = args[2] as ArrayLike<number> | null | undefined;
      if (limits?.length !== 4 || !Array.from(limits).every(Number.isFinite)) continue;
      const bounds = boxOf(matrix, Array.from(limits), page);
      add(Math.min(bounds.width, bounds.height) <= 2 ? "rule" : "path", bounds);
    }
  }
  return { drawings, invisibleText: hidden > 0 && hidden >= shown, firstText, lastText };
}

const area = (box: Box) => box.width * box.height;
const inside = (box: Box, outer: Box, edge = 1) => {
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  return x >= outer.x - edge && x <= outer.x + outer.width + edge && y >= outer.y - edge && y <= outer.y + outer.height + edge;
};
const around = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
};
const touching = (a: Box, b: Box, gap: number) => a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap && a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap;

/** Grupos de células vizinhas marcadas numa grade. Linear, mesmo num mapa com milhares de traços. */
export function connected(marked: Uint8Array, columns: number, rows: number): number[][] {
  const seen = new Uint8Array(marked.length), groups: number[][] = [];
  for (let start = 0; start < marked.length; start += 1) {
    if (!marked[start] || seen[start]) continue;
    const group = [start]; seen[start] = 1;
    for (let at = 0; at < group.length; at += 1) {
      const column = group[at] % columns, row = Math.floor(group[at] / columns);
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1) for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c += 1) {
        const next = r * columns + c;
        if (marked[next] && !seen[next]) { seen[next] = 1; group.push(next); }
      }
    }
    groups.push(group);
  }
  return groups;
}

/** Desenhos próximos formam uma figura só. */
function cluster(drawings: Drawing[], page: { width: number; height: number }): Drawing[][] {
  const columns = Math.ceil(page.width / CELL) + 1, rows = Math.ceil(page.height / CELL) + 1, marked = new Uint8Array(columns * rows);
  for (const { bounds: b } of drawings) for (let row = Math.floor(b.y / CELL); row <= Math.floor((b.y + b.height) / CELL); row += 1) marked.fill(1, row * columns + Math.floor(b.x / CELL), row * columns + Math.floor((b.x + b.width) / CELL) + 1);
  const owner = new Int32Array(marked.length).fill(-1), groups = connected(marked, columns, rows);
  groups.forEach((group, at) => { for (const cell of group) owner[cell] = at; });
  const result: Drawing[][] = groups.map(() => []);
  for (const drawing of drawings) result[owner[Math.floor(drawing.bounds.y / CELL) * columns + Math.floor(drawing.bounds.x / CELL)]].push(drawing);
  return result.filter(group => group.length > 0);
}

/** A foto é a própria página digitalizada: cobre quase tudo, e o texto é invisível ou está por baixo dela. */
export function isScan({ drawings, invisibleText, lastText }: PageDrawings, page: { width: number; height: number }, letters: number): boolean {
  const photos = drawings.filter(drawing => drawing.kind === "image" || drawing.kind === "painted"), total = page.width * page.height;
  return letters >= 24 && photos.reduce((sum, drawing) => sum + area(drawing.bounds), 0) >= total * 0.7
    && (invisibleText || photos.some(photo => photo.order > lastText && area(photo.bounds) >= total * 0.7));
}

/** Figuras da página, de cima para baixo. Numa página digitalizada com texto, elas saem da própria foto (`findScanFigures`). */
export function findFigures(content: PageDrawings, text: TextBox[], page: { width: number; height: number }): Figure[] {
  const total = page.width * page.height, letters = text.reduce((sum, item) => sum + item.text.trim().length, 0);
  if (isScan(content, page, letters)) return [];
  const figures: Figure[] = [], crop = (bounds: Box, parts: number, table = false, label: TextBox[] = []) => figures.push({ kind: "crop", bounds, parts, table, label });
  const large = (box: Box) => area(box) >= total * 0.85, vectors = content.drawings.filter(drawing => drawing.kind !== "image");
  // Página sem texto e com desenho, como uma capa vetorial: a página inteira é a figura.
  if (letters < 24 && !content.drawings.some(drawing => drawing.kind === "image") && vectors.some(drawing => drawing.kind !== "rule") && vectors.length >= 4 && area(around(vectors.map(drawing => drawing.bounds))) >= total * 0.5) {
    crop({ x: 0, y: 0, width: page.width, height: page.height }, vectors.length);
    return figures;
  }
  // Fundos e molduras de página não ligam uma figura à outra. Uma foto de página inteira continua sendo foto.
  for (const image of content.drawings.filter(drawing => drawing.kind === "image" && large(drawing.bounds))) figures.push({ kind: image.upright ? "image" : "crop", bounds: image.bounds, image, parts: 1, label: [] });
  for (const group of cluster(content.drawings.filter(({ bounds }) => !large(bounds)), page)) {
    const images = group.filter(drawing => drawing.kind === "image"), painted = group.filter(drawing => drawing.kind === "painted"), paths = group.filter(drawing => drawing.kind === "path"), rules = group.filter(drawing => drawing.kind === "rule");
    const bounds = around(group.map(drawing => drawing.bounds)), words = text.filter(item => inside(item.bounds, bounds)), count = words.reduce((sum, item) => sum + item.text.trim().length, 0);
    const filled = words.reduce((sum, item) => sum + area(item.bounds), 0) / Math.max(1, area(bounds)), big = bounds.width >= SMALL_FIGURE && bounds.height >= SMALL_FIGURE;
    const across = rules.filter(({ bounds: b }) => b.width > b.height && b.width >= SMALL_FIGURE).length, down = rules.filter(({ bounds: b }) => b.height > b.width && b.height >= 8).length;
    const table = big && images.length === 0 && painted.length === 0 && count > 0 && ((across >= 3 && down >= 2) || across >= 6);
    const pieces = images.some((a, n) => images.some((b, k) => k > n && touching(a.bounds, b.bounds, 1.5)));
    if (images.length > 0 && !pieces && painted.length === 0 && paths.length < 3 && filled < 0.3) {
      for (const image of images) if (image.bounds.width >= SMALL_IMAGE && image.bounds.height >= SMALL_IMAGE) figures.push({ kind: image.upright ? "image" : "crop", bounds: image.bounds, image, parts: 1, label: [] });
    } else if (table) {
      crop(bounds, group.length, true);
    } else if (big && filled < 0.3 && (images.length > 0 || painted.length > 0 || paths.length >= 3 || (paths.length > 0 && rules.length >= 2))) {
      // Os rótulos de um gráfico já aparecem no recorte: viram a descrição dele. Um trecho longo nunca sai do texto.
      crop(bounds, group.length, false, count < 400 && count < letters * 0.3 ? words.filter(item => item.text.trim()) : []);
    } else {
      // Texto por cima: a foto aparece inteira, e o texto continua no lugar dele.
      for (const image of images) if (image.bounds.width >= SMALL_IMAGE && image.bounds.height >= SMALL_IMAGE) figures.push({ kind: image.upright ? "image" : "crop", bounds: image.bounds, image, parts: 1, label: [] });
    }
  }
  return figures.sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
}

/**
 * Figuras dentro de uma página digitalizada que já tem texto: áreas com tinta onde não há texto. `pixels` é a página em RGBA, com `width` pixels de
 * largura; a escala vem de `page`. Sombras finas da borda e sujeira pequena ficam de fora.
 */
export function findScanFigures(pixels: ArrayLike<number>, width: number, height: number, text: TextBox[], page: { width: number; height: number }): Figure[] {
  const scale = width / page.width, size = 8, columns = Math.ceil(page.width / size), rows = Math.ceil(page.height / size), marked = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    let dark = 0, seen = 0;
    const right = Math.min(width, (column + 1) * size * scale), bottom = Math.min(height, (row + 1) * size * scale);
    for (let y = Math.floor(row * size * scale); y < bottom; y += 1) for (let x = Math.floor(column * size * scale); x < right; x += 1) {
      const at = (y * width + x) * 4, light = pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11, color = Math.max(pixels[at], pixels[at + 1], pixels[at + 2]) - Math.min(pixels[at], pixels[at + 1], pixels[at + 2]);
      seen += 1;
      if (light < 170 || color > 70) dark += 1;
    }
    if (seen > 0 && dark / seen >= 0.12) marked[row * columns + column] = 1;
  }
  for (const { bounds: b, text: value } of text) {
    if (!value.trim()) continue;
    for (let row = Math.max(0, Math.floor((b.y - 4) / size)); row <= Math.min(rows - 1, Math.floor((b.y + b.height + 4) / size)); row += 1) marked.fill(0, row * columns + Math.max(0, Math.floor((b.x - 4) / size)), row * columns + Math.min(columns, Math.floor((b.x + b.width + 4) / size) + 1));
  }
  return connected(marked, columns, rows).map((group): { box: Box; cells: number } => {
    const xs = group.map(cell => cell % columns), ys = group.map(cell => Math.floor(cell / columns)), x = Math.min(...xs) * size, y = Math.min(...ys) * size;
    return { box: { x, y, width: Math.min(page.width, (Math.max(...xs) + 1) * size) - x, height: Math.min(page.height, (Math.max(...ys) + 1) * size) - y }, cells: group.length };
  }).filter(({ box, cells }) => box.width >= 56 && box.height >= 56 && cells * size * size >= area(box) * 0.15 && area(box) < page.width * page.height * 0.85)
    .map(({ box }): Figure => ({ kind: "scan", bounds: box, parts: 1, label: [] })).sort((a, b) => a.bounds.y - b.bounds.y);
}

/** Maior tamanho por imagem para o total caber em `budget`. As menores ficam como estão; `Infinity` quando todas cabem. */
export function sizeLimit(sizes: number[], budget: number): number {
  const sorted = [...sizes].sort((a, b) => a - b);
  let left = budget;
  for (let at = 0; at < sorted.length; at += 1) {
    const share = left / (sorted.length - at);
    if (sorted[at] > share) return share;
    left -= sorted[at];
  }
  return Infinity;
}
