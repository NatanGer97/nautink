---
'@nautink/plan-core': patch
---

`plan.md` front matter keeps any title or source as typed: a value that would not read back plain,
such as `[WIP]`, `a: b`, `Invites #2` or one with a quote or space at either end, is written
double-quoted. Double-quoted values are read with their escapes (`\"`, `\\`, `\n`), single-quoted
ones with `''` for a quote, and a broken double-quoted value is an explicit error.
