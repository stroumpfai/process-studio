# Process Studio

A BPMN 2.0 modeler in one HTML file that marks how much of each step the AI does.
Spec: [process-studio.md](process-studio.md) · Design: [design.md](design.md) ·
Plan: [implementation-plan.md](implementation-plan.md).

Status: G0 passed (2026-12-14): **single-file mode**, files opened and saved through the
browser's dialogs (design.md §9, §12). Phases 1–4 (skeleton, automation levels and notes,
lanes and palette, single-file mode) are built and wait for gates G1–G4
([test/manual.md](test/manual.md)). Phase 5, the pilot, is prepared: release candidate
1.0.0-rc.1 and the pilot kit in [pilot/](pilot/README.md).

## Commands

| Command | What it does |
|---------|--------------|
| `npm install` | Installs the pinned dependencies |
| `npm run dev` | Dev server with reload at http://localhost:5173 (no CSP in dev) |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Builds `dist/process-studio.html` and runs the build check |
| `npm run smoke` | Opens the built file from disk in installed Edge and runs the main flows in both file modes. `PS_BROWSER=chrome` for Chrome, `PS_HEADED=1` to watch |
| `npm run integration` | Levels, annotations, notes, lanes, palette and pilot features in the built file (29 cases), same browser options as the smoke test |
| `npm run verify` | All of the above, in order |
| `npm run release` | `verify`, then the pilot/release package in `release/process-studio-<version>/` (settings in `pilot/pilot.config.json`) |
| `npm run example` | Rebuilds `pilot/example-invoice-approval.bpmn` with the built tool |

The PoC page `poc/fs-access-poc.html` needs no build: open it directly.

## Layout

```
index.html               app shell (layout B)
src/main.js              wiring: actions, shortcuts, unsaved-changes guard
src/modeler.js           bpmn-js set-up with the Process Studio modules
src/automation/          levels (texts, colours), moddle descriptor, commands, annotation sync,
                         context pad, level menu and keys
src/notes/               notes as bpmn:documentation, tooltips
src/render/              badges, L? placeholder, AI tag, notes marker
src/lanes/               AI lane switch, lane reordering, their context pad entries
src/palette/             reduced palette
src/files/               file flows (FileService), dialog and download stores, document state
src/export/png.js        PNG export at 2x, scaled down for large diagrams
src/templates/           new-process template
src/ui/                  menus, side panel, status bar, dialogs, notices, preferences
scripts/                 build check, integration and smoke tests, example, release
test/unit, test/fixtures unit tests and sample files
poc/                     phase 0 page
pilot/                   pilot kit: guide, example, feedback log, settings
```
