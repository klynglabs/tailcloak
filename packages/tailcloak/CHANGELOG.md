# tailcloak

## 0.7.1

### Patch Changes

- bd7ef32: Make pages with many combined names render faster, by writing `.a, .b` instead of `:is(.a, .b)` where possible.

## 0.7.0

### Minor Changes

- 4c0c02c: Rename class strings in object values of class attributes. `className={{ innerContainer: "max-w-md" }}` now obfuscates `"max-w-md"` while keeping slot names like `innerContainer` untouched — the same treatment `classNames={{ ... }}` objects already got. Object keys that happen to match a Tailwind class, like `table`, are no longer renamed either.

## 0.6.0

### Minor Changes

- a6c23e9: Fix text and ids in lookup maps being renamed. With `className={status.color}`, only `color` is renamed, not a `label` like `"hidden"` next to it. If another key holds classes that you pass to a different prop, wrap that string in `cn()`.

### Patch Changes

- a6c23e9: Fix classes with a backslash, like `before:content-['\201C']`, losing their styles.
- a6c23e9: Warn about a custom merge config from `cn/engine` too, when `merge` is not set.
- a6c23e9: Fix values that are part of a longer name being renamed, like `const variant = "outline"` in `` `btn-${variant}` ``.
- a6c23e9: Fix unstyled pages when JSX is written in `.js` or `.mjs` files.
- a6c23e9: Fix invalid output for class strings split over lines with a backslash.
- a6c23e9: Rename classes in default values, reassigned variables, `className` functions, arrays joined with `" "`, `classNames` objects and conditions added to a string, like `"flex " + (active ? "p-4" : "p-2")`. They were left unstyled.
- a6c23e9: Fix Next 15 builds that use `next.config.ts` and `tailwind-merge` or `cn` failing with `_to_consumable_array is not defined`.
- a6c23e9: Fix builds failing when `root` is a relative path.
- a6c23e9: Fix classes staying unstyled when two constants in a file share a name.

## 0.5.0

### Minor Changes

- dcaa9bc: `tailwind-merge` and shadcn's `cn` now resolve conflicts between obfuscated names, so `twMerge("p-2", "p-4")` returns only the name of `p-4`. There is nothing to set up: the build bundles a table of obfuscated names and conflict group numbers with the merge function, without the original class names.
  
  If you use `extendTailwindMerge` or `createCn` with a custom config, set the new `merge` option to your merge function. The build warns when it's missing.

## 0.4.0

### Minor Changes

- 4b1afc1: Tailwind stylesheets are now found through the app's imports, so a stylesheet in a shared workspace package works without setting `css`, whether the app imports it from JS (`import "@acme/ui/globals.css"`) or from its own stylesheet (`@import "@acme/ui/globals.css"`). Imports resolve through the package's `exports`, including the `style` condition.
  
  A production build without any Tailwind stylesheet, or with a `css` path that doesn't exist, now fails at startup with one message instead of warning and shipping unobfuscated class names. A successful build prints one line naming the stylesheets it uses, e.g. `[tailcloak] Obfuscating Tailwind classes from app/globals.css`. Every message, including errors, starts with `[tailcloak]` and prints without internal stack frames.
  
  `npx tailcloak init` now writes a typed config (`import type` with `satisfies TailcloakConfig`), which loads even where `tailcloak` isn't installed.

### Patch Changes

- 55328d8: Clean up the READMEs: add badges, put requirements first, and keep the option reference in one place.

## 0.3.0

### Minor Changes

- 750238a: A `seed` of at least 16 characters is now required whenever obfuscation is on. A production build without one fails with a ready-to-paste random seed, and `npx tailcloak init` writes a `tailcloak.config.ts` with a random seed at your repository root.
  
  Config files now stack: every `tailcloak.config.ts` from the workspace root down to the app is read, and the closest file wins option by option. The app's `package.json` name is now mixed into every hash, so apps sharing a seed get different names. This changes all generated names once.

## 0.2.0

### Minor Changes

- fee2156: Monorepo support without per-app config: folders listed with `@source` in the Tailwind stylesheet are combined automatically (no more `sources`), and `tailcloak.config.ts` is looked up in parent folders up to the repository or workspace root.

## 0.1.1

### Patch Changes

- 55b4f46: Publish with npm provenance.

## 0.1.0

### Minor Changes

- 86fd169: Initial release: Tailwind CSS v4 class obfuscation with one name per class string. `@tailcloak/next` (Turbopack and webpack), `@tailcloak/vite`, `@tailcloak/postcss`, and the framework-agnostic `tailcloak` core.
