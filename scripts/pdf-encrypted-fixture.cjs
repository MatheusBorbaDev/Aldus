// PDF protegido por senha gerado aqui (Standard Security Handler, R2, RC4 40 bits), com texto sintético. Só para testes.
const crypto = require('node:crypto');
// RC4 à mão (o OpenSSL 3 do Node não o oferece por padrão).
function rc4(key, data) {
  const S = [...Array(256).keys()]; let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + S[i] + key[i % key.length]) & 255; [S[i], S[j]] = [S[j], S[i]]; }
  const out = Buffer.alloc(data.length); let i = 0; j = 0;
  for (let n = 0; n < data.length; n++) { i = (i + 1) & 255; j = (j + S[i]) & 255; [S[i], S[j]] = [S[j], S[i]]; out[n] = data[n] ^ S[(S[i] + S[j]) & 255]; }
  return out;
}
const md5 = data => crypto.createHash('md5').update(data).digest();

exports.encryptedPdf = function encryptedPdf(password = 'senha', { pages = 1, lines = 0 } = {}) {
  const pad = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const padded = text => Buffer.concat([Buffer.from(text, 'latin1'), pad]).subarray(0, 32);
  const O = rc4(md5(padded('dono')).subarray(0, 5), padded(password)), P = Buffer.alloc(4); P.writeInt32LE(-44);
  const id = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  const key = md5(Buffer.concat([padded(password), O, P, id])).subarray(0, 5), hex = b => '<' + b.toString('hex') + '>';
  const pageAt = n => 5 + n * 2;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, n) => `${pageAt(n)} 0 R`).join(' ')}] /Count ${pages} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Filter /Standard /V 1 /R 2 /O ${hex(O)} /U ${hex(rc4(key, pad))} /P -44 >>`];
  for (let n = 0; n < pages; n++) {
    const text = `BT /F1 20 Tf 40 680 Td (Pagina protegida ${n + 1}) Tj /F1 12 Tf ${Array.from({ length: lines }, (_, l) => `0 -24 Td (Linha ${l + 1} da pagina ${n + 1}, com palavras comuns para a extracao do texto.) Tj`).join(' ')} ET`;
    const number = pageAt(n) + 1, suffix = Buffer.from([number & 255, number >> 8, 0, 0, 0]);
    const stream = rc4(md5(Buffer.concat([key, suffix])).subarray(0, 10), Buffer.from(text, 'latin1'));
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 750] /Resources << /Font << /F1 3 0 R >> >> /Contents ${number} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream.toString('latin1')}\nendstream`);
  }
  let body = '%PDF-1.4\n'; const offsets = [];
  objects.forEach((object, index) => { offsets.push(body.length); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [${hex(id)} ${hex(id)}] >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
};
