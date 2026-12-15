# Process Studio

A BPMN 2.0 modeler in one HTML file that marks how much of each step the AI does.
Spec: [process-studio.md](process-studio.md) · Design: [design.md](design.md) ·
Plan: [implementation-plan.md](implementation-plan.md).

Status: G0 passed (2026-12-14): **single-file mode**, files opened and saved through the
browser's dialogs (design.md §9, §12). Phases 1–4 (skeleton, automation levels and notes,
lanes and palette, single-file mode) are built and wait for gates G1–G4
([test/manual.md](test/manual.md)). Phase 5, the pilot, is prepared: release candidate
1.0.0-rc.2 and the pilot kit in [pilot/](pilot/README.md). Phase 6 is prepared as far as it
can be before the pilot: licences in About, the guide's Visio section and release edition, and
the steps to 1.0.0 in [pilot/README.md](pilot/README.md#after-the-pilot-release-10-phase-6-gate-g6).

## Commands

| Command | What it does |
|---------|--------------|
| `npm install` | Installs the pinned dependencies |
| `npm run dev` | Dev server with reload at http://localhost:5173 (no CSP in dev) |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Builds `dist/process-studio.html` and runs the build check |
| `npm run smoke` | Opens the built file from disk in installed Edge and runs the main flows in both file modes. `PS_BROWSER=chrome` for Chrome, `PS_HEADED=1` to watch |
| `npm run integration` | Levels, annotations, notes, lanes, palette, pilot and release features in the built file (31 cases), same browser options as the smoke test |
| `npm run verify` | All of the above, in order |
| `npm run release` | `verify`, then the package in `release/process-studio-<version>/`: tool, guide (HTML, PDF), example, licences, checksums. An `rc` version makes the pilot edition; `1.0.0` the release edition, which needs `release.config.json` filled in |
| `npm run example` | Rebuilds `docs/example-invoice-approval.bpmn` with the built tool |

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
scripts/                 build check, licence list, integration and smoke tests, example, release
test/unit, test/fixtures unit tests and sample files
poc/                     phase 0 page
docs/                    the one-page user guide and the example process, for the release package
release.config.json      where the tool lives and where problems go, for the guide
pilot/                   pilot kit: schedule, feedback log, steps to 1.0
```
