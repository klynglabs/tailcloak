import { beforeAll, describe, expect, test } from "bun:test";

import { combinedName } from "../src/hash.ts";
import { collectClassSets, transformJs } from "../src/js.ts";
import { setup } from "./helpers.ts";

let ctx: Awaited<ReturnType<typeof setup>>;
let n: (cls: string) => string;
beforeAll(async () => {
  ctx = await setup();
  n = ctx.name;
});

const run = (code: string, file = "x.tsx") => transformJs(code, file, ctx)?.code ?? code;

describe("transformJs", () => {
  test("className string attributes", () => {
    expect(run(`<div className="flex p-4 custom" />`)).toBe(
      `<div className="${n("flex")} ${n("p-4")} custom" />`,
    );
  });

  test("variants, arbitrary values and custom @utility", () => {
    expect(run(`<a className="hover:bg-red-500 sm:p-[3px] btn" />`)).toBe(
      `<a className="${n("hover:bg-red-500")} ${n("sm:p-[3px]")} ${n("btn")}" />`,
    );
  });

  test("group/peer markers", () => {
    expect(run(`<div className="group peer/x"><p className="group-hover:underline" /></div>`)).toBe(
      `<div className="${n("group")} ${n("peer/x")}"><p className="${n("group-hover:underline")}" /></div>`,
    );
  });

  test("leaves non-Tailwind classes and unrelated strings alone", () => {
    const code = `const label = "flex"; <div className="not-tailwind" title="flex" />`;
    expect(transformJs(code, "x.tsx", ctx)).toBeNull();
  });

  test("cn/clsx arguments, conditionals and object keys", () => {
    const out = run(`cn("flex", ok && "p-4", ok ? "text-sm" : "md:grid", { "p-4": a, flex: b })`);
    expect(out).toBe(
      `cn("${n("flex")}", ok && "${n("p-4")}", ok ? "${n("text-sm")}" : "${n("md:grid")}", { "${n("p-4")}": a, "${n("flex")}": b })`,
    );
  });

  test("object shorthand keys keep their value", () => {
    expect(run(`clsx({ flex })`)).toBe(`clsx({ "${n("flex")}": flex })`);
  });

  test("template literals skip partial tokens at interpolations", () => {
    const out = run("<div className={`flex bg-${color} p-4 ${x}`} />");
    expect(out).toBe("<div className={`" + n("flex") + " bg-${color} " + n("p-4") + " ${x}`} />");
  });

  test("string concatenation skips partial tokens", () => {
    expect(run(`<div className={"flex text-" + size} />`)).toBe(
      `<div className={"${n("flex")} text-" + size} />`,
    );
  });

  test("values joined to other text are only renamed when a space separates them", () => {
    const glued = [
      'const look = "flex"; <p className={`btn-${look}`} />',
      'const look = "flex"; <p className={"btn-" + look} />',
      '<p className={`btn-${on ? "flex" : "x"}`} />',
      '<p className={"flex" + size} />',
    ];
    for (const code of glued) expect(run(code)).toBe(code);

    const flex = n("flex");
    const pad = n("p-4");
    expect(run(`<p className={"flex " + (on ? "p-4" : "x")} />`)).toBe(
      `<p className={"${flex} " + (on ? "${pad}" : "x")} />`,
    );
    expect(run('<p className={`flex${on ? " p-4" : ""}`} />')).toBe(
      `<p className={\`${flex}\${on ? " ${pad}" : ""}\`} />`,
    );
    expect(run(`const a = "flex"; const b = " p-4"; <p className={a + b} />`)).toBe(
      `const a = "${flex}"; const b = " ${pad}"; <p className={a + b} />`,
    );
  });

  test("same-file constants", () => {
    expect(run(`const base = "flex p-4"; <div className={base} />`)).toBe(
      `const base = "${n("flex")} ${n("p-4")}"; <div className={base} />`,
    );
  });

  test("same-file constants that share a name", () => {
    const out = run(`function A() { const base = "flex"; return <div className={base} />; }
      function B() { const base = "p-4"; return <div className={base} />; }`);
    expect(out).toContain(`const base = "${n("flex")}"`);
    expect(out).toContain(`const base = "${n("p-4")}"`);
  });

  test.each(["x.js", "x.mjs"])("JSX in %s", (file) => {
    expect(run(`<div className="flex" />`, file)).toBe(`<div className="${n("flex")}" />`);
  });

  test("lookup maps read by key", () => {
    const out = run(`const sizes = { sm: "text-sm", lg: { pad: "p-4" } } as const;
      const list = ["flex"];
      <div className={cn(sizes[size], sizes.lg.pad, list[0])} />`);
    expect(out).toContain(`sm: "${n("text-sm")}"`);
    expect(out).toContain(`pad: "${n("p-4")}"`);
    expect(out).toContain(`["${n("flex")}"]`);
    expect(out).toContain("sm:");
  });

  test("lookup maps leave keys that aren't used as classes alone", () => {
    const out = run(`const views = { [ALL]: { id: "grid", label: "hidden table", dots: ["flex"] } };
      const view = views[id] ?? views.all;
      <p className={view.dots[0]}>{view.label}</p>`);
    expect(out).toContain(`{ id: "grid", label: "hidden table", dots: ["${n("flex")}"] }`);
  });

  test("constants that refer to themselves", () => {
    const code = `let node = start; ${[..."abcdefghijklmnopqrstuvwxyz"]
      .map((key) => `node = node.${key};`)
      .join(" ")} <p className={node.name} />`;
    expect(run(code)).toBe(code);
  });

  test("default values and reassigned variables", () => {
    expect(run(`function A({ look = "flex" }) { return <p className={look} />; }`)).toContain(
      `look = "${n("flex")}"`,
    );
    expect(run(`let look = "flex"; if (a) look = "p-4"; <p className={look} />`)).toContain(
      `look = "${n("p-4")}"`,
    );
  });

  test("className functions", () => {
    expect(run(`<A className={({ on }) => (on ? "flex" : "p-4")} />`)).toBe(
      `<A className={({ on }) => (on ? "${n("flex")}" : "${n("p-4")}")} />`,
    );
  });

  test("arrays joined with a space", () => {
    expect(run(`<p className={["flex", a && "p-4"].filter(Boolean).join(" ")} />`)).toBe(
      `<p className={["${n("flex")}", a && "${n("p-4")}"].filter(Boolean).join(" ")} />`,
    );
    const code = `<p className={["flex", size].join("-")} />`;
    expect(run(code)).toBe(code);
  });

  test("classNames slots, but not slot names", () => {
    expect(run(`<A classNames={{ table: "flex" }} />`)).toBe(
      `<A classNames={{ table: "${n("flex")}" }} />`,
    );
    expect(run(`const slots = () => ({ table: "flex" }); f({ classNames: slots })`)).toContain(
      `{ table: "${n("flex")}" }`,
    );
  });

  test("className object values", () => {
    expect(run(`<A className={{ table: "flex p-4", on: ok }} />`)).toBe(
      `<A className={{ table: "${n("flex")} ${n("p-4")}", on: ok }} />`,
    );
    expect(run(`const slots = { inner: "flex" }; <A className={slots} />`)).toBe(
      `const slots = { inner: "${n("flex")}" }; <A className={slots} />`,
    );
  });

  test("cva: base, variants and compoundVariants, but not variant keys", () => {
    const out = run(`cva("flex", {
      variants: { size: { sm: "text-sm", lg: ["p-4"] } },
      compoundVariants: [{ size: "sm", class: "md:grid" }],
      defaultVariants: { size: "sm" },
    })`);
    expect(out).toContain(`cva("${n("flex")}"`);
    expect(out).toContain(`sm: "${n("text-sm")}"`);
    expect(out).toContain(`lg: ["${n("p-4")}"]`);
    expect(out).toContain(`{ size: "sm", class: "${n("md:grid")}" }`);
    expect(out).toContain(`defaultVariants: { size: "sm" }`);
  });

  test("tv: base, slots and slot variants", () => {
    const out = run(`tv({
      base: "flex",
      slots: { icon: "p-4" },
      variants: { size: { sm: { icon: "text-sm" } } },
    })`);
    expect(out).toContain(`base: "${n("flex")}"`);
    expect(out).toContain(`icon: "${n("p-4")}"`);
    expect(out).toContain(`icon: "${n("text-sm")}"`);
  });

  test("tagged templates and *ClassName props", () => {
    expect(run('const a = tw`flex p-4`; <X iconClassName="text-sm" />')).toBe(
      "const a = tw`" +
        n("flex") +
        " " +
        n("p-4") +
        '`; <X iconClassName="' +
        n("text-sm") +
        '" />',
    );
  });

  test("offsets stay correct after non-ASCII text", () => {
    expect(run(`const t = "héllo 👋 世界"; <div className="flex">👋</div>`)).toBe(
      `const t = "héllo 👋 世界"; <div className="${n("flex")}">👋</div>`,
    );
  });

  test("respects exclude", async () => {
    const excluded = await setup({ exclude: ["flex", /^p-/] });
    const out = transformJs(`<div className="flex p-4 text-sm" />`, "x.tsx", excluded)?.code;
    expect(out).toBe(`<div className="flex p-4 ${excluded.name("text-sm")}" />`);
  });

  test("emits source maps", () => {
    const result = transformJs(`<div className="flex" />`, "x.tsx", { ...ctx, sourceMap: true });
    expect(result?.map?.mappings).toBeTruthy();
  });

  test("ignores files that fail to parse", () => {
    expect(transformJs(`<div className="flex"`, "x.tsx", ctx)).toBeNull();
  });
});

