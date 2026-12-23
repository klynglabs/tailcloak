import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

import type { MergeFunction, ResolvedConfig } from "./config.ts";
import { combinedName, type Namer } from "./hash.ts";
import { formatList, formatMessage } from "./log.ts";
import { createMerge, type MergeTable, type Slot } from "./merge-runtime.ts";
import { getHelpers, withStylesheetSources } from "./obfuscate.ts";
import { resolveImport } from "./resolve.ts";
import { collectSources } from "./sources.ts";
import { getClassifier } from "./tailwind.ts";

interface MergeExports {
  merge: string[];
  factories: string[];
}

export const MERGE_PACKAGES: Record<string, MergeExports> = {
  "tailwind-merge": {
    merge: ["twMerge"],
    factories: ["extendTailwindMerge", "createTailwindMerge"],
  },
  cn: { merge: ["cn", "twMerge"], factories: [] },
  "cn/config": { merge: [], factories: ["createCn", "createTwMerge", "extendTailwindMerge"] },
  "cn/engine": { merge: [], factories: ["createCn"] },
};

const IMPORT_CONDITIONS = new Set(["import", "default"]);

function findMergePackages(dirs: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const specifier of Object.keys(MERGE_PACKAGES)) {
    for (const dir of dirs) {
      const file = resolveImport(specifier, join(dir, "package.json"), IMPORT_CONDITIONS);
      if (!file) continue;
      found.set(specifier, file);
      break;
    }
  }
  return found;
}

async function loadMerge(packages: Map<string, string>): Promise<MergeFunction | undefined> {
  const file = packages.get("tailwind-merge") ?? packages.get("cn");
  if (!file) return undefined;
  const url = pathToFileURL(file).href;
  const mod = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  return mod.twMerge;
}

interface Utility {
  variants: string;
  base: string;
  important: string;
}

function parseUtility(token: string): Utility {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const char = token[i]!;
    if ("[(".includes(char)) depth++;
    else if ("])".includes(char)) depth--;
    else if (char === ":" && depth === 0) start = i + 1;
  }
  const utility = token.slice(start);
  const base = utility.replace(/^!|!$/, "");
  return { variants: token.slice(0, start), base, important: base === utility ? "" : "!" };
}

// With Tailwind's `prefix(tw)`, merge functions only know classes that start with `tw:`.
function sharedPrefix(utilities: Utility[]): string {
  const prefix = /^[a-z]+:/.exec(utilities[0]?.variants ?? "")?.[0] ?? "";
  return utilities.every((u) => u.variants.startsWith(prefix)) ? prefix : "";
}

// Equivalent variants, like `hover:focus:` and `focus:hover:`, get the same number.
function findScopes(utilities: Utility[], merge: MergeFunction): number[] {
  const ids = new Map<string, number>();
  const probes: string[] = [];
  return utilities.map(({ variants, important }) => {
    const probe = variants + utilities[0]!.base + important;
    let id = ids.get(probe);
    if (id === undefined) {
      id = probes.findIndex((other) => merge(`${other} ${probe}`) === probe);
      if (id === -1) id = probes.push(probe) - 1;
      ids.set(probe, id);
    }
    return id;
  });
}

// Classes that replace each other and differ only in a number or color, like `p-2` and `p-4` or
// `bg-red-500` and `bg-sky-50`, conflict with the same classes. Testing one is enough.
function findStandIns(classes: string[], merge: MergeFunction): Map<string, string> {
  const byShape = new Map<string, string[]>();
  const standIns = new Map<string, string>();
  for (const cls of classes) {
    const shape = cls.replace(/-[a-z]+-(?:50|\d00|950)\b|\d+/g, "0");
    const candidates = byShape.get(shape) ?? [];
    byShape.set(shape, candidates);
    const standIn =
      candidates.find(
        (other) => merge(`${other} ${cls}`) === cls && merge(`${cls} ${other}`) === other,
      ) ?? cls;
    if (standIn === cls) candidates.push(cls);
    standIns.set(cls, standIn);
  }
  return standIns;
}

// Splits classes into layers without conflicts, so one merge call can test a whole layer.
function conflictFreeLayers(classes: string[], merge: MergeFunction): string[][] {
  const layers: string[][] = [];
  let rest = classes;
  while (rest.length > 0) {
    const layer = new Set(merge(rest.join(" ")).split(" "));
    layers.push([...layer]);
    rest = rest.filter((cls) => !layer.has(cls));
  }
  return layers;
}

