---
'@nautink/web': patch
---

When an open diagram's `.md` or `.mmd` file changes on disk and the diagram has no edits of its own,
Nautink still reloads it by itself, and now also says so: a notice like "checkout.mmd was updated on
disk. Showing the new version." When both sides changed, the existing conflict dialog asks, as before.
