import { join } from "node:path";

import type { NextConfig } from "next";
import {
  checkTailwind,
  createPrefilter,
  loadConfig,
  serializeConfig,
  type TailcloakConfig,
} from "tailcloak";

import { type MergePackages, writeMergePackages } from "./merge.ts";

export { defineConfig, type TailcloakConfig } from "tailcloak";

type NextConfigContext = { defaultConfig: NextConfig; [key: string]: unknown };
type NextConfigFunction = (
  phase: string,
  context: NextConfigContext,
) => NextConfig | Promise<NextConfig>;
type NextConfigInput = NextConfig | NextConfigFunction | Promise<NextConfig>;

const JS_LOADER = "@tailcloak/next/loader";
const CSS_LOADER = "@tailcloak/next/css-loader";
const SOURCE_GLOB = "*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}";
const SOURCE_RE = /\.[cm]?[jt]sx?$/;
const CSS_GLOB = "*.css";
const LOGGED = "TAILCLOAK_LOGGED";
const CSS_PREFILTER = /@import|@tailwind/;
const PRODUCTION_SERVER = "phase-production-server";

type WebpackConfig = {
  module?: { rules?: unknown[] };
  resolve?: { alias?: Record<string, unknown> };
};
type WebpackFn = (config: WebpackConfig, context: unknown) => WebpackConfig;
type TurbopackRules = Record<string, unknown>;

function addRule(rules: TurbopackRules, glob: string, rule: unknown) {
  const existing = rules[glob];
  rules[glob] = existing ? [existing, rule].flat() : rule;
}

export function withTailcloak(
  nextConfig: NextConfigInput = {},
  options: TailcloakConfig = {},
): NextConfigFunction {
  return async (phase, context) => {
    const base =
      typeof nextConfig === "function" ? await nextConfig(phase, context) : await nextConfig;
    const config = await loadConfig(options);
    if (!config.enabled) return base;
    const message = checkTailwind(config);
    const { aliases, warning }: MergePackages =
      phase === PRODUCTION_SERVER ? { aliases: {} } : await writeMergePackages(config);
    if (process.env[LOGGED] !== message) {
      process.env[LOGGED] = message;
      console.log(message);
      if (warning) console.warn(warning);
    }

    const loaderOptions = serializeConfig({ ...options, root: config.root });
    const jsLoader = { loader: JS_LOADER, options: loaderOptions };
    const cssLoader = { loader: CSS_LOADER, options: loaderOptions };

    const rules = { ...base.turbopack?.rules } as TurbopackRules;
    addRule(rules, SOURCE_GLOB, {
      condition: { all: [{ not: "foreign" }, { content: createPrefilter(config) }] },
      loaders: [jsLoader],
    });
    addRule(rules, CSS_GLOB, {
      condition: { content: CSS_PREFILTER },
      loaders: [cssLoader],
    });

    const userWebpack = base.webpack as WebpackFn | undefined | null;
    return {
      ...base,
      // The pages router loads packages from node_modules on the server, which skips the aliases.
      transpilePackages: [
        ...(base.transpilePackages ?? []),
        ...Object.keys(aliases).filter((specifier) => !specifier.includes("/")),
      ],
      turbopack: {
        ...base.turbopack,
        rules: rules as never,
        resolveAlias: { ...aliases, ...base.turbopack?.resolveAlias },
      },
      webpack(webpackConfig: WebpackConfig, ctx: unknown) {
        webpackConfig.resolve ??= {};
        webpackConfig.resolve.alias = {
          ...Object.fromEntries(
            Object.entries(aliases).map(([specifier, file]) => [
              `${specifier}$`,
              join(config.root, file),
            ]),
          ),
          ...webpackConfig.resolve.alias,
        };
        webpackConfig.module ??= {};
        webpackConfig.module.rules ??= [];
        webpackConfig.module.rules.push(
          { test: SOURCE_RE, exclude: /node_modules/, enforce: "pre", use: [jsLoader] },
          {
            // Next disables its built-in CSS support if a rule's `test` or `include` matches `.css`.
            resource: { and: [/\.css$/], not: [/\.module\.css$/] },
            enforce: "pre",
            use: [cssLoader],
          },
        );
        return userWebpack ? userWebpack(webpackConfig, ctx) : webpackConfig;
      },
    };
  };
}
