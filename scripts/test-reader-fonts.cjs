// Fontes extras do leitor (03/12/2026; Pro, liberadas no beta): os arquivos OFL estão no app com a licença ao lado, o @font-face é
// montado uma vez por família (falha não fica guardada), só com base64 limpo, e cada fonte do painel tem arquivo e nome de família.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  let reads = 0, fail = false;
  const load = require('./community-test-loader.cjs')({
    react: { useEffect() {}, useState: value => [value, () => undefined] },
    '@/src/presentation/services/readerFontData': { readFontAssetBase64: async asset => { reads++; if (fail) throw Error('x'); return 'QUJD' + asset + '\n"bad'; } },
    '@/assets/fonts/reader/AtkinsonHyperlegible-Regular.ttf': 1, '@/assets/fonts/reader/AtkinsonHyperlegible-Bold.ttf': 2, '@/assets/fonts/reader/AtkinsonHyperlegible-Italic.ttf': 3,
    '@/assets/fonts/reader/Lora.ttf': 4, '@/assets/fonts/reader/Lora-Italic.ttf': 5, '@/assets/fonts/reader/Literata.ttf': 6, '@/assets/fonts/reader/Literata-Italic.ttf': 7,
    '@/assets/fonts/reader/EBGaramond.ttf': 8, '@/assets/fonts/reader/EBGaramond-Italic.ttf': 9,
  });
  const fonts = load('src/presentation/services/readerFonts.ts');
  const tokens = load('src/theme/tokens.ts');

  // Cada fonte Pro do painel tem nome de família, arquivos e amostra; as de sempre não carregam nada.
  for (const key of tokens.PRO_READER_FONTS) {
    const family = tokens.fontFamilies[key];
    assert.ok(fonts.READER_FONT_FILES[family]?.length >= 2, 'arquivos de ' + family);
    assert.ok(fonts.READER_FONT_FILES[family].some(file => file.style === 'italic'), 'itálico de ' + family);
    assert.ok(fonts.READER_FONT_SAMPLES[family], 'amostra de ' + family);
  }
  assert.deepEqual([...tokens.PRO_READER_FONTS].sort(), ['atkinson', 'garamond', 'literata', 'lora']);
  assert.equal(await fonts.readerFontFace('Georgia'), null); assert.equal(await fonts.readerFontFace('Verdana'), null); assert.equal(reads, 0);

  // @font-face: família e estilos certos, base64 sem nada que saia da regra CSS, uma leitura por família.
  const css = await fonts.readerFontFace('Lora');
  assert.equal(reads, 2); assert.equal(await fonts.readerFontFace('Lora'), css); assert.equal(reads, 2, 'a mesma família não é lida de novo');
  assert.equal((css.match(/@font-face\{/g) || []).length, 2);
  assert.match(css, /font-family:"Lora";font-style:normal;font-weight:400 700;font-display:block;src:url\(data:font\/ttf;base64,QUJD4bad\) format\("truetype"\)/);
  assert.match(css, /font-style:italic/); assert.doesNotMatch(css, /\n"bad|"bad/, 'o base64 não fecha a regra');
  assert.equal(fonts.fontFaceCss('A"}<b>', [{ style: 'normal', weight: '400', base64: 'QQ==' }]).includes('font-family:"Ab"'), true, 'nome de família limpo');
  fail = true; assert.equal(await fonts.readerFontFace('Literata'), null); fail = false;
  assert.match(await fonts.readerFontFace('Literata'), /font-family:"Literata"/, 'depois de uma falha, tenta de novo');
  assert.equal((await fonts.readerFontFace('Atkinson Hyperlegible')).match(/@font-face/g).length, 3, 'Atkinson: normal, negrito e itálico');

  // Os arquivos: TrueType de verdade, do tamanho baixado, e a licença OFL de cada família ao lado.
  const dir = 'assets/fonts/reader';
  const expected = { 'AtkinsonHyperlegible-Regular.ttf': 54348, 'AtkinsonHyperlegible-Bold.ttf': 55256, 'AtkinsonHyperlegible-Italic.ttf': 54892, 'Lora.ttf': 212196, 'Lora-Italic.ttf': 221232,
    'Literata.ttf': 955132, 'Literata-Italic.ttf': 902728, 'EBGaramond.ttf': 851176, 'EBGaramond-Italic.ttf': 754468 };
  for (const [name, size] of Object.entries(expected)) {
    const bytes = fs.readFileSync(path.join(dir, name)); assert.equal(bytes.length, size, name); assert.equal(bytes.readUInt32BE(0), 0x00010000, name + ' é TrueType');
  }
  for (const license of ['AtkinsonHyperlegible-OFL.txt', 'Lora-OFL.txt', 'Literata-OFL.txt', 'EBGaramond-OFL.txt']) assert.match(fs.readFileSync(path.join(dir, license), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/, license);

  // A página do livro: só aceita fonte embutida, ganha o @font-face sem recarregar e refaz a paginação com a última tipografia.
  const doc = fs.readFileSync('src/presentation/components/EpubReaderDocument.ts', 'utf8');
  assert.match(doc, /font-src data:;/); assert.match(doc, /window\.updateFontFace = function\(css\)/); assert.match(doc, /if \(lastTypographyOptions\) window\.updateTypography\(lastTypographyOptions\)/);
  const { readerCssFontFamily } = require('./community-test-loader.cjs')({ '@/src/utils/epubOpenMetrics': { epubDiagnosticConsole: { log() {} } } })('src/presentation/components/EpubReaderDocument.ts');
  assert.equal(readerCssFontFamily('Lora'), '"Lora", Georgia, serif'); assert.equal(readerCssFontFamily('EB Garamond'), '"EB Garamond", Georgia, serif');
  assert.equal(readerCssFontFamily('Atkinson Hyperlegible'), '"Atkinson Hyperlegible", Verdana, sans-serif', 'sem o arquivo, cai numa sem serifa');
  for (const viewer of ['src/presentation/components/EpubPageViewer.web.tsx', 'src/presentation/components/EpubPageViewer.native.tsx']) assert.match(fs.readFileSync(viewer, 'utf8'), /updateFontFace/, viewer);
  console.log('PASS reader fonts: Atkinson Hyperlegible, Lora, Literata e EB Garamond com arquivos OFL conferidos (tamanho, TrueType, licença); @font-face uma vez por família, base64 limpo, nova tentativa após falha; reservas certas sem o arquivo; página recebe a fonte sem recarregar. Sem aparelho.');
})().catch(error => { console.error(error); process.exitCode = 1; });
