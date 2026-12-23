import { describe, expect, test } from "bun:test";

import { cn } from "cn";
import { extendTailwindMerge, twMerge } from "tailwind-merge";

import type { MergeFunction } from "../src/config.ts";
import { combinedName, createNamer } from "../src/hash.ts";
import { createMerge } from "../src/merge-runtime.ts";
import { createMergeRuntime, createMergeTable, wrapMergePackage } from "../src/merge.ts";
import { SEED, setup, tree } from "./helpers.ts";

const name = createNamer({ prefix: "tc_", length: 6, seed: SEED });

function obfuscated(merge: MergeFunction, strings: string[]) {
  const sets = strings.map((s) => s.split(" ").toSorted());
  const originals = new Map(sets.flat().map((cls) => [name(cls), cls]));
  const resolve = createMerge(createMergeTable(sets, merge, name, true))(merge);
  const restore = (out: string) => out.split(" ").map((token) => originals.get(token) ?? token);
  return {
    atomic: (input: string) => restore(resolve(input.split(" ").map(name).join(" "))).join(" "),
    combined: (...inputs: string[]) =>
      restore(resolve(inputs.map((s) => combinedName(name, s.split(" "))).join(" "))),
  };
}

const CLASSES = [
  "p-2 p-4 px-3 py-1 pt-2 m-2 m-6 size-4 w-2 h-8 inset-0 left-2 text-sm text-lg/7 text-red-500",
  "leading-5 bg-blue-500 bg-red-500/50 bg-[url(a:b)] block flex hidden border border-2",
  "border-red-500 rounded-md rounded-t-lg touch-pan-x touch-pan-y touch-auto card",
  "hover:p-2 hover:focus:p-2 focus:hover:p-4 p-6! !p-8 hover:p-1! [color:red] [color:blue]",
  "data-[state=open]:p-2 data-[state=open]:px-4 group overflow-x-auto overflow-hidden",
  "bg-sky-50 gap-2 gap-x-2 gap-x-4 [--col-1:red] [--col-2:red]",
].flatMap((line) => line.split(" "));

describe("merging obfuscated names", () => {
  test.each([
    ["tailwind-merge", twMerge],
    ["cn", cn],
  ])("matches %s for every pair and triple", (_, merge) => {
    const { atomic } = obfuscated(merge, CLASSES);
    const mismatches: string[] = [];
    for (const a of CLASSES) {
      for (const b of CLASSES) {
        for (const c of ["", ...CLASSES]) {
          const input = [a, b, c].filter(Boolean).join(" ");
          if (atomic(input) !== merge(input)) mismatches.push(input);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  test("only splits a combined name when it loses a class", () => {
    const base = "flex p-2 card";
    const { combined } = obfuscated(twMerge, [base, "p-4 m-2", "text-sm m-6"]);
    expect(combined(base, "text-sm m-6")).toEqual([
      combinedName(name, base.split(" ")),
      combinedName(name, ["text-sm", "m-6"]),
    ]);
    expect(combined(base, "p-4 m-2")).toEqual(["card", "flex", combinedName(name, ["p-4", "m-2"])]);
  });

  test("supports a Tailwind prefix and custom class groups", () => {
    const merge = extendTailwindMerge({
      prefix: "tw",
      extend: { classGroups: { "font-size": ["text-hero"] } },
    });
    const { atomic } = obfuscated(merge, ["tw:p-2 tw:p-4 tw:hover:p-2 tw:text-sm tw:text-hero"]);
    expect(atomic("tw:p-2 tw:hover:p-2 tw:p-4")).toBe("tw:hover:p-2 tw:p-4");
    expect(atomic("tw:text-sm tw:text-hero")).toBe("tw:text-hero");
  });

  test("keeps the conflicts of custom groups that replace each other", () => {
    const merge = extendTailwindMerge<"typography">({
      extend: {
        classGroups: { "font-size": ["text-14"], typography: ["text-heading-14"] },
        conflictingClassGroups: {
          "font-size": ["typography"],
          typography: ["font-size", "tracking"],
        },
      },
    });
    const { atomic } = obfuscated(merge, ["text-14 text-heading-14 tracking-tight"]);
    expect(atomic("tracking-tight text-14")).toBe("tracking-tight text-14");
    expect(atomic("tracking-tight text-heading-14")).toBe("text-heading-14");
  });
});

describe("createMergeRuntime", () => {
  const css = "@tailwind utilities;";

  test("never contains the original classes", async () => {
    const { config } = await setup();
    const runtime = await createMergeRuntime(config);
    expect([...runtime!.packages.keys()]).toEqual([
      "tailwind-merge",
      "cn",
      "cn/config",
      "cn/engine",
    ]);
    expect(runtime!.code).not.toMatch(/items-center|p-4|text-/);
    expect(runtime!.warning).toBeUndefined();
  });

  test("is skipped without a merge package", async () => {
    const { config } = await setup({ root: tree({ "app.css": css }) });
    expect(await createMergeRuntime(config)).toBeNull();
  });

  test.each(["cn/config", "cn/engine"])("warns about %s until `merge` is set", async (source) => {
    const root = tree({
      "app.css": css,
      "utils.ts": `import { createCn } from "${source}";`,
      "node_modules/cn/package.json": `{ "exports": "./index.mjs" }`,
      "node_modules/cn/index.mjs": `export const twMerge = (classes) => classes;`,
    });
    const { config } = await setup({ root });
    expect((await createMergeRuntime(config))!.warning).toContain("utils.ts");
    expect((await createMergeRuntime({ ...config, merge: twMerge }))!.warning).toBeUndefined();
  });

  test("wraps the merge functions and keeps the other exports", () => {
    const code = wrapMergePackage("tailwind-merge", "./original.mjs", "./runtime.mjs");
    expect(code).toContain(`export * from "./original.mjs";`);
    expect(code).toContain("wrap(original.twMerge)");
  });
});
