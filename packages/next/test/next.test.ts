import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import tailwindcss from "@tailwindcss/postcss";
import { loadBindings, transformSync } from "next/dist/build/swc";
import postcss from "postcss";
import { createMergeRuntime, resolveConfig } from "tailcloak";

import cssLoader from "../src/css-loader.ts";
import { withTailcloak } from "../src/index.ts";
import { addTurbopackRules, nextMajor } from "../src/turbopack.ts";

const SEED = "test-seed-0123456789";

const FIXTURE = join(import.meta.dir, "../../tailcloak/test/fixtures/app");
const context = { defaultConfig: {} };

describe("withTailcloak", () => {
  test("adds JS and CSS rules for Turbopack and webpack", async () => {
    const config = await withTailcloak(
      { reactStrictMode: true, turbopack: { rules: { "*.svg": { loaders: ["svgr"] } } } },
      { root: FIXTURE, enabled: true, seed: SEED },
    )("phase-production-build", context);

    expect(config.reactStrictMode).toBe(true);
    const rules = config.turbopack!.rules as Record<string, any>;
    expect(rules["*.svg"]).toEqual({ loaders: ["svgr"] });
    expect(rules["*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"].loaders[0].loader).toBe(
      "@tailcloak/next/loader",
    );
    expect(rules["*.css"].loaders[0].loader).toBe("@tailcloak/next/css-loader");
    const options = rules["*.css"].loaders[0].options;
    expect(JSON.parse(JSON.stringify(options))).toEqual(options);

    const aliases = config.turbopack!.resolveAlias as Record<string, string>;
    expect(Object.keys(aliases)).toEqual(["tailwind-merge", "cn", "cn/config", "cn/engine"]);
    const wrapped = await import(join(FIXTURE, aliases["tailwind-merge"]!));
    expect(wrapped.twMerge("p-2 p-4")).toBe("p-4");

    expect(config.transpilePackages).toEqual(["tailwind-merge", "cn"]);

    const webpack = config.webpack!({ module: { rules: [] } }, {} as never) as any;
    expect(webpack.resolve.alias["cn$"]).toBe(join(FIXTURE, aliases.cn!));
    expect(webpack.module.rules.map((r: any) => r.use[0].loader)).toEqual([
      "@tailcloak/next/loader",
      "@tailcloak/next/css-loader",
    ]);
  });

  test("inlines a merge runtime that survives Next 15 compiling it to ES5", async () => {
    await loadBindings();
    const { code } = (await createMergeRuntime(
      resolveConfig({ root: FIXTURE, enabled: true, seed: SEED }),
    ))!;
    const es5 = transformSync(code, { jsc: { target: "es5" } }).code;
    expect(es5).not.toMatch(/function _|@swc\/helpers/);
  });

  test("returns the config untouched when disabled", async () => {
    const base = { reactStrictMode: true };
    const config = await withTailcloak(base, { root: FIXTURE, enabled: false })("x", context);
    expect(config).toBe(base);
  });

  test("needs no stylesheet or seed in `next start`", async () => {
    const root = mkdtempSync(join(tmpdir(), "tailcloak-"));
    const base = { reactStrictMode: true };
    const config = withTailcloak(base, { root, enabled: true });
    expect(await config("phase-production-server", context)).toBe(base);
  });

  test("reads the Next version the app uses", async () => {
    const root = mkdtempSync(join(tmpdir(), "tailcloak-"));
    mkdirSync(join(root, "node_modules/next"), { recursive: true });
    writeFileSync(join(root, "node_modules/next/package.json"), `{ "version": "15.3.0" }`);
    expect(nextMajor(root)).toBe(15);
  });

  test("calls the user's webpack function", async () => {
    let called = false;
    const config = await withTailcloak(
      () => ({
        webpack: (c: any) => {
          called = true;
          return c;
        },
      }),
      { root: FIXTURE, enabled: true, seed: SEED },
    )("x", context);
    config.webpack!({}, {} as never);
    expect(called).toBe(true);
  });

  test("fails once, at startup, without a Tailwind stylesheet", async () => {
    const root = mkdtempSync(join(tmpdir(), "tailcloak-"));
    const config = withTailcloak({}, { root, enabled: true, seed: SEED });
    await expect(config("phase-production-build", context)).rejects.toThrow(
      "No Tailwind stylesheet found",
    );
  });
});

describe("addTurbopackRules", () => {
  const SOURCE_GLOB = "*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}";
  const loaders = { js: "js", css: "css", prefilter: /x/ };

  test("skips node_modules and keeps the user's CSS rule on Next 16", () => {
    const rules = addTurbopackRules({ "*.css": ["user"] }, loaders, 16);
    expect(rules).toEqual({
      [SOURCE_GLOB]: {
        condition: { all: [{ not: "foreign" }, { content: /x/ }] },
        loaders: ["js"],
      },
      "*.css": ["user", { condition: { content: /@import|@tailwind/ }, loaders: ["css"] }],
    });
  });

  test("skips node_modules on Next 15", () => {
    expect(addTurbopackRules({}, loaders, 15)[SOURCE_GLOB]).toEqual({
      foreign: false,
      default: { loaders: ["js"] },
    });
  });

  test.each([
    [undefined, { loaders: ["css"] }],
    [["user"], { loaders: ["user", "css"] }],
    [
      { loaders: ["user"], as: "*.js" },
      { loaders: ["user", "css"], as: "*.js" },
    ],
    [
      { browser: { loaders: ["user"] } },
      { browser: { loaders: ["user", "css"] }, default: { loaders: ["css"] } },
    ],
  ])("adds the CSS loader to the user's rule %j on Next 15", (rule, expected) => {
    expect(addTurbopackRules({ "*.css": rule }, loaders, 15)["*.css"]).toEqual(expected);
  });
});

describe("css-loader", () => {
  const resourcePath = join(FIXTURE, "styles.css");
  const source = readFileSync(resourcePath, "utf8");

  function load(css: string) {
    return new Promise<string>((resolve, reject) => {
      const loaderContext = {
        resourcePath,
        getOptions: () => ({ root: FIXTURE, enabled: true, seed: SEED }),
        async: () => (error: Error | null, code?: string) =>
          error ? reject(error) : resolve(code!),
        addDependency() {},
      };
      cssLoader.call(loaderContext, css);
    });
  }

  test("obfuscates the CSS when PostCSS has already run", async () => {
    const compiled = await postcss([tailwindcss({ base: FIXTURE })]).process(source, {
      from: resourcePath,
    });
    expect(compiled.css).toMatch(/\.flex\s*\{/);
    expect(await load(compiled.css)).toBe(await load(source));
  });
});
