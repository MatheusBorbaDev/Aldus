// Small generated books for the format tests (30/11/2026). Text: the opening of "Memórias Póstumas de Brás Cubas" (Machado de Assis,
// 1881, public domain) repeated with numbered paragraphs. The writers below are independent from the app's readers: they follow the
// public format descriptions, so a mistake in a reader is not hidden by the same mistake here. Images come from @napi-rs/canvas.
const JSZip = require('jszip');
const { createCanvas } = require('@napi-rs/canvas');

const OPENING = 'Ao verme que primeiro roeu as frias carnes do meu cadáver dedico como saudosa lembrança estas memórias póstumas.';
const paragraph = (chapter, n) => `Parágrafo ${chapter}.${n}: algum tempo hesitei se devia abrir estas memórias pelo princípio ou pelo fim, isto é, se poria em primeiro lugar o meu nascimento ou a minha morte.`;
const CHAPTERS = ['Óbito do autor', 'O emplasto', 'Genealogia'].map((title, c) => ({ title, paragraphs: Array.from({ length: 24 }, (_, n) => paragraph(c + 1, n + 1)) }));
const TITLE = 'Memórias Póstumas', AUTHOR = 'Machado de Assis';

const u16 = n => Buffer.from([n >> 8 & 255, n & 255]);
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
function image(width, height, color, type = 'image/png', label = '') {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color; c.fillRect(0, 0, width, height);
  if (label) { c.fillStyle = '#000'; c.font = '40px sans-serif'; c.fillText(label, 10, 60); }
  return canvas.toBuffer(type);
}

/** PNG without alpha (canvas always writes alpha): color type 0 gray, 2 RGB or 3 palette. Each row is one solid shade. */
function plainPng(width, height, color, bits, rgb = [200, 40, 40]) {
  const zlib = require('node:zlib');
  const part = (kind, data) => { const body = Buffer.concat([Buffer.from(kind), data]); return Buffer.concat([u32(data.length), body, u32(zlib.crc32(body))]); };
  const rowBytes = Math.ceil(width * (color === 2 ? 3 : 1) * bits / 8);
  const rows = Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), color === 2 ? Buffer.from(Array.from({ length: width }, () => rgb).flat()) : Buffer.alloc(rowBytes, color === 3 ? 0 : 0xff)]));
  const head = Buffer.concat([u32(width), u32(height), Buffer.from([bits, color, 0, 0, 0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), ...(color === 3 ? [part('PLTE', Buffer.from([...rgb, 0, 0, 0]))] : []), part('IDAT', zlib.deflateSync(Buffer.concat(rows))), part('IEND', Buffer.alloc(0))]);
}

const txt = () => [OPENING, '', ...CHAPTERS.flatMap((c, i) => [`CAPÍTULO ${i + 1} - ${c.title}`, '', ...c.paragraphs.flatMap(p => [p, ''])])].join('\n');
/** Fixed-width text in Windows-1252, as old public domain collections use. */
function wrappedTxt() {
  const wrap = text => { const out = []; let line = ''; for (const word of text.split(' ')) { if ((line + ' ' + word).trim().length > 70) { out.push(line); line = word; } else line = (line + ' ' + word).trim(); } return [...out, line].join('\r\n'); };
  const text = [wrap(OPENING + ' — “travessão”, aspas… e €.'), '', 'Capítulo I', '', wrap(CHAPTERS[0].paragraphs[0]), '', wrap(CHAPTERS[0].paragraphs[1]), '', 'Verso curto um', 'Verso curto dois', '', wrap(CHAPTERS[0].paragraphs[2]), '', 'Epílogo', '', wrap(CHAPTERS[0].paragraphs[3])].join('\r\n');
  const special = { '—': 0x97, '“': 0x93, '”': 0x94, '…': 0x85, '€': 0x80 };
  return Buffer.from([...text].map(ch => special[ch] ?? ch.charCodeAt(0)));
}

