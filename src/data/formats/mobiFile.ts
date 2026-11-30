import { BookFormatError, DRM_MESSAGE } from "@/src/domain/import/bookFormats";
import { binaryString, concatBytes } from "./bytes";

/**
 * Leitura do contêiner MOBI/AZW3 (PalmDB), escrita a partir da descrição pública do formato (MobileRead Wiki), sem código de terceiros.
 * Só leitura: um arquivo com DRM é recusado antes de qualquer descompressão.
 */
const BROKEN = "Este arquivo MOBI ou AZW3 está incompleto ou corrompido.";
export const NONE = 0xffffffff;
const MAX_TEXT = 256 * 1024 * 1024;

export class Bytes {
  private readonly view: DataView;
  constructor(readonly data: Uint8Array) { this.view = new DataView(data.buffer, data.byteOffset, data.byteLength); }
  u8(at: number): number { this.check(at, 1); return this.data[at]; }
  u16(at: number): number { this.check(at, 2); return this.view.getUint16(at); }
  u32(at: number): number { this.check(at, 4); return this.view.getUint32(at); }
  /** Campo opcional: cabeçalhos antigos são menores. */
  u32or(at: number, fallback: number): number { return at + 4 <= this.data.length ? this.view.getUint32(at) : fallback; }
  magic(at: number, length = 4): string { return binaryString(this.data.subarray(at, at + length)); }
  private check(at: number, length: number) { if (at < 0 || at + length > this.data.length) throw new BookFormatError(BROKEN); }
}

export interface MobiHeader {
  /** Registro onde este cabeçalho começa (0, ou o limite do KF8 num arquivo combinado). */
  start: number;
  compression: number;
  textRecords: number;
  encoding: number;
  version: number;
  resourceStart: number;
  trailingFlags: number;
  huff: number;
  huffCount: number;
  fdst: number;
  fdstCount: number;
  fragments: number;
  skeletons: number;
  title: Uint8Array;
  exth: Map<number, Uint8Array[]>;
}

