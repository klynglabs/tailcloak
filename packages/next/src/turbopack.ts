import { createRequire } from "node:module";

export type TurbopackRules = Record<string, unknown>;

interface Loaders {
  js: unknown;
  css: unknown;
  prefilter: RegExp;
}

const SOURCE_GLOB = "*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}";
const CSS_GLOB = "*.css";
const CSS_PREFILTER = /@import|@tailwind/;

export function nextMajor(root: string): number {
  const require = createRequire(import.meta.filename);
  const file = require.resolve("next/package.json", { paths: [root, import.meta.dirname] });
  return Number.parseInt(require(file).version, 10);
}

function addRule(rules: TurbopackRules, glob: string, rule: unknown) {
  const existing = rules[glob];
  rules[glob] = existing ? [existing, rule].flat() : rule;
}

// Next 15 allows one rule per glob: loaders, or nested conditions where the first match applies.
function appendLoader(rule: any, loader: unknown): unknown {
  if (!rule) return { loaders: [loader] };
  if (Array.isArray(rule)) return { loaders: [...rule, loader] };
  if (rule.loaders) return { ...rule, loaders: [...rule.loaders, loader] };
  const conditions = Object.entries({ ...rule, default: rule.default });
  return Object.fromEntries(conditions.map(([key, inner]) => [key, appendLoader(inner, loader)]));
}

export function addTurbopackRules(
  userRules: TurbopackRules | undefined,
  { js, css, prefilter }: Loaders,
  major: number,
): TurbopackRules {
  const rules = { ...userRules };
  if (major < 16) {
    rules[SOURCE_GLOB] = { foreign: false, default: appendLoader(rules[SOURCE_GLOB], js) };
    rules[CSS_GLOB] = appendLoader(rules[CSS_GLOB], css);
    return rules;
  }
  addRule(rules, SOURCE_GLOB, {
    condition: { all: [{ not: "foreign" }, { content: prefilter }] },
    loaders: [js],
  });
  addRule(rules, CSS_GLOB, { condition: { content: CSS_PREFILTER }, loaders: [css] });
  return rules;
}