// Classes that remove, and are removed by, exactly the same classes share a group.
function findGroups(
  classes: string[],
  merge: MergeFunction,
): { groups: Map<string, number>; removes: number[][] } {
  const layers = conflictFreeLayers(classes, merge);
  const removedBy = new Map<string, string[]>(classes.map((cls) => [cls, []]));
  const removes = classes.map((cls) =>
    layers.flatMap((layer) => {
      const merged = merge(`${layer.join(" ")} ${cls}`).split(" ");
      const kept = new Set(merged.slice(0, -1));
      const removed = layer.filter((other) => !kept.has(other));
      for (const other of removed) removedBy.get(other)!.push(cls);
      return removed;
    }),
  );

  const ids = new Map<string, number>();
  const groups = new Map<string, number>();
  const removedClasses: string[][] = [];
  classes.forEach((cls, i) => {
    const key = `${removes[i]!.join(" ")}|${removedBy.get(cls)!.join(" ")}`;
    if (!ids.has(key)) ids.set(key, removedClasses.push(removes[i]!) - 1);
    groups.set(cls, ids.get(key)!);
  });
  const removedGroups = removedClasses.map((removed) => [
    ...new Set(removed.map((cls) => groups.get(cls)!)),
  ]);
  return { groups, removes: removedGroups };
}

function findConflicts(
  classes: string[],
  merge: MergeFunction,
): Pick<MergeTable, "slots" | "removes"> {
  const known = classes.filter((cls) => merge(`${cls} ${cls}`) === cls);
  const utilities = known.map(parseUtility);
  const prefix = sharedPrefix(utilities);
  const bases = utilities.map((u) => prefix + u.base);
  const scopes = findScopes(utilities, merge);
  const standIns = findStandIns([...new Set(bases)], merge);
  const { groups, removes } = findGroups([...new Set(standIns.values())], merge);
  const slots = new Map(
    known.map((cls, i): [string, Slot] => [
      cls,
      [scopes[i]!, groups.get(standIns.get(bases[i]!)!)!],
    ]),
  );
  return { slots: classes.map((cls) => slots.get(cls) ?? null), removes };
}

export function createMergeTable(
  sets: string[][],
  merge: MergeFunction,
  name: Namer,
  combine: boolean,
): MergeTable {
  const classes = [...new Set(sets.flat())].toSorted();
  const index = new Map(classes.map((cls, i) => [cls, i]));
  const combined = combine ? sets.filter((set) => set.length > 1) : [];
  return {
    names: classes.map(name),
    ...findConflicts(classes, merge),
    combined: Object.fromEntries(
      combined.map((set) => [combinedName(name, set), set.map((cls) => index.get(cls)!)]),
    ),
  };
}

export interface MergeRuntime {
  code: string;
  packages: Map<string, string>;
  dependencies: string[];
  warning?: string;
}

function customMergeWarning(config: ResolvedConfig, files: string[]): string | undefined {
  if (config.merge || files.length === 0) return undefined;
  const names = files.map((file) => relative(config.root, file).replaceAll("\\", "/"));
  return formatMessage(
    `The custom merge config in ${formatList(names)} doesn't apply to obfuscated names. ` +
      `Set "merge" to your merge function in tailcloak.config.ts.`,
  );
}

export async function createMergeRuntime(config: ResolvedConfig): Promise<MergeRuntime | null> {
  const classifier = await getClassifier(config);
  const scanned = withStylesheetSources(config, classifier);
  const packages = findMergePackages([scanned.root, ...scanned.sources]);
  const merge = config.merge ?? (await loadMerge(packages));
  if (packages.size === 0 || !merge) return null;

  const { name } = getHelpers(config);
  const { sets, files, customMerge } = collectSources(scanned, classifier);
  const table = createMergeTable(sets, merge, name, config.combine);
  return {
    code: `export const wrap = /* @__PURE__ */ (${createMerge})(${JSON.stringify(table)});\n`,
    packages,
    dependencies: [...classifier.entries, ...files],
    warning: customMergeWarning(config, customMerge),
  };
}

export function wrapMergePackage(specifier: string, target: string, runtime: string): string {
  const { merge, factories } = MERGE_PACKAGES[specifier]!;
  const from = JSON.stringify(target);
  return [
    `import * as original from ${from};`,
    `import { wrap } from ${JSON.stringify(runtime)};`,
    `export * from ${from};`,
    ...merge.map((fn) => `export const ${fn} = /* @__PURE__ */ wrap(original.${fn});`),
    ...factories.map((fn) => `export const ${fn} = (...args) => wrap(original.${fn}(...args));`),
    "",
  ].join("\n");
}
