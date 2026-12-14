# Process Studio

A BPMN 2.0 modeler in one HTML file that marks how much of each step the AI does.
Spec: [process-studio.md](process-studio.md) · Design: [design.md](design.md) ·
Plan: [implementation-plan.md](implementation-plan.md).

Status: G0 passed (2026-12-14): **single-file mode**, files opened and saved through the
browser's dialogs (design.md §9, §12). Phase 1 (skeleton) and phase 4 (single-file mode) are
built and wait for gates G1 and G4 ([test/manual.md](test/manual.md)).

## Commands

| Command | What it does |
|---------|--------------|
| `npm install` | Installs the pinned dependencies |
| `npm run dev` | Dev server with reload at http://localhost:5173 (no CSP in dev) |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Builds `dist/process-studio.html` and runs the build check |
| `npm run smoke` | Opens the built file from disk in installed Edge and runs the main flows in both file modes. `PS_BROWSER=chrome` for Chrome, `PS_HEADED=1` to watch |
| `npm run verify` | All of the above, in order |

The PoC page `poc/fs-access-poc.html` needs no build: open it directly.

## Layout

```
index.html               app shell (layout B)
src/main.js              wiring: actions, shortcuts, unsaved-changes guard
src/modeler.js           bpmn-js set-up (custom modules join in phases 2–3)
src/automation/levels.js level texts and band colours, single source
src/files/               file flows (FileService), dialog and download stores, document state
src/export/png.js        PNG export at 2x, scaled down for large diagrams
src/templates/           new-process template
src/ui/                  menus, side panel, status bar, dialogs, notices, preferences
scripts/                 build check and smoke test
test/unit, test/fixtures unit tests and sample files
poc/                     phase 0 page
```
