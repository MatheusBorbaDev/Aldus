// "Carregar mais" de catálogo OPDS com link "next" relativo (auditoria 08/12/2026, M24): o endereço da próxima página é resolvido contra a
// página que foi buscada, e a seguinte contra ela; link que não é HTTP(S) não vira "Carregar mais". Rede simulada; não prova fontes reais.
const assert = require('node:assert/strict');
const load = require('./community-test-loader.cjs')({});
const { SearchBooksUseCase } = load('src/domain/usecases/SearchBooksUseCase.ts');
const { UserSourceSearchPlugin } = load('src/data/scraping/UserSourceSearchPlugin.ts');

const feed = next => `<feed xmlns="http://www.w3.org/2005/Atom">${next ? `<link rel="next" type="application/atom+xml" href="${next}"/>` : ''}`
  + '<entry><title>Dom Casmurro</title><author><name>Machado de Assis</name></author>'
  + '<link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="/livros/dom-casmurro.epub"/></entry></feed>';

(async () => {
  const plugin = new UserSourceSearchPlugin({ id: 'acervo', name: 'Acervo da escola', url: 'https://acervo.example.org/opds/catalogo', kind: 'opds', enabled: true, createdAt: 1 });
  const pages = {
    'https://acervo.example.org/opds/catalogo?q=machado': feed('busca?q=machado&amp;page=2'),
    'https://acervo.example.org/opds/busca?q=machado&page=2': feed('?q=machado&amp;page=3'),
    'https://acervo.example.org/opds/busca?q=machado&page=3': feed('javascript:alert(1)'),
  };
  const requests = [];
  const fetcher = { getText: async url => { requests.push(url); if (!(url in pages)) throw new Error(`Invalid URL: ${url}`); return pages[url]; } };
  const search = new SearchBooksUseCase([plugin], fetcher, { canFetch: async () => true }, { waitFor: async () => {} }, { validate: async link => link }, { save: async () => {} });

  const first = await search.executeDetailed('machado', [plugin], {});
  assert.equal(first.sources[0].status, 'success');
  assert.equal(first.sources[0].nextPageUrl, 'https://acervo.example.org/opds/busca?q=machado&page=2', 'relativo à página buscada');
  const second = await search.executeDetailed('machado', [plugin], { [plugin.name]: first.sources[0].nextPageUrl });
  assert.equal(second.sources[0].status, 'success', 'a segunda página abre');
  assert.equal(requests.at(-1), 'https://acervo.example.org/opds/busca?q=machado&page=2');
  assert.equal(second.sources[0].nextPageUrl, 'https://acervo.example.org/opds/busca?q=machado&page=3', 'a seguinte resolve contra a segunda');
  const third = await search.executeDetailed('machado', [plugin], { [plugin.name]: second.sources[0].nextPageUrl });
  assert.equal(third.sources[0].status, 'success');
  assert.equal(third.sources[0].nextPageUrl, null, 'link que não é HTTP(S) não vira "Carregar mais"');
  console.log('PASS opds next page: link "next" relativo resolvido contra a página buscada (2ª e 3ª páginas abrem); link que não é HTTP(S) não pagina. Rede simulada (M24).');
})().catch(error => { console.error(error); process.exitCode = 1; });
