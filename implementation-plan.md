# Process Studio: implementation plan

Status: draft. Date: 2026-12-11; G0 passed on 2026-12-14 (single-file mode).
Based on [process-studio.md](process-studio.md) (scope) and [design.md](design.md) (how). Section
numbers like §6.8 refer to design.md.

## How the plan works

- The work is cut into **seven phases**. Each phase ends with a **gate**: a short review where
  the evidence listed for that gate is shown and the product owner decides *go*, *go with
  changes* or *stop*.
- A phase starts only when the gates it depends on have passed. Phases 2, 3 and 4 can run in
  parallel once G1 (and, for phase 4, G0) has passed; the pilot needs all of them.
- A gate passes only with **no open blocker or critical defect** and with every check in its
  list ticked. Evidence (test reports, PoC results, screenshots) is linked in the gate's ticket.
- Sizes are relative (S, M, L). Dates are set once the team is known.

```
 Phase 0 (PoC) ─G0──────────────────────────┐
                                            ▼
 Phase 1 (skeleton) ─G1─┬─ Phase 2 (automation, notes) ─G2─┐
                        ├─ Phase 3 (lanes, palette)    ─G3─┼─ Phase 5 (pilot) ─G5─ Phase 6 (release) ─G6
                        └─ Phase 4 (single-file mode)  ─G4─┘
```

Phase 0 needs no code from phase 1, so both can start at once; phase 4 waits for both gates.

## Roles

| Role | In this plan |
|------|--------------|
| Product owner | Owns the scope; decides at each gate; answers the open questions |
| Developer(s) | Build, write the automated tests, prepare the gate evidence |
| IT contact | Runs or allows the PoC on corporate machines; checks browser policies if the PoC fails |
| Pilot users | 3–5 Product Owners and project managers who use the tool on real processes in phase 5 |

## Phase 0: File System Access PoC (gate G0)

**Why first:** opening and saving in a folder (use case 5) depends on the File System Access
API being allowed for a page opened from disk under the corporate browser policy. If it isn't,
the MVP changes. This is checked before anything is built. Size: S.

**Build** `poc/fs-access-poc.html`: one standalone page, no dependencies, no build (§12). Each
check has its own button (the API needs a click) and prints *pass* or *fail* with the error
name and message:

1. `isSecureContext`, and whether `showDirectoryPicker`, `showSaveFilePicker` and
   `showOpenFilePicker` exist.
2. Pick a folder and list its files.
3. Write `process-studio-poc.txt`, read it back, compare, delete it.
4. Store the folder handle in IndexedDB; reload; reconnect with one click.
5. Save a generated PNG through the save dialog.
6. Fallback: open a file with the classic file picker, and download a file.

The page also shows the browser and version and has a **Copy results** button.

**Run it** on a standard corporate laptop, in this matrix:

| | Edge | Chrome |
|--|------|--------|
| Page and folder on the local disk | ☐ | ☐ |
| Page and folder in a OneDrive-synced folder | ☐ | ☐ |
| Page and folder in a synced Teams/SharePoint library (the likely home of the tool) | ☐ | ☐ |
| Check 4 again after closing and reopening the browser | ☐ | ☐ |

**Gate G0: decides the file mode of the MVP**

| Result | Decision |
|--------|----------|
| Checks 1–5 pass | **Full folder mode** as designed |
| 1–3 and 5 pass, 4 fails | Folder mode, but the folder is picked again each session. Acceptable; noted in the user guide |
| Folders refused (2 fails), but 5 a, b and c or d pass | **Single-file mode**: open with the open dialog, Save writes back into the same file (if only d passes: the first Save after Open goes through the save dialog, on the same file), Save as and Export use the save dialog. No folder list and no remembered folder; no download copies. Use case 5 is reduced to single files |
| 1–3 fail with `SecurityError` | IT checks the policies listed in §12. If they can't be changed: **limited mode only** (open with the file picker, save by download). Use case 5 is reduced in process-studio.md, and phase 4 shrinks to the fallback |
| Check 6 fails too | **Stop**: not even the fallback works. Escalate to IT before going further |

