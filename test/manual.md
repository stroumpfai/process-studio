# Manual tests: gates G0 to G4 and G6

Two files to take to a standard corporate laptop:

| File | Gate | What it tests |
|------|------|---------------|
| `poc/fs-access-poc.html` | G0 | Whether the browser policy lets a page opened from disk work with a folder |
| `dist/process-studio.html` | G1–G4 | The app: offline, single file, open, save, export (single-file mode), levels, notes, lanes |
| `release/process-studio-<version>/` | G6 | The release package: the same checks again on the release build, plus the package itself |

Neither file needs installing or a network. Copy them by any means you would use for a
document (e-mail to yourself, OneDrive, USB stick). If a mail filter blocks `.html`, zip them.

---

## G0: File System Access PoC

Run every cell of the matrix. For each cell, copy `fs-access-poc.html` **into that location**,
create an empty test folder next to it, and open the page by double-clicking it (or drag it
onto the browser).

| | Edge | Chrome |
|--|------|--------|
| Page and folder on the local disk (for example `C:\Users\<you>\Documents\ps-test`) | ☐ | ☐ |
| Page and folder in a OneDrive-synced folder | ☐ | ☐ |
| Page and folder in a synced Teams/SharePoint library | ☐ | ☐ |
| Check 4 again after closing **all** browser windows and reopening the page | ☐ | ☐ |

For each cell:

1. Choose the location in the drop-down at the top. Results are kept per browser and location.
2. Check 1 runs by itself. Then press the buttons of checks 2 to 6, from top to bottom.
   **Run 5 and 6 even if 2 fails**: they don't depend on it.
   - Check 2: pick a **new, empty** test folder (not Documents, Desktop, your user folder or a
     drive root: Chromium refuses those). If the browser asks whether to let the site view or
     edit files, allow it. If it fails with `AbortError` although you didn't cancel, answer
     the question that appears under the check, then press *Try read only* and *Try one file*.
   - Check 3: if the browser asks to allow saving changes, allow it.
   - Check 4: press *Remember folder*, then *Reload page*, then *Reconnect*. For the last row of
     the matrix, close every browser window, reopen the page and press *Reconnect*.
   - Check 5: a) save the PNG, b) reopen that same file, c) overwrite it (allow saving changes
     if asked), d) if c) fails, save over it with the save dialog. Then close all browser
     windows, reopen the page and run b), c) and d) again: that is the real case of opening a
     file the page didn't create. Delete the file afterwards.
   - Check 6: open any small file, then *Download test file*, look in Downloads, answer Yes or No.
3. Press **Copy results** (or *Download results as .txt*) and paste into the ticket.

The copied results hold the browser, version, location and each check's outcome and error;
they do not hold folder or file names.

**What to note besides the results**

- Any prompt or warning the browser showed, in its exact words (a screenshot is best).
- Whether OneDrive/Teams showed a sync conflict or an "unknown file" warning after check 3.
- If a check fails with `SecurityError` or `NotAllowedError`: the browser's policy page
  (`edge://policy` or `chrome://policy`), filtered for `FileSystem` and `FileSelection`. A
  screenshot of the policy names and values is enough.

**Decision (implementation-plan.md, G0)**

| Result | Decision |
|--------|----------|
| Checks 1–5 pass | Full folder mode |
| 1–3 and 5 pass, 4 fails | Folder mode; the folder is picked again each session |
| 1–3 fail with `SecurityError` | IT checks the policies; if unchanged, limited mode only |
| Check 6 fails too | Stop and escalate to IT |

---

## G1 and G4: the app

G0 chose **single-file mode** (design.md §9, §12): files are opened with the open dialog and
saved back into the same file; the first save after opening goes through the save dialog
once. In Edge and Chrome the app starts in this mode. *Limited mode* (classic picker, saving
by download) only appears if the dialogs are blocked; the status bar then says so.

Automated part (on the build machine, done before handing over):
`npm run verify` runs the unit tests, the build, the build check and the smoke test in Edge,
in both modes.

### 1. Offline

- ☐ Turn off Wi-Fi and unplug the network cable (or set *Airplane mode*).
- ☐ Open `process-studio.html` from disk in **Edge**. The editor appears with a pool named
  *New process*, a *Role* lane and a purple *AI agent* lane.