export class MobiFile {
  readonly kind: string;
  private readonly offsets: number[] = [];
  constructor(private readonly bytes: Uint8Array) {
    const file = new Bytes(bytes);
    this.kind = file.magic(60, 8);
    const count = file.u16(76);
    for (let i = 0; i < count; i++) this.offsets.push(file.u32(78 + i * 8));
    this.offsets.push(bytes.length);
    if (!count || this.offsets.some((offset, i) => offset > bytes.length || (i > 0 && offset < this.offsets[i - 1]))) throw new BookFormatError(BROKEN);
  }
  get count(): number { return this.offsets.length - 1; }
  record(index: number): Uint8Array {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) throw new BookFormatError(BROKEN);
    return this.bytes.subarray(this.offsets[index], this.offsets[index + 1]);
  }

  /** Compressão e quantidade de registros do texto; recusa DRM. Vale também para o PalmDOC simples (`TEXtREAd`). */
  palmDoc(): { compression: number; textRecords: number } {
    const record = new Bytes(this.record(0));
    // No PalmDOC simples (16 bytes) esse campo é outra coisa; os Mobipocket antigos têm cabeçalho maior e já usavam DRM.
    if ((this.kind === "BOOKMOBI" || record.data.length > 16) && record.u16(12) !== 0) throw new BookFormatError(DRM_MESSAGE);
    return { compression: record.u16(0), textRecords: record.u16(8) };
  }

  header(start: number): MobiHeader {
    const record = new Bytes(this.record(start));
    if (record.magic(16) !== "MOBI") throw new BookFormatError(BROKEN);
    if (record.u16(12) !== 0) throw new BookFormatError(DRM_MESSAGE);
    const length = record.u32(20), version = record.u32(36), kf8 = version >= 8;
    const within = (at: number, fallback: number) => at + 4 <= length + 16 ? record.u32or(at, fallback) : fallback;
    const exth = new Map<number, Uint8Array[]>();
    if ((within(128, 0) & 0x40) !== 0) {
      const base = 16 + length;
      if (record.magic(base) === "EXTH") {
        let at = base + 12;
        for (let left = record.u32(base + 8); left > 0; left--) {
          const type = record.u32(at), size = record.u32(at + 4);
          if (size < 8 || at + size > record.data.length) break;
          exth.set(type, [...(exth.get(type) ?? []), record.data.subarray(at + 8, at + size)]);
          at += size;
        }
      }
    }
    const titleAt = within(84, 0), titleLength = within(88, 0);
    return {
      start, version, exth,
      compression: record.u16(0), textRecords: record.u16(8),
      encoding: record.u32(28),
      resourceStart: within(108, NONE),
      huff: within(112, NONE), huffCount: within(116, 0),
      trailingFlags: within(240, 0),
      fdst: kf8 ? within(192, NONE) : NONE, fdstCount: kf8 ? within(196, 0) : 0,
      fragments: kf8 ? within(248, NONE) : NONE, skeletons: kf8 ? within(252, NONE) : NONE,
      title: record.data.subarray(titleAt, titleAt + titleLength),
    };
  }

  /** Texto completo, descomprimido. `pause` devolve a vez à tela entre os registros. */
  async text(header: Pick<MobiHeader, "start" | "compression" | "textRecords" | "trailingFlags" | "huff" | "huffCount">, pause: () => Promise<void>): Promise<Uint8Array> {
    const decompress = header.compression === 1 ? (data: Uint8Array) => data
      : header.compression === 2 ? palmDocDecompress
        : header.compression === 17480 ? this.huffmanReader(header.start, header.huff, header.huffCount)
          : null;
    if (!decompress) throw new BookFormatError(BROKEN);
    const parts: Uint8Array[] = [];
    let total = 0;
    for (let i = 1; i <= header.textRecords; i++) {
      await pause();
      const part = decompress(withoutTrailing(this.record(header.start + i), header.trailingFlags));
      total += part.length;
      if (total > MAX_TEXT) throw new BookFormatError("Este livro é grande demais para ser convertido.");
      parts.push(part);
    }
    return concatBytes(parts);
  }

  /** HUFF/CDIC: tabela de códigos mais dicionários, cujas entradas também podem estar comprimidas. */
  private huffmanReader(start: number, huffIndex: number, count: number): (data: Uint8Array) => Uint8Array {
    if (huffIndex === NONE || count < 2) throw new BookFormatError(BROKEN);
    const huff = new Bytes(this.record(start + huffIndex));
    if (huff.magic(0) !== "HUFF") throw new BookFormatError(BROKEN);
    const first = huff.u32(8), second = huff.u32(12);
    const quick = Array.from({ length: 256 }, (_, i) => huff.u32(first + i * 4));
    const minimum = [0], maximum = [0];
    for (let i = 0; i < 32; i++) { minimum.push(huff.u32(second + i * 8)); maximum.push(huff.u32(second + i * 8 + 4)); }
    const dictionary: Array<{ data: Uint8Array; ready: boolean }> = [];
    for (let i = 1; i < count; i++) {
      const cdic = new Bytes(this.record(start + huffIndex + i));
      if (cdic.magic(0) !== "CDIC") throw new BookFormatError(BROKEN);
      const base = cdic.u32(4), entries = cdic.u32(8), bits = cdic.u32(12);
      const here = Math.min(2 ** Math.min(bits, 24), entries - dictionary.length);
      for (let k = 0; k < here; k++) {
        const at = base + cdic.u16(base + k * 2), info = cdic.u16(at);
        dictionary.push({ data: cdic.data.subarray(at + 2, at + 2 + (info & 0x7fff)), ready: (info & 0x8000) !== 0 });
      }
    }
    const read = (data: Uint8Array, depth: number): Uint8Array => {
      if (depth > 20) throw new BookFormatError(BROKEN);
      const out: Uint8Array[] = [], total = data.length * 8;
      for (let position = 0; position < total;) {
        const byte = position >> 3, shift = position & 7;
        // 32 bits a partir da posição; depois do fim valem zero.
        let word = 0;
        for (let k = 0; k < 4; k++) word = word * 256 + (data[byte + k] ?? 0);
        const bits = shift ? ((word << shift) | ((data[byte + 4] ?? 0) >> (8 - shift))) >>> 0 : word;
        const entry = quick[bits >>> 24];
        let length = entry & 0x1f, top = entry >>> 8;
        if (!length) throw new BookFormatError(BROKEN);
        if (entry & 0x80) top = entry >>> 8;
        else {
          while (length < 33 && (bits >>> (32 - length)) < minimum[length]) length++;
          if (length > 32) throw new BookFormatError(BROKEN);
          top = maximum[length];
        }
        position += length;
        if (position > total) break;
        const word2 = dictionary[top - (bits >>> (32 - length))];
        if (!word2) throw new BookFormatError(BROKEN);
        if (!word2.ready) { word2.ready = true; word2.data = read(word2.data, depth + 1); }
        out.push(word2.data);
      }
      return concatBytes(out);
    };
    return data => read(data, 0);
  }

  /** Tabela INDX: nome e marcas de cada entrada. Os textos longos (CNCX) não são usados aqui. */
  index(start: number): Array<{ name: string; tags: Map<number, number[]> }> {
    const main = new Bytes(this.record(start));
    if (main.magic(0) !== "INDX") throw new BookFormatError(BROKEN);
    const headerLength = main.u32(4), records = main.u32(24);
    if (main.magic(headerLength) !== "TAGX") throw new BookFormatError(BROKEN);
    const tagxLength = main.u32(headerLength + 4), controls = main.u32(headerLength + 8);
    const table: Array<[tag: number, values: number, mask: number, end: number]> = [];
    for (let at = headerLength + 12; at + 4 <= headerLength + tagxLength; at += 4) table.push([main.u8(at), main.u8(at + 1), main.u8(at + 2), main.u8(at + 3)]);
    const out: Array<{ name: string; tags: Map<number, number[]> }> = [];
    for (let r = 1; r <= records; r++) {
      const record = new Bytes(this.record(start + r));
      if (record.magic(0) !== "INDX") throw new BookFormatError(BROKEN);
      const idxt = record.u32(20), entries = record.u32(24);
      for (let e = 0; e < entries; e++) {
        const from = record.u16(idxt + 4 + e * 2), nameLength = record.u8(from);
        const control = from + 1 + nameLength;
        out.push({ name: record.magic(from + 1, nameLength), tags: readTags(record, control, controls, table) });
      }
    }
    return out;
  }
}