Evidence: the copied results of every cell of the matrix, and the decision written into
design.md §12.

**G0 result (2026-12-14): single-file mode.** Run in Edge 158 on a corporate laptop, local
disk. Folders are refused after they are picked, and writing into a file from the open dialog
fails with "Not allowed to request permissions in a third-party context": Edge refuses every
permission request from a page opened from disk. The open and save dialogs work, including
saving over the opened file through the save dialog (check 5 d), and so does the fallback
(check 6). Chrome and synced folders were not run: the cause is the browser's handling of
`file://`, and OneDrive is not a concern for now. Details in design.md §12.

Also decide **before G0**: where the tool and the process folder will live (open question),
because the PoC must run there.

## Phase 1: Skeleton (gate G1)

**Goal:** a single HTML file that runs offline from disk, with the editor and the screen
layout, and that opens, saves (as a download) and exports. Size: M.

Work:

- Project set-up: Vite with the single-file plugin, pinned bpmn-js, Vitest, a headless-Chrome
  test runner, CI.
- Page shell from layout B (§8.1): top bar, canvas, side panel that opens and closes (still
  empty), status bar. bpmn.io watermark visible.
- New-process template (§7.1); open with the file picker and save by download (limited mode,
  §9.1); PNG export (§10); unsaved-changes tracking and the "Save changes?" dialog (§9.3).
- Content Security Policy and the build check (§4).

**Gate G1 checklist**

- ☐ CI is green: build, unit tests, headless-Chrome smoke test (page loads, modeler starts,
  template opens).
- ☐ Build check: one output file, CSP present, no external URLs except the watermark link,
  size under 1.5 MB.
- ☐ Offline test: with the network adapter off, open `dist/process-studio.html` from disk in
  Edge and Chrome. Draw a small process, save, reopen, export a PNG. The browser's network
  tab shows no requests.
- ☐ Round trip: a `.bpmn` saved by Camunda Modeler opens and saves back without loss.
- ☐ PNG: a large test diagram exports, scaled down, with a notice (§10).
- ☐ Watermark visible with the side panel open and closed, at 1280 px and 1920 px wide.

## Phase 2: Automation levels and notes (gate G2)

**Goal:** everything that makes this tool different from a plain BPMN editor. Size: L.
Can run in parallel with phase 3.

Decided **before phase 2** (2026-12-14; design.md decisions 26–29):

- namespace URI `urn:process-studio:automation:1.0` (§5.1);
- no levels on gateways or events; the side panel points to the deciding step (§6.2);
- a level is not required in an AI lane; a missing one shows as a dashed `L?` on the step,
  tool only (§6.3);
- no notes in the PNG, not even the marker (§6.8, §10).

Work: moddle descriptor (§5.1); levels table and band colours (§6.1); renderer for badges,
`L?` placeholder, AI tag and notes marker (§6.3, §6.8); removal of tool-only graphics from the
PNG (§10); `setLevel` and annotation commands, and annotation sync
(§6.4, §6.5); level menu on the canvas (§6.6); side panel *Properties* and *Levels* tabs, level
scale, notes field, status bar legend (§8.2–§8.4); `NotesService` (§6.8); level keys (§8.8).

**Status (2026-12-15):** built. The automated part of G2 passes locally with `npm run verify`
(17 integration cases in `scripts/integration.mjs`, run in CI too); the rest is in
[test/manual.md](test/manual.md), section G2. The AI lane switch of the first-use check comes
with phase 3: until then the template's *AI agent* lane is the AI lane.

**Gate G2 checklist**

- ☐ All automation and notes tests in design.md §14 pass in CI, including:
  - set, change, clear a level, with and without annotation, each undone and redone;
  - annotation default by lane, applied only when the level is first set;
  - deleting a step removes its annotation; editing an annotation by hand keeps the text;
  - notes on a step, lane, pool and the process, saved as `bpmn:documentation`; other
    documentation kept; one undo step per notes edit; typed notes not lost on save;
  - copy/paste keeps level and notes.
- ☐ PNG export shows badges, annotations and the AI tag, and neither notes markers nor `L?`
  placeholders.
