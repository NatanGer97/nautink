---
'@nautink/web': patch
---

The app follows plan events again on its own when the server restarts or is not running yet, waiting
longer each time, and no longer shows an error notice for it: the app also runs without the server.
