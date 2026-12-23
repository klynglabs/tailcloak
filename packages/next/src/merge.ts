import { join, relative } from "node:path";

import {
  createMergeRuntime,
  type ResolvedConfig,
  wrapMergePackage,
  writeIfChanged,
} from "tailcloak";

const CACHE_DIR = "node_modules/.cache/tailcloak";

export interface MergePackages {
  aliases: Record<string, string>;
  warning?: string;
}

export async function writeMergePackages(config: ResolvedConfig): Promise<MergePackages> {
  const runtime = await createMergeRuntime(config);
  if (!runtime) return { aliases: {} };

  const dir = join(config.root, CACHE_DIR);
  writeIfChanged(join(dir, "runtime.mjs"), runtime.code);
  const aliases: Record<string, string> = {};
  for (const [specifier, file] of runtime.packages) {
    const name = `${specifier.replace("/", "-")}.mjs`;
    const target = relative(dir, file).replaceAll("\\", "/");
    writeIfChanged(join(dir, name), wrapMergePackage(specifier, target, "./runtime.mjs"));
    aliases[specifier] = `./${CACHE_DIR}/${name}`;
  }
  return { aliases, warning: runtime.warning };
}
