---
"tailcloak": patch
---

Make pages with many combined names render faster, by writing `.a, .b` instead of `:is(.a, .b)` where possible.
