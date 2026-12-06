---
'@nautink/web': minor
---

Add project folder mode (ADR-004). Choose a project folder in Settings, and the diagrams panel lists
its `.md` and `.mmd` files. Opening a file makes one diagram per Mermaid block (or one for a `.mmd`
file), linked to the file. Your edits are written back into the block in place, changes made to the
file outside Nautink are read in as a new version, and when both changed a dialog asks which to keep.
Each linked diagram shows its file in the list.