function fb2({ encoding = 'utf-8' } = {}) {
  const png = image(60, 90, '#336699').toString('base64').replace(/(.{76})/g, '$1\n');
  const body = encoding === 'windows-1251' ? '<section><title><p>Глава первая</p></title><p>Мороз и солнце; день чудесный! Ёлка №1.</p></section>'
    : `<section id="parte"><title><p>Parte única</p></title>${CHAPTERS.map((c, i) => `<section id="c${i + 1}"><title><p>Capítulo ${i + 1}</p><p>${c.title}</p></title>${i === 0 ? `<epigraph><p>${OPENING}</p><text-author>Brás &amp; Cubas</text-author></epigraph><p>Texto com <emphasis>ênfase</emphasis>, <strong>negrito</strong> e nota<a l:href="#n1" type="note">1</a>.</p><image l:href="#capa.png"/><poem><stanza><v>Primeiro verso</v><v>Segundo verso</v></stanza></poem><p>Veja o <a l:href="#c3">capítulo três</a>.</p>` : ''}${c.paragraphs.map(p => `<p>${p}</p>`).join('')}</section>`).join('')}</section>`;
  const xml = `<?xml version="1.0" encoding="${encoding}"?>\n<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink"><description><title-info><genre>prose</genre><author><first-name>Machado</first-name><middle-name>de</middle-name><last-name>Assis</last-name></author><book-title>${encoding === 'windows-1251' ? 'Книга' : TITLE}</book-title><coverpage><image l:href="#capa.png"/></coverpage><lang>${encoding === 'windows-1251' ? 'ru' : 'pt'}</lang></title-info></description><body>${body}</body>${encoding === 'windows-1251' ? '' : `<body name="notes"><title><p>Notas</p></title><section id="n1"><title><p>1</p></title><p>Texto da nota.</p></section></body>`}<binary id="capa.png" content-type="image/png">${png}</binary></FictionBook>`;
  if (encoding === 'utf-8') return Buffer.from(xml);
  return Buffer.from([...xml].map(ch => { const v = ch.charCodeAt(0); return v < 128 ? v : ch === 'Ё' ? 0xa8 : ch === 'ё' ? 0xb8 : ch === '№' ? 0xb9 : v - 0x410 + 0xc0; }));
}
async function fb2Zip() { const zip = new JSZip(); zip.file('livro.fb2', fb2()); return zip.generateAsync({ type: 'nodebuffer' }); }

