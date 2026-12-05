---
'@nautink/contracts': minor
'@nautink/plan-core': minor
---

Apply proposals and write plans back to their files. The contracts gain proposal operations (add,
change, remove), proposals and their limits (ADR-006). `@nautink/plan-core` applies operations as a
pure function and checks each item can be written and read back, and writes a changed plan by
patching only the lines of the items that changed, so hand-written text stays as it was. New items
go under their heading or group, and a new diagram gets its own `.mmd` file. A section in `plan.md`
now ends at a diagram item's id comment, and a `.mmd` file's last newline is no longer part of its
code.
