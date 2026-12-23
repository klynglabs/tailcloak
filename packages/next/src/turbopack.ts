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

export function nextMajor(): number {
  const { version } = createRequire(import.meta.filename)("next/package.json");
  return Number.parseInt(version, 10);
}

function addRule(rules: TurbopackRules, glob: string, rule: unknown) {
  const existing = rules[glob];
  rules[glob] = existing ? [existing, rule].flat() : rule;
}

export function addTurbopackRules(
  userRules: TurbopackRules | undefined,
  { js, css, prefilter }: Loaders,
  major: number,
): TurbopackRules {
  const rules = { ...userRules };
  if (major < 16) {
    rules[SOURCE_GLOB] = { foreign: false, default: { loaders: [js] } };
  } else {
    addRule(rules, SOURCE_GLOB, {
      condition: { all: [{ not: "foreign" }, { content: prefilter }] },
      loaders: [js],
    });
  }
  addRule(rules, CSS_GLOB, { condition: { content: CSS_PREFILTER }, loaders: [css] });
  return rules;
}
