import type { AtRule, Container, Root } from "postcss";
import selectorParser, { type ClassName, type Selector } from "postcss-selector-parser";

import type { Namer } from "./hash.ts";
import { collision, type Combinations } from "./sources.ts";
import type { Classifier } from "./tailwind.ts";

// Chromium ignores a rule's selectors after the first 8192 parts, and `.a:hover` has two.
const MAX_SELECTORS_PER_RULE = 1000;

export interface CssTransformOptions {
  classifier: Classifier;
  name: Namer;
  combinations?: Combinations;
}

export interface CssTransformResult {
  renamed: Map<string, string[]>;
}

function isUtilitiesLayer(node: AtRule): boolean {
  return node.name === "layer" && node.params.trim() === "utilities";
}

function insideUtilitiesLayer(node: Container): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "atrule" && isUtilitiesLayer(parent as AtRule)) return true;
  }
  return false;
}

export function transformCss(root: Root, options: CssTransformOptions): CssTransformResult {
  const { classifier, name, combinations } = options;
  const renamed = new Map<string, string[]>();
  const owners = new Map(combinations?.owners);

  const namesFor = (original: string): string[] => {
    let names = renamed.get(original);
    if (names) return names;
    const own = name(original);
    const owner = owners.get(own);
    if (owner !== undefined && owner !== original) throw collision(owner, original, own);
    owners.set(own, original);
    names = [own, ...(combinations?.byClass.get(original) ?? [])];
    renamed.set(original, names);
    return names;
  };

  const renameSelector = (selector: Selector, maxNames: number): string[] => {
    const combined: ClassName[] = [];
    selector.walkClasses((node) => {
      if (!classifier.test(node.value)) return;
      const names = namesFor(node.value);
      if (names.length === 1) node.value = names[0]!;
      else combined.push(node);
    });

    // Chromium tests `:is(.a, .b)` against every element, so each name gets its own selector,
    // unless a second class would repeat its whole list of names in every one of them.
    const [target, second] = combined;
    const lastCombinator = selector.nodes.findLastIndex(({ type }) => type === "combinator");
    if (target && !second && selector.nodes.includes(target, lastCombinator + 1)) {
      const names = namesFor(target.value);
      if (names.length <= maxNames) {
        return names.map((value) => {
          target.value = value;
          return selector.toString();
        });
      }
    }

    for (const node of combined) {
      const is = selectorParser.pseudo({ value: ":is" });
      for (const value of namesFor(node.value)) {
        is.append(
          selectorParser.selector({ value: "", nodes: [selectorParser.className({ value })] }),
        );
      }
      node.replaceWith(is);
    }
    return [selector.toString()];
  };

  const parser = selectorParser();
  const selectorCache = new Map<string, string>();
  let scoped = false;
  root.walkAtRules("layer", (node) => {
    if (isUtilitiesLayer(node) && node.nodes) scoped = true;
  });

  root.walkRules((rule) => {
    if (!rule.selector.includes(".")) return;
    if (scoped && !insideUtilitiesLayer(rule)) return;
    let next = selectorCache.get(rule.selector);
    if (next === undefined) {
      const { nodes } = parser.astSync(rule.selector);
      const maxNames = MAX_SELECTORS_PER_RULE / nodes.length;
      next = nodes.flatMap((selector) => renameSelector(selector, maxNames)).join(",");
      selectorCache.set(rule.selector, next);
    }
    rule.selector = next;
  });

  return { renamed };
}
