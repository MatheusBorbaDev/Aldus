const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("wasm", "epub");

// Local archives contain copies of app/src and isolated test dependencies. They
// are not runtime sources and must not enter Metro's file map or module search.
const existingBlockList = config.resolver.blockList;
const projectRootPattern = __dirname.split(/[\\/]/)
  .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\\\/]");
config.resolver.blockList = [
  ...(Array.isArray(existingBlockList) ? existingBlockList : existingBlockList ? [existingBlockList] : []),
  /(?:^|[\\/])\.expo[\\/](?:eas-archive-[^\\/]+|saas-tools|saas-homologation|auth-test-tools|layout-test|redmi-qa|dev[\\/]logs)(?:[\\/]|$)/,
  // Gradle updates these directories while Metro runs. Expo's relative default
  // exclusions do not cover all absolute Windows/module build paths.
  /(?:^|[\\/])android[\\/](?:build|\.gradle|\.cxx|\.kotlin|app[\\/]build)(?:[\\/]|$)/,
  /(?:^|[\\/])\.browser-[^\\/]+(?:[\\/]|$)/,
  // Only this project's export/delivery archives, never dependency runtime folders.
  new RegExp("^(?:" + projectRootPattern + "[\\\\/]|\\.[\\\\/])?(?:dist|artifacts)(?:[\\\\/]|$)"),
];

// Site (30/11/2026): a pdf-lib usa a tslib 1.x, cujo arquivo escolhido na Web ("import") lê um `default` que não existe e derrubava
// TODOS os conversores de livros ao carregar. A versão em módulos da mesma tslib não tem esse problema. O Android já usa a pdf-lib
// em CommonJS e não passa por aqui. Conferido no export por test-web-build e, com TXT e CBZ de verdade, por test:csp:web.
const pdfLib = path.dirname(require.resolve("pdf-lib/package.json"));
const pdfLibTslib = path.join(path.dirname(require.resolve("tslib", { paths: [pdfLib] })), "tslib.es6.js");
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => platform === "web" && name === "tslib" && path.normalize(context.originModulePath).startsWith(pdfLib + path.sep)
  ? { type: "sourceFile", filePath: pdfLibTslib }
  : (resolveRequest ?? context.resolveRequest)(context, name, platform);

module.exports = config;
