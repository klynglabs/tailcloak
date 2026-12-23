import postcss from "postcss";
import {
  checkTailwind,
  createMergeRuntime,
  isTailwindStylesheet,
  loadConfig,
  MERGE_PACKAGES,
  type MergeRuntime,
  obfuscateCss,
  obfuscateJs,
  type ResolvedConfig,
  type TailcloakConfig,
  wrapMergePackage,
} from "tailcloak";
import type { Logger, Plugin } from "vite";

export { defineConfig, type TailcloakConfig } from "tailcloak";

const SOURCE_RE = /\.[cm]?[jt]sx?(?:$|\?)/;
const NODE_MODULES_RE = /\/node_modules\//;
const CSS_RE = /\.css$/;
const MODULE_CSS_RE = /\.module\.css$/;
const ASSET_QUERY_RE = /[?&](?:raw|url)\b/;
const UTILITIES_RE = /@layer\s+utilities\s*\{/;
const MERGE_PREFIX = "\0tailcloak-merge:";
const MERGE_RUNTIME = "\0tailcloak-merge-runtime";

function cleanId(id: string): string {
  return id.replace(/[?#].*$/, "");
}

export default function tailcloak(options: TailcloakConfig = {}): Plugin[] {
  let config!: Promise<ResolvedConfig>;
  let logger!: Logger;
  let logged = false;
  let runtime: Promise<MergeRuntime | null> | undefined;

  return [
    {
      name: "tailcloak:js",
      enforce: "pre",
      configResolved(resolved) {
        logger = resolved.logger;
        config = loadConfig(options, {
          root: resolved.root,
          enabled: resolved.command === "build",
        });
      },
      async buildStart() {
        const resolved = await config;
        if (!resolved.enabled) return;
        const message = checkTailwind(resolved);
        if (!logged) logger.info(message);
        logged = true;
      },
      transform: {
        filter: { id: { include: SOURCE_RE, exclude: NODE_MODULES_RE } },
        async handler(code, id) {
          // Older Vite 6 and Rollup 4 versions ignore `filter`.
          if (id.startsWith("\0") || !SOURCE_RE.test(id) || NODE_MODULES_RE.test(id)) return;
          const resolved = await config;
          if (!resolved.enabled) return;
          const file = cleanId(id);
          const { result, dependencies } = await obfuscateJs(code, file, resolved, {
            sourceMap: true,
          });
          for (const dependency of dependencies) this.addWatchFile(dependency);
          return result;
        },
      },
    },
    {
      name: "tailcloak:merge",
      enforce: "pre",
      buildStart() {
        runtime = undefined;
      },
      async resolveId(source, importer, resolveOptions) {
        if (source === MERGE_RUNTIME) return source;
        if (!Object.hasOwn(MERGE_PACKAGES, source) || importer?.startsWith(MERGE_PREFIX)) return;
        const resolved = await config;
        if (!resolved.enabled) return;
        runtime ??= createMergeRuntime(resolved);
        if (!(await runtime)) return;
        const target = await this.resolve(source, importer, { ...resolveOptions, skipSelf: true });
        return target && `${MERGE_PREFIX}${source}?${target.id}`;
      },
      async load(id) {
        if (id === MERGE_RUNTIME) {
          // Rollup's watch mode can load this from its cache without calling resolveId again.
          runtime ??= createMergeRuntime(await config);
          const { code, dependencies, warning } = (await runtime)!;
          for (const dependency of dependencies) this.addWatchFile(dependency);
          if (warning) logger.warn(warning);
          return code;
        }
        if (!id.startsWith(MERGE_PREFIX)) return;
        const query = id.indexOf("?");
        const specifier = id.slice(MERGE_PREFIX.length, query);
        return wrapMergePackage(specifier, id.slice(query + 1), MERGE_RUNTIME);
      },
    },
    {
      name: "tailcloak:css",
      transform: {
        filter: { id: { include: /\.css(?:$|\?)/, exclude: /\.module\.css(?:$|\?)/ } },
        async handler(code, id) {
          const file = cleanId(id);
          if (!CSS_RE.test(file) || MODULE_CSS_RE.test(file) || ASSET_QUERY_RE.test(id)) return;
          if (!UTILITIES_RE.test(code) && !isTailwindStylesheet(file)) return;
          const resolved = await config;
          if (!resolved.enabled) return;
          const root = postcss.parse(code, { from: file });
          const { result, dependencies } = await obfuscateCss(root, resolved);
          for (const dependency of dependencies) this.addWatchFile(dependency);
          if (!result) return;
          const output = result.toResult({ map: { inline: false, annotation: false } });
          return { code: output.css, map: output.map.toString() };
        },
      },
    },
  ];
}
