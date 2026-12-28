import type { AtRule, Container, Root } from "postcss";
import selectorParser, {
  type ClassName,
  type Pseudo,
  type Root as SelectorRoot,
  type Selector,
} from "postcss-selector-parser";

import type { Namer } from "./hash.ts";
import { collision, type Combinations } from "./sources.ts";
import type { Classifier } from "./tailwind.ts";

// Chromium ignores the rest of a rule's selectors after 8192 parts, and `.a:hover` has two.
const MAX_COPIES = 1000;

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

/** Whether the selector matches the element that has this class, not one of its ancestors. */
function isSubject(node: ClassName | Pseudo): boolean {
  const selector = node.parent as Selector;
  if (selector.nodes.slice(selector.index(node)).some(({ type }) => type === "combinator")) {
    return false;
  }
  const parent = selector.parent as Pseudo | SelectorRoot;
  if (parent.type === "root") return true;
  return /^:(is|where)$/.test(parent.value) && parent.length === 1 && isSubject(parent);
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

  const processor = selectorParser((selectors) => {
    selectors.each((selector) => {
      const combined: ClassName[] = [];
      selector.walkClasses((node) => {
        if (!classifier.test(node.value)) return;
        const names = namesFor(node.value);
        if (names.length === 1) node.value = names[0]!;
        else combined.push(node);
      });

      // Browsers can't index `:is(.a, .b)`, so they test it against every element. With a second
      // class to match, one selector per name would repeat all of that class's names each time.
      const [first] = combined;
      const names = first && namesFor(first.value);
      if (names && combined.length === 1 && names.length <= MAX_COPIES && isSubject(first)) {
        const copies = names.map((value) => {
          first.value = value;
          return selector.clone();
        });
        selector.replaceWith(...copies);
        return;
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
    });
  });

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
      next = processor.processSync(rule.selector, { lossless: true });
      selectorCache.set(rule.selector, next);
    }
    rule.selector = next;
  });

  return { renamed };
}