async function docx() {
  const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (content, style = '', extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>${content}</w:p>`;
  const item = (id, text) => p(run(text), '', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`);
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
  const special = [
    p(run('Texto ') + run('negrito', '<w:b/>') + run(' e ') + run('itálico', '<w:i/>') + run(' sem', '<w:b w:val="0"/>') + '<w:r><w:footnoteReference w:id="2"/></w:r>'),
    item(1, 'Primeiro'), item(1, 'Segundo'), item(2, 'Marcador'),
    `<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>${p(run('Célula larga'))}</w:tc></w:tr><w:tr><w:tc>${p(run('A'))}</w:tc><w:tc>${p(run('B'))}</w:tc></w:tr></w:tbl>`,
    p('<w:hyperlink r:id="rLink">' + run('site') + '</w:hyperlink><w:ins>' + run(' inserido') + '</w:ins><w:del><w:r><w:delText>apagado</w:delText></w:r></w:del>' + run('oculto', '<w:vanish/>')),
    p('<w:r><mc:AlternateContent><mc:Choice><w:drawing><a:blip r:embed="rImg"/></w:drawing></mc:Choice><mc:Fallback><w:pict><w:t>duplicado</w:t></w:pict></mc:Fallback></mc:AlternateContent></w:r>'),
  ].join('');
  const body = p(run(TITLE), 'Ttulo') + CHAPTERS.map((c, i) => p(run(`Capítulo ${i + 1}: ${c.title}`), 'Ttulo1') + (i === 0 ? p(run('Seção'), 'Filho') + special : '') + c.paragraphs.map(t => p(run(t))).join('')).join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body}<w:sectPr/></w:body></w:document>`);
  // Style names stay in English inside the file even in a Portuguese Word; the ids do not.
  zip.file('word/styles.xml', `<w:styles ${ns}><w:style w:styleId="Ttulo"><w:name w:val="Title"/></w:style><w:style w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Ttulo2"><w:name w:val="heading 2"/></w:style><w:style w:styleId="Filho"><w:name w:val="Meu estilo"/><w:basedOn w:val="Ttulo2"/></w:style></w:styles>`);
  zip.file('word/numbering.xml', `<w:numbering ${ns}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`);
  zip.file('word/footnotes.xml', `<w:footnotes ${ns}><w:footnote w:id="0">${p(run('separador'))}</w:footnote><w:footnote w:id="2">${p(run('Texto da nota de rodapé.'))}</w:footnote></w:footnotes>`);
  zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImg" Target="media/image1.png"/><Relationship Id="rLink" Target="https://example.org/" TargetMode="External"/></Relationships>');
  zip.file('word/media/image1.png', image(50, 50, '#884422'));
  zip.file('docProps/core.xml', `<cp:coreProperties xmlns:cp="x" xmlns:dc="y"><dc:title>${TITLE}</dc:title><dc:creator>${AUTHOR}</dc:creator><dc:language>pt-BR</dc:language></cp:coreProperties>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- MOBI ----
function palmDb(records, kind = 'BOOKMOBI') {
  const head = Buffer.alloc(78); head.write('Memorias_Postumas', 0, 'latin1'); head.write(kind, 60, 'latin1'); head.writeUInt16BE(records.length, 76);
  let at = 78 + records.length * 8 + 2; const table = [];
  for (const [i, r] of records.entries()) { table.push(u32(at), u32(i * 2)); at += r.length; }
  return Buffer.concat([head, ...table, Buffer.alloc(2), ...records]);
}
/** PalmDOC compression with real back references, escaped bytes and space pairs. */
function palmDocCompress(data) {
  const out = [];
  for (let i = 0; i < data.length;) {
    let best = 0, distance = 0;
    for (let back = 1; back <= Math.min(i, 400); back++) { let n = 0; while (n < 10 && i + n < data.length && data[i + n] === data[i - back + n]) n++; if (n > best) { best = n; distance = back; } }
    if (best >= 3) { const pair = 0x8000 | distance << 3 | best - 3; out.push(pair >> 8, pair & 255); i += best; }
    else if (data[i] === 32 && data[i + 1] >= 0x40 && data[i + 1] < 0x80) { out.push(data[i + 1] ^ 0x80); i += 2; }
    else if (data[i] >= 0x80 || (data[i] >= 1 && data[i] <= 8)) { out.push(1, data[i]); i++; }
    else out.push(data[i++]);
  }
  return Buffer.from(out);
}
/** One 8-bit code per byte value, with a dictionary whose last entry is itself compressed. */
const HUFF = (() => {
  const quick = Buffer.concat(Array.from({ length: 256 }, (_, b) => u32(2 * b << 8 | 0x88)));
  const long = Buffer.concat(Array.from({ length: 64 }, () => u32(0)));
  const huff = Buffer.concat([Buffer.from('HUFF'), u32(24), u32(24), u32(24 + 1024), Buffer.alloc(8), quick, long]);
  const offsets = [], entries = []; let at = 512;
  for (let b = 0; b < 256; b++) { offsets.push(u16(at)); entries.push(Buffer.concat([u16(b === 0x7e ? 2 : 0x8001), b === 0x7e ? Buffer.from('ab') : Buffer.from([b])])); at += entries[b].length; }
  return [huff, Buffer.concat([Buffer.from('CDIC'), u32(16), u32(256), u32(8), ...offsets, ...entries])];
})();

const exthBlock = records => { const body = Buffer.concat(records.map(([type, data]) => Buffer.concat([u32(type), u32(data.length + 8), data]))); const pad = Buffer.alloc((4 - body.length % 4) % 4); return Buffer.concat([Buffer.from('EXTH'), u32(12 + body.length), u32(records.length), body, pad]); };
function header({ compression, textLength, textRecords, version, encoding, exth, title, resourceStart, flags = 0, drm = 0, huff = null, kf8 = null }) {
  const length = 264, block = exthBlock(exth), h = Buffer.alloc(16 + length);
  h.writeUInt16BE(compression, 0); h.writeUInt32BE(textLength, 4); h.writeUInt16BE(textRecords, 8); h.writeUInt16BE(4096, 10); h.writeUInt16BE(drm, 12);
  h.write('MOBI', 16, 'latin1'); h.writeUInt32BE(length, 20); h.writeUInt32BE(2, 24); h.writeUInt32BE(encoding, 28); h.writeUInt32BE(version, 36);
  for (const at of [192, 244, 248, 252, 112]) h.writeUInt32BE(0xffffffff, at);
  h.writeUInt32BE(16 + length + block.length, 84); h.writeUInt32BE(title.length, 88);
  h.writeUInt32BE(resourceStart, 108); h.writeUInt32BE(0x40, 128); h.writeUInt32BE(flags, 240);
  if (huff) { h.writeUInt32BE(huff, 112); h.writeUInt32BE(2, 116); }
  if (kf8) { h.writeUInt32BE(kf8.fdst, 192); h.writeUInt32BE(2, 196); h.writeUInt32BE(kf8.fragments, 248); h.writeUInt32BE(kf8.skeletons, 252); }
  return Buffer.concat([h, block, title, Buffer.alloc(8)]);
}
const chunk = (data, size = 4096) => Array.from({ length: Math.ceil(data.length / size) }, (_, i) => data.subarray(i * size, (i + 1) * size));

/** Old MOBI. `flags: 3` adds trailing data plus multibyte overlap to every text record. */
function mobi({ compression = 2, encoding = 65001, drm = 0, flags = 0 } = {}) {
  const enc = encoding === 1252 ? 'latin1' : 'utf8', bytes = text => Buffer.from(text, enc);
  const chapters = CHAPTERS.map((c, i) => bytes(`<h2>Capítulo ${i + 1}: ${c.title}</h2>${i === 0 ? `<p>${OPENING}</p><p><img recindex="00001"><b>negrito <i>torto</b></i><script>alert(1)</script></p>` : ''}${c.paragraphs.map(p => `<p width="1em">${p}`).join('')}<mbp:pagebreak/>`));
  const start = bytes('<html><head><guide></guide></head><body>'), link = n => bytes(`<p><a filepos=${String(n).padStart(10, '0')}>Ir para o capítulo três</a></p><mbp:pagebreak/>`);
  const target = start.length + link(0).length + chapters[0].length + chapters[1].length;
  const text = Buffer.concat([start, link(target), ...chapters, bytes('</body></html>')]);
  const parts = chunk(text).map(part => {
    const data = compression === 2 ? palmDocCompress(part) : part;
    // Multibyte marker (0 extra bytes), then a 4-byte trailing entry that states its own size.
    return flags === 3 ? Buffer.concat([data, Buffer.from([0]), Buffer.from([65, 66, 67, 0x84])]) : data;
  });
  const huff = compression === 17480 ? HUFF : [];
  const first = 1 + parts.length + huff.length;
  const record0 = header({ compression, textLength: text.length, textRecords: parts.length, version: 6, encoding, title: bytes(TITLE), resourceStart: first, flags, drm, huff: huff.length ? 1 + parts.length : null,
    exth: [[100, bytes(AUTHOR)], [201, u32(1)], [524, Buffer.from('pt-br')]] });
  return palmDb([record0, ...parts, ...huff, image(40, 60, '#aa3333'), image(60, 90, '#33aa33', 'image/jpeg'), Buffer.from([0xe9, 0x8e, 0x0d, 0x0a])]);
}

/** Old MOBI with any HTML (02/12/2026: symbols, entities and old encodings). `html` is a string; 1252 writes one byte per character. */
function mobiHtml(html, { encoding = 65001 } = {}) {
  const cp1252 = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, '™': 0x99, 'Œ': 0x8c, 'œ': 0x9c };
  const bytes = text => encoding === 1252 ? Buffer.from([...text].map(c => cp1252[c] ?? c.charCodeAt(0))) : Buffer.from(text, 'utf8');
  const text = bytes(html), parts = chunk(text).map(palmDocCompress);
  const record0 = header({ compression: 2, textLength: text.length, textRecords: parts.length, version: 6, encoding, title: bytes(TITLE), resourceStart: 1 + parts.length, exth: [[100, bytes(AUTHOR)]] });
  return palmDb([record0, ...parts, image(40, 60, '#aa3333')]);
}

const variable = n => { const out = [n & 127 | 128]; while ((n >>= 7)) out.unshift(n & 127); return Buffer.from(out); };
function indx(entries, tags) {
  const tagx = Buffer.concat([Buffer.from('TAGX'), u32(12 + tags.length * 4), u32(1), ...tags.map(t => Buffer.from(t))]);
  const main = Buffer.alloc(192); main.write('INDX', 0, 'latin1'); main.writeUInt32BE(192, 4); main.writeUInt32BE(1, 24);
  const offsets = [], bodies = []; let at = 192;
  for (const [name, control, values] of entries) { offsets.push(u16(at)); const b = Buffer.concat([Buffer.from([name.length]), Buffer.from(name), Buffer.from([control]), ...values.map(variable)]); bodies.push(b); at += b.length; }
  const data = Buffer.alloc(192); data.write('INDX', 0, 'latin1'); data.writeUInt32BE(192, 4); data.writeUInt32BE(at, 20); data.writeUInt32BE(entries.length, 24);
  return [Buffer.concat([main, tagx]), Buffer.concat([data, ...bodies, Buffer.from('IDXT'), ...offsets])];
}

/** The KF8 records (AZW3): skeletons with two fragments each, one CSS flow, internal links and one image. */
function kf8Parts(firstResource) {
  const pages = CHAPTERS.map((c, i) => {
    const open = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><link href="kindle:flow:0001?mime=text/css" rel="stylesheet"/></head><body><div class="pagina">', close = '</div></body></html>';
    const half = c.paragraphs.length / 2, list = part => part.map(p => `<p class="corpo">${p}</p>`).join('');
    return { open, close, fragments: [`<h1 id="t${i}">Capítulo ${i + 1}: ${c.title}</h1>${i === 0 ? `<p>${OPENING}</p><p><a id="vazio"/>Veja o <a href="kindle:pos:fid:0004:off:0000000000">capítulo três</a>.</p><img src="kindle:embed:0001?mime=image/png" alt="Retrato"/>` : ''}${list(c.paragraphs.slice(0, half))}`, list(c.paragraphs.slice(half))] };
  });
  const size = text => Buffer.byteLength(text), raw = [], skeletons = [], fragments = []; let at = 0, number = 0;
  for (const [i, page] of pages.entries()) {
    const start = at, skeleton = page.open + page.close; raw.push(skeleton); at += size(skeleton);
    skeletons.push([`SKEL${String(i).padStart(10, '0')}`, 0x0a, [2, 2, start, size(skeleton), start, size(skeleton)]]);
    let insert = start + size(page.open), sequence = 0;
    for (const fragment of page.fragments) { raw.push(fragment); fragments.push([String(insert).padStart(10, '0'), 0x0f, [0, i, number++, sequence, size(fragment)]]); insert += size(fragment); sequence += size(fragment); at += size(fragment); }
  }
  const css = '.corpo{text-indent:1em;background:url(kindle:embed:0001)}@font-face{font-family:X;src:url(kindle:embed:0002)}';
  const html = Buffer.from(raw.join('')), text = Buffer.concat([html, Buffer.from(css)]), parts = chunk(text).map(palmDocCompress);
  // Skeleton entries repeat their values twice (tag 1 and tag 6 hold two copies), exactly as Amazon's files do.
  const skel = indx(skeletons, [[1, 1, 3, 0], [6, 2, 12, 0], [0, 0, 0, 1]]);
  const frag = indx(fragments, [[2, 1, 1, 0], [3, 1, 2, 0], [4, 1, 4, 0], [6, 2, 8, 0], [0, 0, 0, 1]]);
  const fdst = Buffer.concat([Buffer.from('FDST'), u32(12), u32(2), u32(0), u32(html.length), u32(html.length), u32(text.length)]);
  const base = 1 + parts.length, records = [...parts, ...frag, ...skel, fdst];
  return { records, record0: header({ compression: 2, textLength: text.length, textRecords: parts.length, version: 8, encoding: 65001, title: Buffer.from(TITLE), resourceStart: firstResource ?? 1 + records.length,
    exth: [[100, Buffer.from('Machado de Assis')], [503, Buffer.from('Memórias Póstumas &amp; Cia')], [524, Buffer.from('pt')], [201, u32(0)]], kf8: { fragments: base, skeletons: base + 2, fdst: base + 4 } }) };
}
function azw3() { const { record0, records } = kf8Parts(); return palmDb([record0, ...records, image(40, 60, '#3355aa')]); }
/** Both versions in one file. The old text says so, to prove which one was read. */
function combined({ breakNew = false } = {}) {
  const text = Buffer.from('<html><body><h1>Versão antiga</h1><p>Texto da versão antiga do arquivo.</p></body></html>');
  const picture = image(40, 60, '#3355aa'), boundary = 4, part = kf8Parts(0xffffffff);
  const record0 = header({ compression: 1, textLength: text.length, textRecords: 1, version: 6, encoding: 65001, title: Buffer.from(TITLE), resourceStart: 2, exth: [[121, u32(boundary)], [100, Buffer.from(AUTHOR)]] });
  const records = breakNew ? part.records.map(r => r.subarray(0, 4).toString('latin1') === 'INDX' ? Buffer.from('XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX') : r) : part.records;
  return palmDb([record0, text, picture, Buffer.from('BOUNDARY'), part.record0, ...records]);
}
/** Mobipocket from before the MOBI header: HTML inside a PalmDOC file. */
function oldestMobi({ drm = 0, html = true } = {}) {
  const text = Buffer.from(html ? `<HTML><HEAD><metadata><dc:Title>Escondido</dc:Title></metadata></HEAD><BODY><h1>Antigo</h1><p>${OPENING}</p></BODY></HTML>` : `${OPENING}\n\nSegundo parágrafo.`, 'latin1');
  const record0 = Buffer.alloc(html ? 200 : 16); record0.writeUInt16BE(1, 0); record0.writeUInt32BE(text.length, 4); record0.writeUInt16BE(1, 8); record0.writeUInt16BE(4096, 10); record0.writeUInt16BE(drm, 12);
  return palmDb([record0, text], 'TEXtREAd');
}

/** Comic pages out of order, with names that only sort right numerically, one wrong extension and macOS leftovers. */
async function cbz({ webp = true } = {}) {
  const zip = new JSZip(), colors = ['#cc2222', '#22aa22', '#2244cc', '#ddaa22'];
  zip.file('Capa/pagina10.png', image(300, 450, colors[3], 'image/png', '4'));
  zip.file('Capa/pagina1.jpg', image(300, 450, colors[0], 'image/jpeg', '1'));
  zip.file('Capa/pagina2.jpg', image(450, 300, colors[1], 'image/png', '2'));
  if (webp) zip.file('Capa/pagina3.webp', image(300, 450, colors[2], 'image/webp', '3'));
  zip.file('__MACOSX/Capa/._pagina1.jpg', 'x'); zip.file('Capa/.oculto.jpg', 'x'); zip.file('ComicInfo.xml', '<ComicInfo/>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

module.exports = { OPENING, CHAPTERS, TITLE, AUTHOR, image, plainPng, txt, wrappedTxt, fb2, fb2Zip, docx, mobi, mobiHtml, azw3, combined, oldestMobi, cbz };