- ☐ Press F12, tab *Network*, then F5 to reload. Only `process-studio.html` and `data:`/`blob:`
  entries appear; nothing from the internet. Tab *Console*: no red errors.
- ☐ Repeat in **Chrome**.

### 2. Draw, save, reopen

- ☐ Click the canvas, add two tasks and connect them (palette on the left, or the context pad
  next to an element). The orange dot appears next to the file name and the tab title starts
  with ●.
- ☐ Rename a task in the *Properties* panel; the canvas updates.
- ☐ Undo and redo with the top-bar arrows and with Ctrl+Z / Ctrl+Y (click the canvas first).
- ☐ Press **Save** (or Ctrl+S). The save dialog opens with the name `New process.bpmn`;
  choose a test folder and save. The dot disappears; the status bar says *Saved hh:mm*.
- ☐ Change something and press Ctrl+S: it saves **without a dialog**. Look in the folder:
  one file, no `(1)` copy.
- ☐ Make a change, then **⋯ → New process**: it asks about unsaved changes. Cancel keeps the
  work; Discard drops it.
- ☐ **Reopen and save back** (the main case):
  1. Close all Edge windows, open `process-studio.html` again.
  2. **file name → Open file…** (or Ctrl+O), open the file saved above. The diagram is as saved.
  3. Change something, press Save. A notice says to keep the name and confirm *Replace*; the
     save dialog opens **on that file**. Confirm *Replace*.
  4. Change something again, Ctrl+S: saved **without a dialog**.
  5. Open the file again: both changes are there.
- ☐ **Changed meanwhile:** open the file, change it, then open the same file in a second Edge
  window, change and save it there. Back in the first window, press Save: it asks *File
  changed since you opened it*. Cancel writes nothing; Overwrite saves your version.
- ☐ **⋯ → Save as…**: the save dialog starts next to the current file; after saving under a
  new name, the top bar shows the new name and the old file is unchanged.
- ☐ Drag a `.bpmn` file from Explorer onto the page: it opens. Save: the save dialog opens
  (on that file, if the browser allows it).
- ☐ With unsaved changes, close the tab: the browser asks whether to leave.

### 3. Files from other tools

- ☐ Open a `.bpmn` saved by **Camunda Modeler** (ideally a real process of the team). It
  shows correctly. Save it, then open the saved file in Camunda Modeler again: nothing is
  lost (properties, forms, listeners).
- ☐ Send that Camunda file to the developer to replace `test/fixtures/camunda-modeler.bpmn`,
  which is hand-written for now. Remove anything confidential first.
- ☐ Open a file that is not BPMN (rename a `.txt` to `.bpmn`): an error explains it, and the
  diagram you had open is still there.

### 4. PNG

- ☐ **Export PNG** (or Ctrl+E) opens the save dialog with `<name>.png`, next to the `.bpmn`
  file. The PNG is sharp at 2×, on a white background.
- ☐ Paste it into a Word document and a PowerPoint slide: readable at full width.
- ☐ A very wide diagram (stretch the pool to the right a lot) exports with a notice that it
  was scaled down.

### 5. Layout and watermark

- ☐ At 1280 px and at 1920 px browser width, with the side panel open and closed: the bpmn.io
  logo is visible at the bottom right of the canvas and nothing overlaps it.
- ☐ Close the side panel with × and reload: it stays closed. *Panel* opens it again.
- ☐ *Levels* tab: the ten levels with their band colours. Status bar: the five bands.
- ☐ **⋯ → About**: the version, and the open-source packages with their licences; bpmn-js
  shows *bpmn.io License* and opens to its text.

---

## G2: levels and notes

Automated part: `npm run verify` also runs `scripts/integration.mjs` (levels, annotations,
undo, notes, copy/paste, reopen, invalid levels, PNG without tool-only graphics).

### 6. Levels

- ☐ Select a step in *Role*: the side panel shows the scale 1–10. Click 5: an orange `L5`
  badge on the step, an annotation "Automation L5: …" linked to it, the meaning below the
  scale. Ctrl+Z removes both at once; Ctrl+Y brings both back.
- ☐ With the step selected, press 8, then 0: the badge becomes `L8`, then `L10`, and the
  annotation text follows.
