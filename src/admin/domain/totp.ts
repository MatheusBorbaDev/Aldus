/**
 * Código de 6 números calculado a partir da chave do autenticador (RFC 6238: SHA-1, 30 segundos), como o Google Authenticator faz. Pedido do
 * dono em 02/12/2026: colar a chave em vez de digitar o código. Roda só no aparelho, em JavaScript puro (o Android não tem WebCrypto); a chave
 * nunca é guardada nem enviada, e o servidor continua conferindo o código com a mesma regra.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A chave em bytes. Aceita espaços, hífens e minúsculas; `null` quando não é uma chave de autenticador. */
export function decodeKey(value: string): Uint8Array | null {
  const clean = value.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  // As chaves do Supabase têm 32 letras (160 bits); menos de 16 (80 bits) não é chave de autenticador.
  if (clean.length < 16 || clean.length > 128 || /[^A-Z2-7]/.test(clean)) return null;
  const bytes: number[] = [];
  let buffer = 0, bits = 0;
  for (const letter of clean) {
    buffer = (buffer << 5) | ALPHABET.indexOf(letter);
    bits += 5;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >>> bits) & 255); }
  }
  return Uint8Array.from(bytes);
}

function sha1(message: Uint8Array): Uint8Array {
  const length = message.length, total = Math.ceil((length + 9) / 64) * 64, data = new Uint8Array(total);
  data.set(message); data[length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(total - 8, Math.floor((length * 8) / 2 ** 32)); view.setUint32(total - 4, (length * 8) >>> 0);
  let [a0, b0, c0, d0, e0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Uint32Array(80), rotate = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  for (let block = 0; block < total; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotate(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = [a0, b0, c0, d0, e0];
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const next = (rotate(a, 5) + f + e + k + w[i]) >>> 0;
      [e, d, c, b, a] = [d, c, rotate(b, 30) >>> 0, a, next];
    }
    [a0, b0, c0, d0, e0] = [(a0 + a) >>> 0, (b0 + b) >>> 0, (c0 + c) >>> 0, (d0 + d) >>> 0, (e0 + e) >>> 0];
  }
  const out = new DataView(new ArrayBuffer(20));
  [a0, b0, c0, d0, e0].forEach((value, i) => out.setUint32(i * 4, value));
  return new Uint8Array(out.buffer);
}

function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha1(key) : key);
  const inner = new Uint8Array(64 + message.length), outer = new Uint8Array(84);
  for (let i = 0; i < 64; i++) { inner[i] = block[i] ^ 0x36; outer[i] = block[i] ^ 0x5c; }
  inner.set(message, 64);
  outer.set(sha1(inner), 64);
  return sha1(outer);
}

/** O código que o autenticador mostraria agora (`time` em milissegundos). `null` quando a chave não é válida. */
export function codeFromKey(key: string, time = Date.now(), digits = 6): string | null {
  const secret = decodeKey(key);
  if (!secret) return null;
  const counter = new Uint8Array(8), view = new DataView(counter.buffer), step = Math.floor(time / 30000);
  view.setUint32(0, Math.floor(step / 2 ** 32)); view.setUint32(4, step >>> 0);
  const hash = hmacSha1(secret, counter), offset = hash[19] & 15;
  const value = (((hash[offset] & 127) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3]) % 10 ** digits;
  return String(value).padStart(digits, "0");
}