/** Número de tamanho variável: 7 bits por byte, e o bit alto marca o último. */
function variable(bytes: Bytes, at: number): [value: number, size: number] {
  let value = 0;
  for (let size = 1; size <= 4; size++) {
    const byte = bytes.u8(at + size - 1);
    value = value * 128 + (byte & 0x7f);
    if (byte & 0x80) return [value, size];
  }
  return [value, 4];
}

function readTags(record: Bytes, control: number, controls: number, table: ReadonlyArray<readonly [number, number, number, number]>): Map<number, number[]> {
  const pending: Array<{ tag: number; values: number; count: number | null; size: number | null }> = [];
  let controlByte = 0, at = control + controls;
  for (const [tag, values, mask, end] of table) {
    if (end === 1) { controlByte++; continue; }
    const value = record.u8(control + controlByte) & mask;
    if (!value) continue;
    let bits = 0, shift = 0;
    for (let rest = mask; rest; rest >>= 1) bits += rest & 1;
    while (!((mask >> shift) & 1)) shift++;
    // Todos os bits ligados (e mais de um) significam que o tamanho em bytes vem escrito antes dos valores.
    if (value === mask && bits > 1) {
      const [size, used] = variable(record, at);
      at += used;
      pending.push({ tag, values, count: null, size });
    } else pending.push({ tag, values, count: value >> shift, size: null });
  }
  const tags = new Map<number, number[]>();
  for (const { tag, values, count, size } of pending) {
    const list: number[] = [];
    const end = size === null ? null : at + size;
    for (let i = 0; end === null ? i < (count ?? 0) * values : at < end; i++) {
      const [value, used] = variable(record, at);
      at += used;
      list.push(value);
    }
    tags.set(tag, list);
  }
  return tags;
}

/** Dados extras no fim de cada registro de texto, descritos pelas marcas do cabeçalho; não fazem parte do livro. */
function withoutTrailing(data: Uint8Array, flags: number): Uint8Array {
  let end = data.length;
  for (let rest = (flags & 0xffff) >> 1; rest; rest >>= 1) {
    if (!(rest & 1) || end <= 0) continue;
    let size = 0;
    for (let i = Math.max(0, end - 4); i < end; i++) {
      if (data[i] & 0x80) size = 0;
      size = size * 128 + (data[i] & 0x7f);
    }
    end -= size;
  }
  if (flags & 1 && end > 0) end -= (data[end - 1] & 3) + 1;
  return data.subarray(0, Math.max(0, end));
}

function palmDocDecompress(data: Uint8Array): Uint8Array {
  let out = new Uint8Array(8192), length = 0;
  const push = (byte: number) => {
    if (length === out.length) { const bigger = new Uint8Array(out.length * 2); bigger.set(out); out = bigger; }
    out[length++] = byte;
  };
  for (let i = 0; i < data.length;) {
    const byte = data[i++];
    if (byte === 0 || (byte >= 9 && byte < 0x80)) push(byte);
    else if (byte < 9) for (let k = 0; k < byte && i < data.length; k++) push(data[i++]);
    else if (byte >= 0xc0) { push(32); push(byte ^ 0x80); }
    else {
      const pair = (byte << 8) | (data[i++] ?? 0), distance = (pair & 0x3fff) >> 3, count = (pair & 7) + 3;
      if (!distance || distance > length) throw new BookFormatError(BROKEN);
      for (let k = 0; k < count; k++) push(out[length - distance]);
    }
  }
  return out.slice(0, length);
}