- ☐ The `L` entry of the context pad (next to the step when selected) opens the level menu;
  the current level has a ✓.
- ☐ A new step in *AI agent* shows a dashed `L?`. Setting a level shows the badge and adds no
  annotation; *Show as annotation* adds it.
- ☐ Edit the text of a generated annotation by double-clicking it, then change the level: your
  text stays.
- ☐ Delete a step with an annotation: the annotation goes too.
- ☐ Select a gateway: no scale, a hint to set the level on the deciding step.

### 7. Notes

- ☐ Type notes for a step, a lane, the pool, and the process (nothing selected). A small page
  icon appears on the step, lane or pool; hovering the element shows the notes.
- ☐ While typing, the orange dot shows unsaved changes. Press Ctrl+S without leaving the
  field: the notes are in the saved file.
- ☐ The ¶ entry of the context pad opens the panel (even when closed) on the notes field.

### 8. PNG and other tools

- ☐ Export PNG: badges, annotations and the AI tag show; `L?` and the notes icons do not.
- ☐ Open the saved file in Camunda Modeler: diagram, annotations, notes (as documentation)
  and the lane are there. Save it there, reopen it here: the levels are still there.
- ☐ Keyboard only: Tab reaches the scale, *Clear level*, *Show as annotation* and the notes
  field; Space/Enter sets a level.

---

## G3: lanes and palette

Automated part: `npm run verify` also checks the AI lane switch (attribute and both colour
formats), lane moves with undo, nested lanes, the palette entries and *Change type…*.

### 9. Lanes

- ☐ Select the *Role* lane: the context pad has **AI**, **↓** (no ↑ at the top) and ¶. Click
  **AI**: the lane turns violet with the AI tag, and steps in it without a level show `L?`.
  Ctrl+Z undoes it in one step.
- ☐ The side panel of a lane has the *AI lane* switch and *Move up* / *Move down*; the button
  at the end is disabled.
- ☐ Build a process of 4 lanes (pool → *Add lane*) with about 15 steps, connections between
  lanes and a few annotations. Move lanes up and down several times: every step, annotation
  and connection stays in its lane; Ctrl+Z puts everything back.
- ☐ Save, reopen: the lane order is kept.
- ☐ Open the file in Camunda Modeler: the AI lane is tinted violet there too.

### 10. Palette

- ☐ The palette has: hand, lasso, space, connect; start, intermediate, timer, message and end
  events; exclusive and parallel gateways; task, sub-process, pool; text annotation. No data
  object, data store or group.
- ☐ Select a task: *Change type…* in the side panel (and the wrench in the context pad) turns
  it into a user task, service task and so on.

## G6: release 1.0

On the release build, from the copy in the agreed location (not from `dist/`), once in Edge
and once in Chrome.

### 11. Full rerun

- ☐ Sections 1–10 above, in Edge.
- ☐ Sections 1–10 above, in Chrome.

### 12. Release package

- ☐ The folder holds `process-studio.html`, `quick-guide.html`, `quick-guide.pdf`,
  `example-invoice-approval.bpmn`, `third-party-licences.txt` and `SHA256SUMS.txt`.
- ☐ The checksums match: in PowerShell, `Get-FileHash process-studio.html` gives the value in
  `SHA256SUMS.txt` (case does not matter). Same for the guide.
- ☐ **⋯ → About** shows `1.0.0`, with no `-rc`. The guide's header says *Version 1.0.0*,
  without *pilot*, and its *Help* box names the real place for problems.
- ☐ The guide's *Start it* names the place where you found the tool.
- ☐ The guide PDF prints on one A4 page.
- ☐ Open `example-invoice-approval.bpmn` from the package: three lanes, levels 8, 7, 3, 5, 9.

### 13. Visio

- ☐ Export PNG of the example; in Visio, *Insert → Pictures*: the picture is sharp at 100 %.
- ☐ If the company allows a BPMN add-in for Visio: open the example's `.bpmn` with it and
  note what survives (lanes, names, levels as annotations, colours). Only then extend what
  the guide promises.

### What to report

- Browser and version (from *About* in the browser menu), Windows version.
- Every box not ticked, with what happened and a screenshot.
- Whether the save dialog of step 2 opened in the right folder with the right name, and the
  exact words of any question it asked.
