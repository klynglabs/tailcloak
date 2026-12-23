---
"tailcloak": minor
---

Fix text and ids in lookup maps being renamed. With `className={status.color}`, only `color` is renamed, not a `label` like `"hidden"` next to it. If another key holds classes that you pass to a different prop, wrap that string in `cn()`.
