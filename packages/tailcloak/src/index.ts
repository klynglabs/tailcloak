export {
  defineConfig,
  deserializeConfig,
  loadConfig,
  resolveConfig,
  serializeConfig,
  type ClassMatcher,
  type MergeFunction,
  type ResolvedConfig,
  type TailcloakConfig,
} from "./config.ts";
export { transformCss, type CssTransformOptions, type CssTransformResult } from "./css.ts";
export { combinedName, createNamer, type Namer } from "./hash.ts";
export {
  collectClassSets,
  createPrefilter,
  findClassTargets,
  transformJs,
  type ClassTarget,
  type JsTransformOptions,
  type JsTransformResult,
} from "./js.ts";
export {
  createMergeRuntime,
  MERGE_PACKAGES,
  wrapMergePackage,
  type MergeRuntime,
} from "./merge.ts";
export { obfuscateCss, obfuscateJs, writeIfChanged, type ObfuscateResult } from "./obfuscate.ts";
export {
  collectCombinations,
  findProjectSources,
  isProjectSource,
  type Combinations,
} from "./sources.ts";
export {
  checkTailwind,
  createClassifier,
  findTailwindEntries,
  getClassifier,
  isTailwindStylesheet,
  TAILWIND_IMPORT_RE,
  tailwindEntries,
  type Classifier,
} from "./tailwind.ts";
export { formatMessage } from "./log.ts";
