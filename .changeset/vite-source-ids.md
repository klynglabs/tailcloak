---
"@tailcloak/vite": patch
---

Fix classes staying unstyled in modules imported with a query, like `route.tsx?split`, and classes inside `node_modules` being renamed with older Vite 6 and Rollup 4 versions.
