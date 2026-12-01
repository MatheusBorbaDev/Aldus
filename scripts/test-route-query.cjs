// Leitura dos endereços do app (01/12/2026): a versão corrigida da decode-uri-component, a adaptação do Metro no site e no Android e a
// query-string de verdade com acentos, "+", listas e entradas malformadas. Sem rede e sem aparelho.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const shim = path.resolve('src/shims/decodeUriComponent.js'), queryFile = require.resolve('query-string');

const lock = require('../package-lock.json').packages, versions = Object.entries(lock).filter(([name]) => /(?:^|\/)node_modules\/decode-uri-component$/.test(name)).map(([, value]) => value.version);
assert.deepEqual(versions, ['0.5.1'], 'uma só versão, sem as falhas conhecidas');
assert.equal(JSON.parse(fs.readFileSync('node_modules/decode-uri-component/package.json', 'utf8')).version, '0.5.1');

const { resolver } = require('../metro.config.js'), fallback = { type: 'sourceFile', filePath: 'normal' };
const context = originModulePath => ({ originModulePath, resolveRequest: () => fallback });
for (const platform of ['web', 'android']) assert.equal(resolver.resolveRequest(context(queryFile), 'decode-uri-component', platform).filePath, shim, platform);
assert.doesNotMatch(fs.readFileSync(shim, 'utf8').replace(/^\/\/.*$/gm, ''), /require\((?!"decode-uri-component"\))/);

// A query-string real, ligada como o Metro a liga.
const original = Module._resolveFilename;
Module._resolveFilename = function (name, parent, ...rest) { return name === 'decode-uri-component' && parent?.filename === queryFile ? shim : original.call(this, name, parent, ...rest); };
delete require.cache[queryFile];
const query = require('query-string'), plain = value => ({ ...value });
Module._resolveFilename = original;
assert.deepEqual(plain(query.parse('nome=Jo%C3%A3o&busca=a+b%2Bc&tag=1&tag=2&vazio=&nada')), { busca: 'a b+c', nada: null, nome: 'João', tag: ['1', '2'], vazio: '' });
assert.deepEqual(plain(query.parse('?from=%2Fcommunity%2Fclub%2F123&x=%F0%9F%98%80')), { from: '/community/club/123', x: '😀' });
for (const bad of ['a=%', 'a=%E0%A4%A', 'a=%ZZ', 'a=100%']) assert.equal(typeof query.parse(bad).a, 'string', 'entrada malformada não derruba a navegação: ' + bad);
assert.equal(query.stringify({ b: 'é & +', a: 1 }), 'a=1&b=%C3%A9%20%26%20%2B');
for (const part of ['%E0%A4%A', '%', '%EA%']) {
  const start = Date.now(); query.parse('a=' + part.repeat(20000)); assert.ok(Date.now() - start < 4000, 'entrada maliciosa longa não trava: ' + part);
}
console.log('PASS route query: patched decoder in one version, same adapter on web and Android, real query-string with accents, plus signs, lists, malformed and long hostile input.');
