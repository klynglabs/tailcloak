---
"tailcloak": minor
---

Rename class strings in object values of class attributes. `className={{ innerContainer: "max-w-md" }}` now obfuscates `"max-w-md"` while keeping slot names like `innerContainer` untouched — the same treatment `classNames={{ ... }}` objects already got. Object keys that happen to match a Tailwind class, like `table`, are no longer renamed either.