describe("transformJs with combine", () => {
  const c = (classes: string[]) => combinedName(n, classes);
  const runCombined = (code: string) =>
    transformJs(code, "x.tsx", { ...ctx, combine: true })?.code ?? code;

  test("collapses a class string into one name, keeping non-Tailwind classes", () => {
    expect(runCombined(`<div className="p-4 custom flex" />`)).toBe(
      `<div className="${c(["flex", "p-4"])} custom" />`,
    );
  });

  test("keeps line continuations valid", () => {
    expect(runCombined('cn("flex \\\n  p-4")')).toBe(`cn("${c(["flex", "p-4"])} \\\n  ")`);
  });

  test("order and duplicates do not change the name", () => {
    expect(c(["p-4", "flex", "flex"])).toBe(c(["flex", "p-4"]));
  });

  test("a single class keeps its own name", () => {
    expect(runCombined(`<div className="flex" />`)).toBe(`<div className="${n("flex")}" />`);
  });

  test("template literals combine each static part, skipping partial tokens", () => {
    expect(runCombined("<div className={`flex p-4 ${x} text-sm b${y}`} />")).toBe(
      `<div className={\`${c(["flex", "p-4"])} \${x} ${n("text-sm")} b\${y}\`} />`,
    );
  });

  test("object keys stay atomic", () => {
    expect(runCombined(`cn({ "flex p-4": a })`)).toBe(`cn({ "${c(["flex", "p-4"])}": a })`);
    expect(runCombined(`cn({ flex: a })`)).toBe(`cn({ "${n("flex")}": a })`);
  });

  test("collectClassSets lists the Tailwind classes of each string and object key", () => {
    const sets = collectClassSets(
      `<div className="p-4 flex custom"><p className={cn("text-sm", { flex: a, custom: b })} /></div>`,
      "x.tsx",
      ctx,
    );
    expect(sets).toEqual([["flex", "p-4"], ["text-sm"], ["flex"]]);
  });
});