- ☐ Interoperability: a file saved by the tool opens in Camunda Modeler with the diagram,
  annotations, notes (as documentation) and the AI lane tint, and saving it there keeps our
  levels.
- ☐ Accessibility: every automation setting and the notes reachable with the keyboard from
  the side panel; the level scale is read correctly by a screen reader.
- ☐ **First-use check:** three people who haven't seen the tool each set levels on three
  steps, add a note, mark a lane as AI lane and close the panel, with no explanation. Problems
  found are fixed or logged before G4.

## Phase 3: Lanes and palette (gate G3)

**Goal:** AI lanes, lane reordering, the reduced palette and context pad. Size: M. Can run in
parallel with phase 2.

**Start with a spike on lane reordering** (§7.4), at most two days, because bpmn-js has no
support for it. If the spike fails, the product owner decides at an early G3 review: ship the
MVP without reordering (lanes are then ordered by deleting and re-adding them), or extend the
spike.

Work: `AiLaneService` (§7.3), `LaneMoveHandler` (§7.4), palette (§8.6), context pad (§8.7).

**Status (2026-12-15):** built. The spike on lane reordering worked within the phase, so
reordering is in the MVP (design.md §7.4). The automated part of G3 passes locally with
`npm run verify` (10 lane and palette cases in `scripts/integration.mjs`); the rest is in
[test/manual.md](test/manual.md), section G3.

**Gate G3 checklist**

- ☐ Lane tests in §14 pass: AI lane on and off (attribute and both colour formats), move up
  and down (lane positions, contents, XML order) with undo.
- ☐ Palette shows exactly the planned entries; the standard replace menu still changes task
  types.
- ☐ A file with an AI lane opens in Camunda Modeler with the lane tinted.
- ☐ Manual: reorder lanes in a process of 4 lanes and 15 steps; nothing moves out of its lane.

## Phase 4: Single-file mode (gate G4)

**Goal:** open a file through the open dialog, save back into it, save as and export through
the save dialog, as decided at G0 (§9). Depends on G0 and G1. Size: S.

Work: `SingleFileStore` and `FileService` (§9.1, §9.2): open, the first save after opening
through the save dialog on the same file, later saves direct, save as, export next to the
file, conflict check, drop with a file handle; error handling and the switch to limited mode
(§9.4); file menu (§8.5).

Automated tests use stand-ins for the dialogs and file handles, because test runners can't
click the browser's own dialogs. The real dialogs are tested by hand.

**Gate G4 checklist**

- ☐ Automated: open, first save through the dialog, second save direct, save as, export,
  conflict question (overwrite, copy, cancel), cancelled dialogs, file deleted meanwhile,
  `SecurityError` switching to limited mode.
- ☐ Manual checklist (`test/manual.md`) passes on a corporate laptop in Edge:
  - open a file, edit, save: the save dialog opens on that file; confirm *Replace*;
  - edit again, Ctrl+S: saved with no dialog; reopen: both changes are there;
  - change the file in another window or tool, then save: the conflict question appears;
  - new process: the first save suggests `Process name.bpmn`; Export PNG suggests the same
    name with `.png`, next to the file;
  - no `name (1).bpmn` copies appear anywhere.
- ☐ Limited mode still works when the dialogs are switched off.
- ☐ No data loss in any test: every saved file opens again in the tool and in Camunda
  Modeler.

## Phase 5: Pilot (gate G5)

**Goal:** real use on real processes before release. Two weeks. Size: M (mostly support).

- A release candidate goes to 3–5 pilot users, in the agreed location, with a one-page guide.
- Each pilot user models at least one real process end to end: lanes, an AI lane, levels,
  notes, save in the shared folder, PNG into Confluence or slides.
- Feedback is collected in one place; defects are fixed in the candidate as they come in.

**Prepared (2026-12-15):** release candidate `1.0.0-rc.1`; `npm run release` builds the
package (tool, one-page guide as HTML and PDF, example process, checksums) after running every
automated test; *⋯ → Report a problem…* in the tool; the pilot kit with schedule, use-case
coverage, feedback log, triage rules and debrief questions in [pilot/README.md](pilot/README.md).
To do before the pilot starts: gates G1–G4, where the tool lives and where feedback goes
(`release.config.json`), the pilot users.

