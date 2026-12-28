import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import postcss from "postcss";

import { resolveConfig } from "../src/config.ts";
import { transformCss } from "../src/css.ts";
import { combinedName, createNamer } from "../src/hash.ts";
import { obfuscateCss, obfuscateJs } from "../src/obfuscate.ts";
import { FIXTURE, SEED, setup } from "./helpers.ts";

const compiled = String.raw`
.flex { color: red }
@layer utilities {
  .flex { display: flex }
  .p-4 { padding: 1rem }
  .text-sm { font-size: .875rem }
  .hover\:bg-red-500:hover { background: red }
  .md\:grid { display: grid }
}`;

async function run(options = {}) {
  const config = resolveConfig({ root: FIXTURE, enabled: true, seed: SEED, ...options });
  const root = postcss.parse(compiled);
  const { dependencies } = await obfuscateCss(root, config);
  return { css: root.toString(), config, dependencies, n: createNamer(config) };
}

describe("obfuscateCss", () => {
  test("renames utilities only inside @layer utilities", async () => {
    const { css, n } = await run({ combine: false });
    expect(css).toContain(".flex { color: red }");
    expect(css).toContain(`.${n("flex")} { display: flex }`);
    expect(css).toContain(`.${n("hover:bg-red-500")}:hover`);
  });

  test("combined names get their own selectors without moving rules", async () => {
    const { css, n } = await run();
    const fp = combinedName(n, ["flex", "p-4"]);
    const th = combinedName(n, ["hover:bg-red-500", "text-sm"]);
    expect(css).toContain(`.${n("flex")},.${fp} { display: flex }`);
    expect(css).toContain(`.${n("p-4")},.${fp} { padding: 1rem }`);
    expect(css).toContain(`.${n("hover:bg-red-500")}:hover,.${th}:hover {`);
    expect(css).toContain(`.${n("md:grid")} { display: grid }`);
  });

  test.each([
    ["a, .flex::before", "a, .F::before, .FP::before"],
    [".dark > .flex", ".dark > .F,.dark > .FP"],
    [":is(.dark .flex)", ":is(.dark .F),:is(.dark .FP)"],
    [".flex > a", ":is(.F,.FP) > a"],
    [":where(.flex > *)", ":where(:is(.F,.FP) > *)"],
    [":is(.flex, a)", ":is(:is(.F,.FP), a)"],
    ["a:not(.flex)", "a:not(:is(.F,.FP))"],
    [".flex .p-4", ":is(.F,.FP) :is(.P,.FP)"],
  ])("writes one selector per name only where it's safe: %s", async (selector, expected) => {
    const config = resolveConfig({ root: FIXTURE, enabled: true, seed: SEED });
    const n = createNamer(config);
    const names: Record<string, string> = {
      F: n("flex"),
      P: n("p-4"),
      FP: combinedName(n, ["flex", "p-4"]),
    };
    const root = postcss.parse(`${selector} {}`);
    await obfuscateCss(root, config);
    expect(root.toString()).toBe(`${expected.replace(/[FP]+/g, (key) => names[key]!)} {}`);
  });

  test("keeps :is() when a class has too many names for one rule", async () => {
    const { classifier, name } = await setup();
    const names = Array.from({ length: 1000 }, (_, i) => `x${i}`);
    const byClass = new Map([["flex", names]]);
    const root = postcss.parse(".flex {}");
    transformCss(root, {
      classifier,
      name,
      combinations: { byClass, owners: new Map(), files: [] },
    });
    expect(root.toString()).toStartWith(`:is(.${name("flex")},.x0,`);
  });

  test("CSS and JS agree on combined names, and sources are dependencies", async () => {
    const { css, config, dependencies } = await run({ prefix: "tc_" });
    const file = join(FIXTURE, "page.tsx");
    const code = await Bun.file(file).text();
    const js = (await obfuscateJs(code, file, config)).result!.code;
    const used = [...js.matchAll(/tc_[A-Za-z0-9]+/g)].map((m) => m[0]);
    expect(used).toHaveLength(3);
    for (const cls of used) expect(css).toContain(`.${cls}`);
    expect(js).toContain(" custom");
    expect(dependencies).toContain(file);
  });

  test("classes with a backslash keep their name in both CSS and JS", async () => {
    const config = resolveConfig({ root: FIXTURE, enabled: true, seed: SEED });
    const css = String.raw`.before\:content-\[\'\\201C\'\]:before { content: "\201C" }`;
    const root = postcss.parse(css);
    await obfuscateCss(root, config);
    expect(root.toString()).toBe(css);
    const code = String.raw`<p className="before:content-['\201C']" />`;
    expect((await obfuscateJs(code, join(FIXTURE, "x.tsx"), config)).result).toBeNull();
  });

  test("files outside the project are never combined", async () => {
    const config = resolveConfig({ root: FIXTURE, enabled: true, seed: SEED });
    const n = createNamer(config);
    const outside = join(FIXTURE, "node_modules/lib/index.js");
    const js = (await obfuscateJs(`cn("flex p-4")`, outside, config)).result!.code;
    expect(js).toBe(`cn("${n("flex")} ${n("p-4")}")`);
  });

  test("sources outside the root are combined too", async () => {
    const shared = join(FIXTURE, "../shared/card.tsx");
    const code = await Bun.file(shared).text();
    const { css, config, n } = await run({ sources: ["../shared"] });
    const combined = combinedName(n, ["md:grid", "p-4"]);
    expect(css).toContain(`.${n("md:grid")},.${combined} {`);
    expect((await obfuscateJs(code, shared, config)).result!.code).toContain(`"${combined}"`);

    const plain = resolveConfig({ root: FIXTURE, enabled: true, seed: SEED });
    const atomic = (await obfuscateJs(code, shared, plain)).result!.code;
    expect(atomic).toContain(`"${n("md:grid")} ${n("p-4")}"`);
  });

  test("folders listed with @source are combined without config", async () => {
    const shared = join(FIXTURE, "../shared/card.tsx");
    const code = await Bun.file(shared).text();
    const config = resolveConfig({ root: join(FIXTURE, "../linked"), enabled: true, seed: SEED });
    const n = createNamer(config);
    const combined = combinedName(n, ["md:grid", "p-4"]);
    const root = postcss.parse(compiled);
    const { dependencies } = await obfuscateCss(root, config);
    expect(root.toString()).toContain(`.${n("md:grid")},.${combined} {`);
    expect(dependencies).toContain(shared);
    expect((await obfuscateJs(code, shared, config)).result!.code).toContain(`"${combined}"`);
  });

  test("writes a manifest of every name", async () => {
    const manifest = join(mkdtempSync(join(tmpdir(), "tailcloak-")), "out/manifest.json");
    const { n } = await run({ manifest });
    const map = JSON.parse(readFileSync(manifest, "utf8"));
    expect(map[n("flex")]).toBe("flex");
    expect(map[n("hover:bg-red-500")]).toBe("hover:bg-red-500");
    expect(map[combinedName(n, ["flex", "p-4"])]).toBe("flex p-4");
  });
});
