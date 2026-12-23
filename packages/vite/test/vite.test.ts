import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { build, type Rolldown } from "vite";

import tailcloak from "../src/index.ts";

const SEED = "test-seed-0123456789";

async function run(options: Parameters<typeof tailcloak>[0] = {}, fixture = "fixture") {
  const output = (await build({
    root: join(import.meta.dir, fixture),
    logLevel: "silent",
    configFile: false,
    build: { write: false, minify: false, modulePreload: false },
    plugins: [tailwindcss(), tailcloak({ prefix: "tc_", seed: SEED, ...options })],
  })) as Rolldown.RolldownOutput;
  const files = output.output;
  const js = files.flatMap((f) => (f.type === "chunk" ? [f.code] : [])).join("\n");
  const css = files
    .flatMap((f) => (f.type === "asset" && f.fileName.endsWith(".css") ? [String(f.source)] : []))
    .join("\n");
  return { js, css };
}

describe("@tailcloak/vite", () => {
  test("combines class strings in JS and defines them in CSS", async () => {
    const { js, css } = await run();
    const combined = js.match(/"(tc_\w+) custom"/)?.[1];
    expect(combined).toBeDefined();
    expect(css).toContain(`.${combined}`);
    const single = js.match(/cn\("(tc_\w+)"\)/)?.[1];
    expect(single).toBeDefined();
    expect(css).toContain(`.${single}`);
    expect(css).not.toMatch(/\.flex\s*\{/);
  });

  test("resolves tailwind-merge and cn conflicts between obfuscated names", async () => {
    const { js, css } = await run();
    const body = { className: "", dataset: {} as Record<string, string> };
    new Function("document", js)({ body });
    const rule = (name: string) => css.match(new RegExp(`\\.${name}\\b[^{]*\\{([^}]*)\\}`))?.[1];
    expect(body.dataset.twMerge).toMatch(/^tc_\w+$/);
    expect(rule(body.dataset.twMerge!)).toContain("--text-lg");
    const names = body.dataset.cn!.split(" ");
    expect(names.map(rule)).toEqual([
      expect.stringContaining("display: grid"),
      expect.stringContaining("--spacing) * 2"),
    ]);
  });

  test("obfuscates modules imported with a query", async () => {
    const { js } = await run();
    expect(js).toMatch(/className: "tc_\w+"/);
  });

  test("obfuscates utilities imported without a layer, but not `?raw` CSS", async () => {
    const { js, css } = await run({}, "unlayered");
    expect(css).toContain(`.${js.match(/className: "(tc_\w+)"/)?.[1]}`);
    expect(css).not.toMatch(/\.flex\s*\{/);
    expect(js).toContain("tailwindcss/utilities.css");
  });

  test("does nothing when disabled", async () => {
    const { js, css } = await run({ enabled: false });
    expect(js).toContain(`"flex p-4 custom text-sm"`);
    expect(css).toMatch(/\.flex\s*\{/);
  });
});
