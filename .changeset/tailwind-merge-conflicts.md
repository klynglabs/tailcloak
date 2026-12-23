---
"tailcloak": minor
"@tailcloak/next": minor
"@tailcloak/vite": minor
---

`tailwind-merge` and shadcn's `cn` now resolve conflicts between obfuscated names, so `twMerge("p-2", "p-4")` returns only the name of `p-4`. There is nothing to set up: the build bundles a table of obfuscated names and conflict group numbers with the merge function, without the original class names.

If you use `extendTailwindMerge` or `createCn` with a custom config, set the new `merge` option to your merge function. The build warns when it's missing.