**Gate G5 checklist**

- ☐ Every pilot user completed at least one real process.
- ☐ No data loss reported; no open blocker or critical defect.
- ☐ Each use case of process-studio.md was done by at least one pilot user without help.
- ☐ The product owner has sorted all feedback into *fix before 1.0*, *later* and *no*.

## Phase 6: Release 1.0 (gate G6)

Work: *fix before 1.0* items; About dialog with version and licences (§4); one-page user guide
(including what to expect in Visio, per the open question); `process-studio.html` 1.0.0 placed
in the agreed location.

**Prepared (2026-12-15), ahead of the pilot:** release candidate `1.0.0-rc.2`.
- *About* lists the 20 bundled packages with version, licence and text, generated by the build
  from the modules it bundles; the build check and an integration case guard it, and the
  release adds `third-party-licences.txt`.
- The guide (now [docs/quick-guide.html](docs/quick-guide.html)) has a *Confluence, Word,
  slides and Visio* section that promises the PNG only, and two editions: an `rc` version
  prints the pilot box, `1.0.0` a *Help* box. The release checks that both fit on one page.
- `npm run release` for a `1.0.0` version stops while `release.config.json` says TODO.
- An integration case checks the bpmn.io watermark is shown and uncovered with the side panel
  open and closed.
- The manual checklist has a G6 part (rerun in Edge and Chrome, the package, Visio), and
  [pilot/README.md](pilot/README.md) the steps from G5 to the `1.0.0` release.

Still to do, after G5: the *fix before 1.0* items, the Visio decision, the final settings,
the `1.0.0` version and release, the manual rerun, and placing the files.

**Gate G6 checklist**

- ☐ Full automated suite green on the release build; build check passes.
- ☐ Manual checklist rerun on the release build in Edge and Chrome.
- ☐ The bpmn.io watermark is visible; the licences are listed in About.
- ☐ User guide published next to the tool.

## Test levels at a glance

| Level | Runs | First needed at |
|-------|------|-----------------|
| Unit tests (levels table, PNG scaling, file names, namespace check) | Every commit, CI | G1 |
| Browser integration tests in headless Chrome (commands, XML, rendering) | Every commit, CI | G1 (smoke), G2, G3 |
| Round-trip tests with files from other tools | Every commit, CI | G1 |
| Build check (single file, CSP, no external URLs, size) | Every build, CI | G1 |
| Interoperability with Camunda Modeler | By hand, at each gate from G2 | G2 |
| Corporate environment (PoC, then the manual checklist) | By hand, on a corporate laptop | G0 (done), G4, G6 |
| First-use check and pilot | People | G2, G5 |

## Decisions needed, by gate

| Decision | Needed by |
|----------|-----------|
| Where the tool and the process folder live | Before G0 |
| File mode of the MVP | G0: **decided, single-file mode** |
| Namespace URI; levels on gateways; level required in AI lanes; notes text in the PNG | Before phase 2: **decided 2026-12-14** |
| Lane reordering in or out, if the spike fails | Early G3 review |
| Which Visio edition and add-ins, for what the user guide promises | Before G6 (the guide promises the PNG only until then) |

## Main risks

| Risk | Caught at | Fallback |
|------|-----------|----------|
| Folder access blocked from a page opened from disk | G0: **happened** (Edge refuses permission requests from `file://`) | Single-file mode; limited mode below it |
| Even the file picker is blocked | G0 | Stop and escalate to IT |
| Lane reordering too hard in bpmn-js | Phase 3 spike | Ship without reordering |
| A bpmn-js upgrade breaks the internal undo position used for unsaved changes (§9.3) | CI test | Pin the version; adapt the wrapper |
| Other tools drop our attributes when they save | G2 interoperability check | Document which tools keep them |
| Users don't understand the levels without training | G2 first-use check, G5 | Clearer wording in the side panel and the Levels tab; guide |
