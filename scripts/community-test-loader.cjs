const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
// Simuladores de 'react-native' sem `Platform.select` (21/12/2026): os papéis de texto de `src/ui/tokens.ts` escolhem a família da
// letra por plataforma; o carregador completa o simulador com o `select` do React Native, pela plataforma simulada (padrão: site).
// O `select` lê `OS` na hora da chamada: suítes que trocam a plataforma no meio continuam valendo; o objeto do teste não é copiado.
function addPlatformSelect(rn) {
  if (!rn || typeof rn !== 'object' || typeof rn.Platform?.select === 'function') return;
  if (!rn.Platform) { if (Object.isExtensible(rn)) rn.Platform = { OS: 'web' }; else return; }
  if (!Object.isExtensible(rn.Platform)) return;
  const platform = rn.Platform;
  platform.select = options => { const OS = platform.OS ?? 'web'; return options[OS] ?? (OS !== 'web' ? options.native : undefined) ?? options.default; };
}
module.exports = function makeLoader(overrides = {}) {
  if (Object.hasOwn(overrides, 'react-native')) addPlatformSelect(overrides['react-native']);
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // A folder import (e.g. `@/src/ui`) resolves to its index module.
      const inferred = [file + '.ts', file + '.tsx', path.join(file, 'index.ts'), path.join(file, 'index.tsx')]
        .find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (inferred) file = inferred;
    }
    if (cache.has(file)) return cache.get(file).exports;
    if (file.endsWith('.json')) return require(file);
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    // Layout PC × celular (23/11/2026): suítes de componente rodam como celular, salvo override explícito.
    const resolve = name => Object.hasOwn(overrides, name) ? overrides[name] : name === '@/src/presentation/layout/useFormFactor' ? { useFormFactor: () => 'phone' } : name.startsWith('@/') ? load(name.slice(2)) : name.startsWith('.') ? load(path.resolve(path.dirname(file), name)) : require(name);
    new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
    return module.exports;
  }
  return load;
};
