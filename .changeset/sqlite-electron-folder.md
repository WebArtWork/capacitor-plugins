---
'@wawjs/capacitor-sqlite': patch
---

Electron: databases are stored in `<userData>/sqlite` instead of `<userData>/databases`, which Chromium deletes when Electron starts (its old WebSQL folder), so data was lost on every restart. Nothing to move: no data survived in the old folder.
