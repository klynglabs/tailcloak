# @tailcloak/next

## 0.7.1

### Patch Changes

- Updated dependencies [bd7ef32]
  - tailcloak@0.7.1
  - @tailcloak/postcss@0.7.1

## 0.7.0

### Patch Changes

- Updated dependencies [4c0c02c]
  - tailcloak@0.7.0
  - @tailcloak/postcss@0.7.0

## 0.6.0

### Patch Changes

- a6c23e9: Fix unstyled pages when JSX is written in `.js` or `.mjs` files.
- a6c23e9: Fix Next 15 Turbopack builds failing when `turbopack.rules` already has a `*.css` rule.
- a6c23e9: Fix Next 15 builds that use `next.config.ts` and `tailwind-merge` or `cn` failing with `_to_consumable_array is not defined`.
- a6c23e9: Fix Next 15 Turbopack builds renaming classes inside `node_modules`.
- a6c23e9: Fix unstyled pages in Next 15.3 and 15.4 Turbopack builds, where class names were obfuscated in the HTML and JS but not in the CSS.
- a6c23e9: Fix `next start` failing when the stylesheet, sources or seed are not deployed with the build.
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
- Updated dependencies [a6c23e9]
  - tailcloak@0.6.0
  - @tailcloak/postcss@0.6.0

## 0.5.0

### Minor Changes

- dcaa9bc: `tailwind-merge` and shadcn's `cn` now resolve conflicts between obfuscated names, so `twMerge("p-2", "p-4")` returns only the name of `p-4`. There is nothing to set up: the build bundles a table of obfuscated names and conflict group numbers with the merge function, without the original class names.
  
  If you use `extendTailwindMerge` or `createCn` with a custom config, set the new `merge` option to your merge function. The build warns when it's missing.

### Patch Changes

- Updated dependencies [dcaa9bc]
  - tailcloak@0.5.0
  - @tailcloak/postcss@0.5.0

## 0.4.0

### Minor Changes

- 4b1afc1: Tailwind stylesheets are now found through the app's imports, so a stylesheet in a shared workspace package works without setting `css`, whether the app imports it from JS (`import "@acme/ui/globals.css"`) or from its own stylesheet (`@import "@acme/ui/globals.css"`). Imports resolve through the package's `exports`, including the `style` condition.
  
  A production build without any Tailwind stylesheet, or with a `css` path that doesn't exist, now fails at startup with one message instead of warning and shipping unobfuscated class names. A successful build prints one line naming the stylesheets it uses, e.g. `[tailcloak] Obfuscating Tailwind classes from app/globals.css`. Every message, including errors, starts with `[tailcloak]` and prints without internal stack frames.
  
  `npx tailcloak init` now writes a typed config (`import type` with `satisfies TailcloakConfig`), which loads even where `tailcloak` isn't installed.

### Patch Changes

- 55328d8: Clean up the READMEs: add badges, put requirements first, and keep the option reference in one place.
- Updated dependencies [55328d8]
- Updated dependencies [4b1afc1]
  - tailcloak@0.4.0
  - @tailcloak/postcss@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [750238a]
  - tailcloak@0.3.0
  - @tailcloak/postcss@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [fee2156]
  - tailcloak@0.2.0
  - @tailcloak/postcss@0.2.0

## 0.1.1

### Patch Changes

- 55b4f46: Publish with npm provenance.
- Updated dependencies [55b4f46]
  - tailcloak@0.1.1
  - @tailcloak/postcss@0.1.1

## 0.1.0

### Minor Changes

- 86fd169: Initial release: Tailwind CSS v4 class obfuscation with one name per class string. `@tailcloak/next` (Turbopack and webpack), `@tailcloak/vite`, `@tailcloak/postcss`, and the framework-agnostic `tailcloak` core.

### Patch Changes

- Updated dependencies [86fd169]
  - tailcloak@0.1.0
  - @tailcloak/postcss@0.1.0
