---
'@nautink/contracts': minor
'@nautink/server': minor
---

Add the project folder routes of ADR-004: choose a folder inside your home folder, list its `.md` and
`.mmd` files, read and write them (a write names the hash it was made from, and a file changed on disk
answers 409), and stream file changes over SSE. The new routes refuse requests that browsers send from
other sites.
