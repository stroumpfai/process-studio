# Process Studio: technical design

Status: draft for implementation. Date: 2026-12-11, updated after the mockup review and, on
2026-12-14, after the File System Access PoC: **single-file mode** (§9, §12).
Source: [process-studio.md](process-studio.md) (vision, use cases, scope, decisions). This
document says **how** to build it; it doesn't repeat the why. Decisions 1–8 are in the source
document; this document adds decisions 9 onward (see *Design decisions*). Those that change
the scope (24, 26–29) are repeated in the source document under the same numbers.
Screens: [Process Studio mockups](https://claude.ai/artifact/QynFkXFL721FHirzSJZRTh). Layout B
("Canvas first") is the chosen one and is a clickable prototype; §8 describes it.

## 1. Summary

Process Studio is a single, self-contained HTML file built from a small JavaScript project.
At its core is a **bpmn-js `Modeler`**, extended with a few custom modules:

- an **automation module**: level 1–10 on activities, badges drawn in SVG, generated text
  annotations, a legend;
- a **lane module**: AI lane marking and colouring, and lane reordering;
- a **notes module**: free-text notes on any element, stored as standard `bpmn:documentation`;
- a **reduced palette** and context pad;
- a **canvas-first shell**: top bar with a file menu, a closable side panel (*Properties*,
  *Levels*), a status bar with the legend;
- a **file module**: single files opened and saved through the browser's open and save dialogs
  (File System Access API), with a fallback that uses the classic file picker and a download;
- a **PNG export**.

A build step inlines all JavaScript, CSS and fonts into `process-studio.html`. At runtime the
page makes no network requests, and a Content Security Policy enforces this.

## 2. Constraints

| Constraint | Consequence for the design |
|------------|----------------------------|
| One HTML file, opened from disk (`file://`) | Everything is inlined at build time; no ES module imports at runtime, no web workers loaded from files, no external fonts |
| No network access | CSP `connect-src 'none'`; no CDN; no telemetry |
| Edge and Chrome only | We can use the File System Access API, `structuredClone`, modern ES syntax; no polyfills |
| Users are not BPMN experts | Reduced palette, a side panel in plain words, defaults that work (template with two lanes) |
| bpmn.io licence | The `powered by bpmn.io` watermark (bottom right of the canvas) must stay visible and must not be overlapped. No UI element is placed over the canvas's bottom-right corner |
| Standard BPMN 2.0 files | All custom data goes into extension attributes in our own namespace; the file stays valid for other tools |

## 3. Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│ process-studio.html                                                      │
│                                                                          │
│  App shell (main.js)                                                     │
│   ├─ Top bar + file menu ──┐                                             │
│   ├─ Status bar + legend   │──► DocumentController ──► FileService       │
│   ├─ Side panel ─────────┐ │      (current file,       ├─ SingleFileStore│
│   │  (Properties, Levels)│ │       dirty state)        │  (dialogs)      │
│   │                      ▼ ▼                           └─ FallbackStore  │
│   └─ Canvas ──► bpmn-js Modeler                           (picker/download)
│                  ├─ core bpmn-js modules                                 │
│                  ├─ render       (StudioRenderer: badges, AI tag, notes  │
│                  │                marker)                                │
│                  ├─ automation   (AutomationService, AnnotationSync,     │
│                  │                LevelPopupProvider)                    │
│                  ├─ notes        (NotesService)                          │
│                  ├─ lanes        (AiLaneService, LaneMoveHandler)        │
│                  ├─ palette      (CustomPaletteProvider)                 │
│                  └─ contextPad   (CustomContextPadProvider)              │
│                                                                          │
│  PngExporter (modeler.saveSVG → canvas → PNG blob) ──► FileService       │
└──────────────────────────────────────────────────────────────────────────┘
```

Principles:

- **Every change to the diagram goes through the bpmn-js command stack.** Setting a level,
  toggling an annotation, marking an AI lane, moving a lane and editing notes are all
  commands, so undo/redo, dirty tracking and the side panel work the same way for every change.
- **The XML is the only source of truth.** The tool keeps no state about a diagram outside the
  BPMN model. Badges, lane tint, notes markers and the side panel are derived from the model.
- **The UI shell knows nothing about BPMN internals.** It talks to the modeler through a few
  services (`automationService`, `aiLaneService`, `notesService`, `modeler.saveXML/importXML`)
  and listens to events (`selection.changed`, `elements.changed`, `commandStack.changed`).

## 4. Project layout and build

```
process-studio/
├─ process-studio.md          vision and scope
├─ design.md                  this document
├─ package.json               bpmn-js and build tooling, exact versions pinned
├─ vite.config.js             single-file build
├─ index.html                 page shell, CSP meta tag
├─ src/
│  ├─ main.js                 bootstrap, layout, wiring, keyboard shortcuts
│  ├─ modeler.js              creates the Modeler with modules and moddle extension
│  ├─ automation/
│  │  ├─ levels.js            level table, bands, colours, annotation text (single source)
│  │  ├─ automation.json      moddle descriptor for the auto: namespace
│  │  ├─ AutomationService.js get/set level, annotation on/off (commands)
│  │  ├─ SetLevelHandler.js   command handler: automation.setLevel
│  │  ├─ AnnotationSync.js    command interceptor: keeps generated annotations consistent
│  │  ├─ LevelPopupProvider.js popup menu with the 10 levels
│  │  └─ index.js             diagram-js module definition
│  ├─ render/
│  │  └─ StudioRenderer.js    level badges, AI tag on lanes, notes marker
│  ├─ notes/
│  │  ├─ NotesService.js      get/set notes (bpmn:documentation) as one command
│  │  └─ index.js
│  ├─ lanes/
│  │  ├─ AiLaneService.js     mark/unmark AI lane (attribute + colour)
│  │  ├─ LaneMoveHandler.js   command handler: lane.moveUp / lane.moveDown
│  │  └─ index.js
│  ├─ palette/CustomPaletteProvider.js
│  ├─ contextpad/CustomContextPadProvider.js
│  ├─ files/
│  │  ├─ FileService.js       picks the store; open, save, save as and export flows
│  │  ├─ SingleFileStore.js   open and save dialogs (File System Access API)
│  │  ├─ FallbackStore.js     file input + download (limited mode)
│  │  ├─ DocumentController.js current document: name, file, dirty state, import, XML
│  │  ├─ dirtyTracker.js      unsaved-changes tracking on the command stack position
│  │  └─ fileNames.js         Windows-safe file names
│  ├─ export/png.js
│  ├─ ui/                     menus, sidePanel (properties, levels), levelScale, notesField,
│  │                          statusBar (legend), dialogs, notices, prefs (localStorage)
│  ├─ templates/newProcess.js  new-process XML, built from the process name
│  └─ styles.css
├─ poc/fs-access-poc.html     standalone PoC (see §12), no build, no dependencies
└─ test/
   ├─ unit/                   pure functions (levels, scaling, file names, dirty state, XML)
   ├─ fixtures/               .bpmn files, including ones saved by other tools
   └─ manual.md               manual checklists for gates G0 and G1
scripts/check-build.mjs       build check (single file, CSP, no external resources, size)
scripts/smoke.mjs             smoke test of the built file from file:// in installed Edge/Chrome
```

**Build.** Vite with `vite-plugin-singlefile` bundles `index.html`, all JS and CSS into
`dist/process-studio.html`. bpmn-js's CSS is imported from its package; for the icon font we
use `bpmn-font/css/bpmn-embedded.css`, which carries the font as a data URL. Any other asset
must be inlined as a data URL, and a build check fails if the output contains `src="http`,
`href="http` (except the watermark link) or `url(http`. The first `@font-face` of
`bpmn-embedded.css` (EOT and SVG, for IE and old Safari) is removed at build time: it would
add an SVG file next to the HTML, and Chromium uses the embedded WOFF/TTF anyway.

**Content Security Policy** (meta tag in `index.html`):

```
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';
img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'
```

`'unsafe-inline'` is unavoidable for a single file; the policy's value is that it blocks every
network fetch, which security reviewers can check in one line. Navigation (the watermark link)
is not affected.

**Versioning.** Semantic version in `package.json`, injected at build time. It appears in the
About dialog and in the `exporterVersion` attribute of every saved file. The output file name
stays `process-studio.html` so links and pinned tabs keep working.

**Licences.** The About dialog lists every third-party package bundled into the file, with its
version, licence name and licence text (LICENSE plus any NOTICE file). The build makes the list
from the modules it actually read (`scripts/licences.mjs`, called from `vite.config.js` after
minification, which replaces a placeholder in the code), so it can't drift from what ships. The
build check fails if the list is missing or lacks bpmn-js; the release package adds the same
list as `third-party-licences.txt`.

## 5. File format

### 5.1 Namespace and moddle descriptor

Prefix `auto`, namespace URI **`urn:process-studio:automation:1.0`** (decided 2026-12-14). A
URN needs no domain and never resolves; it only has to be unique and stable. It can't change
once files with levels exist without a migration. The last segment is the format version.

`src/automation/automation.json`:

```json
{
  "name": "ProcessStudioAutomation",
  "uri": "urn:process-studio:automation:1.0",
  "prefix": "auto",
  "xml": { "tagAlias": "lowerCase" },
  "types": [
    {
      "name": "AutomatedActivity",
      "extends": [ "bpmn:Activity" ],
      "properties": [ { "name": "level", "isAttr": true, "type": "Integer" } ]
    },
    {
      "name": "AutomationLane",
      "extends": [ "bpmn:Lane" ],
      "properties": [ { "name": "aiLane", "isAttr": true, "type": "Boolean" } ]
    },
    {
      "name": "GeneratedAnnotation",
      "extends": [ "bpmn:TextAnnotation" ],
      "properties": [ { "name": "generated", "isAttr": true, "type": "Boolean" } ]
    }
  ]
}
```

It is registered with `new Modeler({ moddleExtensions: { auto: automationDescriptor } })`.
Code reads and writes the values with `bo.get('auto:level')` and
`modeling.updateProperties(element, { 'auto:level': 5 })`.

| Attribute | On | Values | Meaning |
|-----------|----|--------|---------|
| `auto:level` | any `bpmn:Activity` (tasks of every type, sub-process, call activity) | integer 1–10; absent = not set | Automation level of the step |
| `auto:aiLane` | `bpmn:Lane` | `true`; absent = normal lane | The lane is an AI lane |
| `auto:generated` | `bpmn:TextAnnotation` | `true`; absent = user's annotation | The annotation was created by the tool to show a level; the tool may rewrite or delete it |

There is no attribute for "annotation on/off". The **presence of a generated annotation
associated with the step is the state**. This avoids a flag that could disagree with the
diagram, and it works if another tool deletes the annotation.

### 5.2 Example

```xml
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
    xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
    xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
    xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
    xmlns:bioc="http://bpmn.io/schema/bpmn/biocolor/1.0"
    xmlns:color="http://www.omg.org/spec/BPMN/non-normative/color/1.0"
    xmlns:auto="urn:process-studio:automation:1.0"
    id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn"
    exporter="Process Studio" exporterVersion="1.0.0">
  <bpmn:collaboration id="Collaboration_1">
    <bpmn:participant id="Participant_1" name="Invoice approval" processRef="Process_1" />
  </bpmn:collaboration>
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:laneSet id="LaneSet_1">
      <bpmn:lane id="Lane_1" name="Accountant">
        <bpmn:flowNodeRef>Task_Check</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_2" name="AI agent" auto:aiLane="true">
        <bpmn:flowNodeRef>Task_Extract</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:serviceTask id="Task_Extract" name="Extract invoice data" auto:level="7" />
    <bpmn:userTask id="Task_Check" name="Check invoice" auto:level="4">
      <bpmn:documentation>Compare the invoice with the purchase order and the delivery note.</bpmn:documentation>
    </bpmn:userTask>
    <bpmn:textAnnotation id="TextAnnotation_1" auto:generated="true">
      <bpmn:text>Automation L4: AI suggests one option</bpmn:text>
    </bpmn:textAnnotation>
    <bpmn:association id="Association_1" sourceRef="Task_Check" targetRef="TextAnnotation_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_1">
      <bpmndi:BPMNShape id="Lane_2_di" bpmnElement="Lane_2" isHorizontal="true"
          bioc:stroke="#7c3aed" bioc:fill="#f5f3ff"
          color:border-color="#7c3aed" color:background-color="#f5f3ff">
        <dc:Bounds x="190" y="230" width="800" height="150" />
      </bpmndi:BPMNShape>
      <!-- other shapes and edges omitted -->
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
```

Notes:

- Colours live on the **DI shape**, not the semantic lane. `modeling.setColor` writes both
  the bpmn.io (`bioc:`) and the OMG (`color:`) attributes, so Camunda Modeler and other tools
  that support either show the tint.
- Before every save, `exporter` and `exporterVersion` are set on `bpmn:Definitions` (standard
  BPMN attributes). They help when a file causes trouble.
- Files without a pool (lanes directly in a process) and files without lanes are opened and
  saved as they are. Only *new* processes use the template with a pool.
- Notes use the standard `bpmn:documentation` child element (§5.3), not the `auto:`
  namespace.

### 5.3 Notes

Notes are stored in `bpmn:documentation`, which BPMN allows on every element. No extension is
needed, and Camunda Modeler and most other BPMN tools show and edit it.

| Notes of | Stored on |
|----------|-----------|
| A step, event, gateway or lane | That element |
| A pool | Its `bpmn:Participant` |
| The process (nothing selected) | The main pool's `bpmn:Participant`; in a file without pools, the `bpmn:Process` |

Rules:

- The tool reads and edits the **first** `bpmn:documentation` of an element as plain text.
  Further documentation elements (written by other tools) are kept untouched.
- Clearing the text removes that documentation element, so no empty elements are written.
- Copy/paste copies notes with the element (standard bpmn-js behaviour; covered by a test).

### 5.4 Reading files and format evolution

- **Validation on import.** A `auto:level` that is not an integer 1–10 is ignored for display
  (no badge) and reported once in a notice; it is left in the file untouched until the user
  sets a level on that step. One exception, from bpmn-moddle: a value that is not a number
  (`auto:level="abc"`) is read as `NaN` and written back as `"NaN"`; integers out of range
  (`12`) are written back unchanged.
- **Files from other tools** have no `auto:` attributes. They open normally, with no levels.
- **Files from a newer version** (a different `auto` namespace, e.g. `urn:process-studio:automation:2.0`): bpmn-js
  keeps unknown attributes in `$attrs` and writes them back on save, so no data is lost. The
  page shows a notice: "This file was saved by a newer version of Process Studio. Levels are
  not shown." (Detected by scanning `definitions.$attrs` for an `xmlns:*` whose value starts
  with `urn:process-studio:automation:` but isn't `…:1.0`.)
- **Additive changes** (e.g. allowing levels on gateways one day) keep the `1.0`
  namespace: a new property or a wider `extends` doesn't break older files or older pages.
  Only a change of meaning requires `2.0` and an import migration.

## 6. Automation module

### 6.1 Levels table (`levels.js`)

One module holds the table from the source document and everything derived from it. Nothing
else hard-codes level text or colours.

```js
export const LEVELS = [
  { level: 1,  label: 'Manual, no AI assistance', meaning: 'The AI offers no assistance: …' },
  // … levels 2–10 as in process-studio.md
];

export const BANDS = [
  { id: 'manual',    name: 'Manual',           levels: [1],       fill: '#4b5563', text: '#ffffff' },
  { id: 'support',   name: 'Decision support', levels: [2, 3, 4], fill: '#1d4ed8', text: '#ffffff' },
  { id: 'shared',    name: 'Shared',           levels: [5, 6],    fill: '#fdba74', text: '#111827' },
  { id: 'automated', name: 'Automated',        levels: [7, 8, 9], fill: '#c2410c', text: '#ffffff' },
  { id: 'autonomous',name: 'Autonomous',       levels: [10],      fill: '#7f1d1d', text: '#ffffff' },
];

export const isValidLevel = (n) => Number.isInteger(n) && n >= 1 && n <= 10;
export const bandOf = (level) => BANDS.find(b => b.levels.includes(level));
export const annotationText = (level) => `Automation L${level}: ${LEVELS[level - 1].label}`;
```

The colours were chosen in the mockup review. Neighbouring bands differ in lightness, not only
in hue, and no badge uses the AI lane's violet. Text contrast on the badges: grey 7.6:1, blue
6.7:1, light orange (dark text) 10.5:1, dark orange 5.2:1, deep red 10.0:1. The badge always
shows the number, so the level never depends on colour alone.

`BANDS` also carries a light tint, a tint border and a tint text colour per band, used by the
level scale in the side panel (§8.3).

### 6.2 Which elements carry a level

`canHaveLevel(element)` is true for `bpmn:Activity` (all task types, sub-processes, call
activities) and for nothing else (decided 2026-12-14). **Gateways get no level:** a gateway
only routes on a result a step already produced, so the decision work, and its level, belong
to that step ("Check invoice" before "Approved?"). With a gateway selected, the side panel says
so (§8.3). Events get no level either. Allowing gateways later would mean changing
`canHaveLevel`, the descriptor's `extends` and the badge position, and stays format `1.0`.

### 6.3 Badge rendering (`StudioRenderer`)

Badges must be part of the **SVG**, not HTML overlays, because the PNG export starts from
`modeler.saveSVG()`, which contains only SVG. Overlays would be lost in the export.

- `StudioRenderer` extends diagram-js `BaseRenderer` with a priority above the default
  `BpmnRenderer` (e.g. 1500). For activities with a valid level, activities in an AI lane
  without one, AI lanes and elements with notes (§6.8), `drawShape`
  calls `bpmnRenderer.drawShape(parentGfx, element)` and then adds its own elements.
  `getShapePath` delegates to the BPMN renderer, so connections and snapping are unchanged.
- **Level badge:** a rounded rectangle 30 × 16 px with the text `L5`, centred on the
  activity's top-right corner (x = width − 15, y = 0, with 4 px of overlap outside). The top-left
  holds the task type icon and the bottom centre holds markers, so the top right is free.
- **Missing level in an AI lane** (decided 2026-12-14): an activity in an AI lane with no
  level shows a placeholder badge in the same place: dashed grey outline, text `L?`, no fill.
  It disappears as soon as a level is set. A level is **not required**: saving is never
  blocked and there is no count or warning elsewhere; the gap shows on the step itself.
  The placeholder is **tool only**: it is not in the PNG.
- **AI tag:** a rounded rectangle with the text `AI` at the top of the lane's 30 px header
  strip (the strip that holds the vertical lane name).
- **All styling is inline** (`fill`, `stroke`, `font-family: Arial, sans-serif`,
  `font-size`, `font-weight`) as SVG attributes, never CSS classes, so that it survives
  `saveSVG()` and the PNG conversion.
- The badge elements get `pointer-events: none` so they don't steal clicks from the shape.
- **Tool-only graphics** (the `L?` placeholder and the notes marker, §6.8) carry the attribute
  `data-ps-export="omit"`. The PNG export removes them from the `saveSVG()` output (§10).
- Redrawing is automatic: changing `auto:level` through `modeling.updateProperties` fires
  `element.changed`, which redraws the shape.

### 6.4 Setting a level (`AutomationService`, `SetLevelHandler`)

API used by the context pad, popup menu and side panel:

```js
automationService.getLevel(element)              // 1–10 or undefined
automationService.setLevel(element, levelOrNull) // one undoable command
automationService.hasAnnotation(element)         // generated annotation present?
automationService.setAnnotation(element, on)     // one undoable command
automationService.isInAiLane(element)
```

`setLevel` executes the custom command `automation.setLevel`. Its handler does its work in
`postExecute` through `modeling` calls, so the whole change is **one undo step**:

| Before | Action | Result |
|--------|--------|--------|
| no level | set level *n* | `auto:level = n`; if the step is **not** in an AI lane, create a generated annotation (default on) |
| level *m* | set level *n* | `auto:level = n`; if a generated annotation exists, rewrite its text; annotation presence unchanged |
| level *m* | clear level | remove `auto:level`; delete the generated annotation if any |

The default is applied **only when a level is first set**. Later, moving the step to another
lane doesn't add or remove its annotation: the user's choice stands.

`setAnnotation(element, true)` creates a `bpmn:TextAnnotation` with `auto:generated = true` and
the text from `annotationText(level)`, 170 × 46 px, placed at one of three spots: above and to the right of the step,
to its right, below and to the right. It takes the first spot that covers no other shape and
stays inside the step's lane, else the first such spot inside the pool, else the spot to the
right. It never covers the step or its badge. It then connects it with `modeling.connect(step, annotation)` (the
association goes from the step to the annotation). `setAnnotation(element, false)` removes
it.

Finding a step's generated annotation: among the step's incoming and outgoing
`bpmn:Association` connections, the one whose other end is a `bpmn:TextAnnotation` with
`auto:generated = true`. Both directions are checked because other tools may reverse it.

Lane membership (`isInAiLane`): the innermost lane whose `flowNodeRef` contains the step; if
nested lanes are used, a step is in an AI lane when that innermost lane has `auto:aiLane`.

### 6.5 Keeping annotations consistent (`AnnotationSync`)

A `CommandInterceptor` covers the cases where the user acts on the diagram directly:

| Event | Rule |
|-------|------|
| A step with a generated annotation is deleted (`shape.delete`, pre-execute) | Delete the generated annotation too. bpmn-js deletes the association but would leave an orphaned annotation |
| The user edits the text of a generated annotation (`element.updateLabel`, post-execute) | Remove `auto:generated`. The text is now the user's and the tool will never overwrite it. The step's "Show as annotation" checkbox then shows off |
| The user deletes a generated annotation | Nothing to do: absence means "off" |
| Copy/paste of a step | The level is copied with the business object. The annotation is copied only if it was selected too. Covered by a test, because property copying depends on bpmn-js's `ModdleCopy` |

All these rules run inside the command that triggered them, so undo reverts them together.

### 6.6 Choosing a level in the UI

- **Context pad** of an activity: an extra entry "Automation level" (icon: a small gauge, or
  the badge text). It opens a popup menu (`LevelPopupProvider`, registered with diagram-js
  `popupMenu` under the id `automation-level`) with "Not set" and the 10 levels, each shown as
  `L5 · AI acts if the human approves`, the current one marked. This is how a level is set
  when the side panel is closed.
- **Side panel**, *Properties* tab (§8.3): a scale of ten buttons in the band colours, the
  current level filled, "Human does it … AI does it" under it; the long *meaning* of the level
  below; "Clear level"; and a "Show as annotation" switch.
- **Keyboard:** with one activity selected, keys `1`–`9` and `0` (= 10) set the level and
  `Backspace` is left to bpmn-js. These keys only act when the canvas has focus and no label is
  being edited.

### 6.7 Legend

Two places, both generated from `BANDS` and `LEVELS` and part of the page, not the diagram (so
not in the PNG; out of MVP scope, see §13):

- the **status bar** shows one colour chip per band with its levels and name
  ("5–6 Shared"), always visible;
- the side panel's **Levels** tab lists all ten levels with badge, short label and meaning,
  and names the source (Parasuraman, Sheridan & Wickens, 2000).

### 6.8 Notes (`NotesService`)

```js
notesService.getNotes(element)          // plain text, '' if none
notesService.setNotes(element, text)    // one undoable command; '' removes the documentation
notesService.processNotesTarget()       // main participant, or the process without pools (§5.3)
```

- `setNotes` runs `modeling.updateProperties(element, { documentation: [...] })` with a new
  `bpmn:Documentation` replacing the first one, or removing it when the text is empty. One
  call is one command.
- **Editing in the side panel commits on blur**, not on every keystroke, so a whole edit is one
  undo step. Until then the side panel reports the edit as pending, and the document shows as
  dirty. Save, export, open, closing the panel and changing the selection all blur the field
  first (`sidePanel.flush()`), so no typed text is lost.
- **Marker:** `StudioRenderer` draws a small page icon (12 px, inline SVG styles) in the
  bottom-right corner of an activity that has notes, and in the bottom of the header strip of
  a lane or pool. The bottom centre of an activity holds the BPMN markers, so the bottom right
  is free. Events and gateways show no marker in the MVP; their notes are in the side panel.
- **Not in the PNG** (decided 2026-12-14): a reader of a picture can't hover to read a note,
  so the marker is tool-only (`data-ps-export="omit"`, §6.3) and the PNG has no notes at
  all. An "Export with notes" option (numbered markers and the texts under the diagram) is a
  *Later* candidate.
- **Hover:** the renderer adds an SVG `<title>` with the first 200 characters of the notes to
  the element's graphics, so the browser shows them as a tooltip. A `<title>` is not drawn,
  so it doesn't change the PNG.
- The context pad of every element gets a **Notes** entry that opens the side panel (if it is
  closed) on *Properties* and focuses the notes field.

## 7. Lanes and pools

### 7.1 New process template

`src/templates/newProcess.js` builds the XML from the process name: a collaboration with one participant named after the process,
two lanes, no flow nodes except a start event in the role lane.

| Lane | Name | `auto:aiLane` | Height |
|------|------|---------------|--------|
| 1 | "Role" (selected for renaming after creation) | — | 150 |
| 2 | "AI agent" | `true` | 150 |

Pool width 800 px. Both lanes can be renamed and deleted; nothing treats the AI lane as
special except its attribute.

### 7.2 Add, remove, rename lanes, add pools

Native bpmn-js behaviour, kept as is: "Add lane above/below" and "Divide into two/three lanes"
in the context pad of a pool or lane; delete from the context pad; rename by double-click.
Pools: "Participant" palette entry; message flows through the normal connect tool.

### 7.3 Marking an AI lane (`AiLaneService`)

`aiLaneService.setAiLane(lane, on)` runs as one command (composed of two `modeling` calls in
a small handler's `postExecute`):

- on: `updateProperties(lane, { 'auto:aiLane': true })` and
  `setColor(lane, { fill: '#f5f3ff', stroke: '#7c3aed' })`;
- off: `updateProperties(lane, { 'auto:aiLane': undefined })` and
  `setColor(lane, { fill: undefined, stroke: undefined })`.

The **attribute** decides whether a lane is an AI lane; the colour is only for other tools. If a
file has the attribute but lost its colour (edited elsewhere), the renderer still shows the AI
tag, and the next toggle restores the colour.

Available from the lane's context pad ("Mark as AI lane" / "Unmark AI lane") and the side
panel.

### 7.4 Reordering lanes (`LaneMoveHandler`)

bpmn-js has no lane reordering, so this is custom and the **riskiest editor feature**: spike
it early (milestone 3).

Command `lane.move` with `{ lane, direction: 'up' | 'down' }`, available for a lane that has a
sibling in that direction (same parent lane set):

1. Let A be the upper and B the lower of the two adjacent sibling lanes, with heights hA, hB.
2. Collect, before anything moves, the flow nodes in each lane (from `flowNodeRef`,
   including those of nested lanes), their generated annotations wherever they are, and other
   shapes whose centre is within the lane's bounds. Text annotations of a collaboration belong
   to its root, not to the pool, so both are searched.
3. Swap the lanes' bounds: B gets `y = A.y`, A gets `y = A.y + hB`, both keep their
   heights; nested lanes move with their lane (the low-level `execute`/`revert` of the handler
   updates `shape.y` and DI bounds and returns the lanes as changed).
4. Swap their order in the parent `laneSet.lanes` array, so the XML order matches the picture.
5. In `postExecute`, move B's contents up by hA and A's contents down by hB
   (`modeling.moveElements` with the hint `autoResize: false`, so a step taller than its lane
   doesn't grow the pool mid-way). Connections between the two lanes are re-laid out by
   bpmn-js, and its lane-reference behaviour recomputes `flowNodeRef` from the new positions,
   which matches the lanes already swapped in step 3.

Built and tested in phase 3 (2026-12-15): 4 lanes of different heights with steps,
connections and annotations, nested lanes, undo/redo, save and reopen.

Exposed as "Move lane up / down" in the lane's context pad and as two buttons in the side
panel. Drag-and-drop reordering is not in the MVP.

## 8. User interface

Layout B of the mockups ("Canvas first"), chosen in the review. The clickable prototype in the
mockups shows the behaviour described here.

### 8.1 Layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ◼ [Invoice approval.bpmn ● ▾]        ↶ ↷  [Panel] [Export PNG] [Save] [⋯]│
├────────────────────────────────────────────────────────┬─────────────────┤
│ Canvas (bpmn-js)                                       │ Side panel   ×  │
│  palette                                               │Properties Levels│
│  ┌─────────────────────────────────────────┐           │  selected       │
│  │ pool / lanes / steps                     │           │  element …      │
│  └─────────────────────────────────────────┘           │  Notes          │
│                                    powered by bpmn.io ↘│                 │
├────────────────────────────────────────────────────────┴─────────────────┤
│ Unsaved changes                          ■1 Manual ■2–4 … ■10 Autonomous │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Top bar:** app mark; the **file menu** button showing the file name, with a dot when
  there are unsaved changes; undo and redo; the **Panel** toggle; Export PNG; Save (primary);
  and a **⋯ menu** with New process, Save as… and About.
- **Canvas:** takes all the room the side panel leaves. The palette sits at its top left.
- **Side panel** (320 px, at most 360 px): tabs *Properties* and *Levels*, and a × to close
  it. It can be closed and stays out of the way (§8.2).
- **Status bar:** saved state (with *Limited mode* in front when saving falls back to
  downloads, §9.1), and the legend (§6.7).
- The canvas is its **own grid cell**; the side panel is a sibling, never an overlay, so the
  watermark at the canvas's bottom-right is never covered. Menus open downwards from the top
  bar, and notices (toasts) appear at the top centre of the canvas.
- The page title shows `● name.bpmn – Process Studio` when there are unsaved changes.

### 8.2 The side panel stays out of the way

- **Closing:** the × in the panel or the **Panel** button in the top bar. Closed, the canvas
  takes the full width.
- **Selecting doesn't reopen it.** With the panel closed, levels are still set through the
  context pad's level menu (§6.6) and the level keys.
- **Reopening:** the Panel button, or the **Notes** entry of the context pad, which opens the
  panel on *Properties* with the notes field focused.
- Open or closed, and the last tab, are remembered between sessions (localStorage key
  `process-studio-ui-v1`, with the other UI preferences).
- There is **no summary tab**, and no automation summary anywhere. The review found it not
  needed; the status bar legend and the badges carry the overview.

### 8.3 Properties tab

| Selection | Contents |
|-----------|----------|
| Nothing | "Process" heading: process name (= main participant name), file name; "1 pool, 2 lanes, 4 steps" and how many steps have a level; **Notes** of the process; a hint: select a step to set its level, a lane to mark it as an AI lane, and how to close the panel |
| Activity | Name as heading; type and lane (with the AI tag in an AI lane) and "Change type…" (opens the standard replace menu); **level scale** 1–10 (§6.6); the meaning of the current level in its band tint and "Clear level", or "No level set" (in an AI lane: "Steps in an AI lane usually have one"); "Show as annotation" switch with its default explained, disabled until a level is set; **Notes** |
| Lane | Name; number of steps in it; "AI lane" switch with a one-line explanation; Move up / Move down (disabled at the ends); a reminder that the level belongs to the step, not the lane; **Notes** |
| Pool | Name; Add lane; **Notes** |
| Gateway | Name; a line "Gateways have no level: set it on the step that makes the decision"; **Notes** |
| Event, other | Name; **Notes** |
| Several elements | "n elements selected"; if they are all activities, the level scale applies to all (one command) |

The **notes field** is a plain-text area of five lines, resizable, with a placeholder that
fits the element ("What happens in this step: rules, systems, people involved…"), and a line
under it: "Saved in the file as BPMN documentation, so other BPMN tools show it too."

Every change is a command (names use `modeling.updateLabel`, notes commit on blur, §6.8), so
it's undoable and marks the file dirty.

### 8.4 Levels tab

The ten levels, each with its badge, short label and meaning, under one line naming the
source. Read-only; it's the reference while setting levels.

### 8.5 File menu and ⋯ menu

- **File menu:** "Open file…" (`Ctrl+O`). In limited mode a line above it says that saving
  downloads a copy. Opening while there are unsaved changes shows the dialog of §9.3 first.
  There is no list of files: a page opened from disk can't read a folder (§12).
- **⋯ menu:** New process, Save as…, Report a problem…, About Process Studio.
- **Report a problem…** (added for the pilot) shows technical details to copy into feedback:
  version, build date, browser, window size, file mode, how the page was opened, diagram
  counts, unsaved changes, the last five unexpected errors of the session. No file name and
  nothing of the process: names and notes may be confidential.
- **About Process Studio** shows the version and build date, the offline promise, and the
  bundled packages with their licences (§4), each opening to its text in a scrolling list.
- **Fit on open:** a new or opened diagram is shown whole, at 100 % at most, clear of the
  palette on the left (`src/ui/fit.js`; bpmn-js's own fit puts wide diagrams under it).

### 8.6 Palette

`CustomPaletteProvider` registers with a higher priority and **filters** the default entries
(diagram-js palette updater function), then adds the missing ones:

| Kept from default | Added |
|-------------------|-------|
| hand, lasso, space, global connect | — |
| start event, intermediate event, end event | intermediate **timer** event, intermediate **message** event |
| task, exclusive gateway | **parallel** gateway |
| expanded sub-process, participant (pool) | **text annotation** |
| — | (removed: data object, data store, group) |

15 entries. The **replace menu** is left as standard (decision in the source document:
users change the task type through it).

### 8.7 Context pad

Default bpmn-js entries, plus:

- activities: "Automation level" (§6.6);
- every element: "Notes" (§6.8);
- lanes: "Mark/unmark AI lane", "Move lane up", "Move lane down";
- removed: "append data object/store" entries, if the bpmn-js version offers them.

### 8.8 Keyboard shortcuts

bpmn-js handles its own (undo/redo, copy/paste, delete, select all, tools). The app adds:
`Ctrl+S` save, `Ctrl+Shift+S` save as, `Ctrl+O` open, `Ctrl+E` export PNG (with
`preventDefault` so the browser doesn't act), and level keys (§6.6). There is no shortcut for
*New process*: browsers keep `Ctrl+N` for a new window and a page can't take it over.
bpmn-js's own keys work when the canvas has focus (click on it). Level keys are ignored
while a text field (name, notes) has focus.

### 8.9 Accessibility

Top bar, menus, side panel and dialogs are standard HTML controls with labels and work with
the keyboard; the menus use `role="menu"`, the tabs `role="tablist"`, the level scale is ten
buttons with `aria-pressed` and labels such as "Level 5: AI acts if the human approves". The
canvas has the accessibility of bpmn-js (limited for screen readers); the side panel makes
every automation setting and the notes reachable without the canvas once an element is
selected.

## 9. Files

### 9.1 Modes

The PoC (§12) showed what a page opened from disk may do in corporate Edge: it can use the
open and save dialogs, but it can't ask for any further permission (`requestPermission` fails
with "Not allowed to request permissions in a third-party context"). Picking a folder needs
such a permission, and so does writing into a file obtained from the open dialog. Hence
**single-file mode**. `FileService` picks the store at start:

```js
const singleFile = 'showOpenFilePicker' in window && 'showSaveFilePicker' in window;
```

| | Single-file mode (`SingleFileStore`) | Limited mode (`FallbackStore`) |
|--|--------------------------------------|-------------------------------|
| Open | Open dialog (`.bpmn`, `.xml`), or drop a file on the page | `<input type="file">`, or drop a file |
| Save, file already written in this session | Writes straight into the file | Downloads `name.bpmn` (the browser may add "(1)") |
| Save, file from the open dialog | Save dialog on the same folder and name; the user confirms *Replace*. Later saves go straight in | Downloads `name.bpmn` |
| Save, new process | Save dialog, suggested name `Process name.bpmn` | Asks for a name in the app, then downloads |
| Save as | Save dialog, starting next to the current file | Asks for a name in the app, then downloads |
| Export PNG | Save dialog, `name.png` next to the current file | Downloads `name.png` |
| Files remembered between sessions | No | No |

If a dialog fails at runtime with `SecurityError` (a policy), the page switches to limited
mode and says so in a notice.

### 9.2 Single-file mode details

- **The document's file** is `{ handle, writable, lastModified }`, or none for a new process.
  `writable` is true when the handle came from the save dialog, which grants write access,
  and false when it came from the open dialog or a drop. The app never calls
  `requestPermission`: from `file://` it always fails.
- **Open:** `showOpenFilePicker({ id: 'process-studio', types })`, `getFile()`, `text()`,
  `importXML()`. Record `lastModified`. A dropped file gives its handle through
  `DataTransferItem.getAsFileSystemHandle()` where the browser allows it, so the first save
  dialog starts next to the file; otherwise only the `File`.
- **Save:**
  1. Conflict check through the handle the document already has (read access is enough): if
     the file's `lastModified` is newer than the recorded one, ask "*name* was changed since you
     opened it: Overwrite / Save as a copy / Cancel". If the file is gone (`NotFoundError`),
     offer Save as.
  2. If `writable`: `createWritable()`, `write(xml)`, `close()`.
  3. Otherwise: a notice says to keep the name and confirm *Replace*, then the save dialog
     opens with `startIn: handle` and `suggestedName: handle.name`. The handle it returns
     replaces the document's handle and is writable, so later saves skip the dialog. If the
     user picks another name there, that file becomes the document's file.
  4. Record the new `lastModified`.
- **Save as:** the save dialog, starting next to the current file. The chosen file becomes the
  document's file; the process name inside the diagram doesn't change.
- **New:** asks for the process name in the app; the file is created at the first save,
  through the save dialog.
- **Handles are kept in memory only.** Reopening a handle in a later session would need
  `requestPermission`, so it isn't stored.
- Cancelling a dialog (`AbortError`) does nothing; the document stays as it was, dirty or not.

### 9.3 Dirty tracking and unsaved changes (`DocumentController`)

- `DocumentController` keeps `{ name, file, savedPosition }` (`file` as in §9.2).
- On `commandStack.changed` it reads the command stack position; the document is dirty when
  the position differs from the one recorded at the last open or save. (diagram-js exposes the
  position only internally as `_stackIdx`; the wrapper `getStackPosition()` isolates that
  access in one place and has a test so an upgrade that breaks it is caught.)
- When dirty: page title marker, status bar text, and a `beforeunload` handler.
- Before **open or new** while dirty: dialog "*name* has changes that are not saved" with
  Save / Discard changes / Cancel.

### 9.4 Errors

| Error | When | Response |
|-------|------|----------|
| `AbortError` | The user cancelled a dialog | Nothing |
| `SecurityError` | A dialog is blocked by policy | Switch to limited mode, with a notice |
| `NotAllowedError` | Write access lost during the session | Save through the save dialog (step 3 of §9.2) |
| `NoModificationAllowedError` / `InvalidStateError` | File locked (e.g. by a sync client) or changed during write | "Could not save. Try again or use Save as." The document stays dirty |
| `NotFoundError` | The file was moved or deleted since it was opened | Offer Save as |
| Import error (bpmn-js) | Invalid XML, not BPMN | Dialog with the parser message; the current diagram is kept |
| Import warnings | Unknown elements, missing DI | Notice "Opened with *n* warnings"; details in the console |

## 10. PNG export (`export/png.js`)

1. `const { svg } = await modeler.saveSVG()`. The SVG contains the diagram including badges
   and AI tags (§6.3), cropped to the diagram's bounding box with a margin.
2. Remove the tool-only graphics: parse the SVG with `DOMParser`, delete every element with
   `data-ps-export="omit"` (the `L?` placeholder and the notes markers, §6.3, §6.8), serialize
   it again. Parse width and height from the SVG's `viewBox`.
3. Scale: `s = min(2, 16384 / w, 16384 / h, sqrt(100e6 / (w × h)))`. 2× for normal diagrams;
   large ones are scaled down to stay inside the browser's canvas limits (16 384 px per
   side, and a 100-megapixel area cap to keep memory reasonable). If `s < 2`, a notice says
   the export was scaled down.
4. Load the SVG into an `Image` from a `blob:` URL (no external resources, so the canvas is
   not tainted), draw it on a canvas of `ceil(w·s) × ceil(h·s)` filled with white first.
5. `canvas.toBlob('image/png')`, then save it through `FileService` (§9.1).

The selection outline, hover effects and the watermark are not part of `saveSVG()` output and
don't appear in the PNG. The file name defaults to the process file name with `.png`.

## 11. Security and privacy

- No network: CSP (§4); no analytics; the only link is the bpmn.io watermark, opened only on
  click.
- The page reads and writes only the files the user chose in a dialog or dropped on it. File
  handles live in memory for the session only; nothing about files is stored. localStorage
  holds only UI preferences (side panel open or closed, last tab).
- Imported XML is parsed by bpmn-moddle (no `eval`, no script execution). Labels are rendered
  as SVG text, not HTML.

## 12. File System Access PoC (milestone 0, gate): result

`poc/fs-access-poc.html` is a standalone page with no dependencies, run in the target
environment. Each check has its own button (the API needs user gestures) and records pass or
fail with the error, the time the call took and whether a dialog opened; the tester adds what
they saw. **Copy results** gives text for the ticket, without folder or file names.

1. `isSecureContext`, presence of `showDirectoryPicker`, `showSaveFilePicker`,
   `showOpenFilePicker`.
2. Pick a folder and list it (read/write, then read only); for comparison, open one file with
   `showOpenFilePicker`.
3. Write `process-studio-poc.txt` in the folder, read it back, delete it.
4. Store the folder handle in IndexedDB; after a reload or a restart, reconnect.
5. a) save a PNG with `showSaveFilePicker`; b) reopen it with `showOpenFilePicker`; c) write
   into it after `requestPermission`; d) save over it with `showSaveFilePicker` on the same
   file, then save a second time without a dialog.
6. Fallback: open a file with `<input type="file">`, and download a file.

**Results** (Edge 158 on a corporate laptop, page and files on the local disk, 13–14 December
2026):

| Check | Result |
|-------|--------|
| 1 | Pass: secure context, all three pickers present |
| 2 | **Fail.** The folder dialog opens; after the user confirms a folder, `AbortError` ("The user aborted a request") with no message, in read/write and in read-only mode. One file through `showOpenFilePicker`: pass |
| 3, 4 | Not run: they need a folder from check 2 |
| 5 a, b | Pass. In a new session the reopened file's write permission is `prompt` |
| 5 c | **Fail:** `SecurityError: Not allowed to request permissions in a third-party context` |
| 5 d | Pass: the save dialog on the same file grants write access, and the second save needs no dialog |
| 6 | Pass |

**Reading.** Edge treats a page opened from `file://` as a third-party context and refuses
every permission request. Opening a folder needs one (the silent `AbortError` of check 2), and
so does writing into a file from the open dialog (5 c). The access the dialogs grant by
themselves works: read from the open dialog, read and write from the save dialog. This is
browser behaviour, not a company policy, so there is nothing for IT to change. Chrome and
synced folders were not tested; OneDrive is not a concern for now.

**Decision (G0, 2026-12-14): single-file mode** (§9). Folder mode is dropped; limited mode
stays as the fallback. Folder mode would come back only if the page were served from an
intranet web server (a first-party context), which is out of scope.

If a later check fails with `SecurityError` on the dialogs themselves, the administrators
should look at the Chromium policies `DefaultFileSystemReadGuardSetting`,
`DefaultFileSystemWriteGuardSetting`, `FileSystemReadBlockedForUrls`,
`FileSystemWriteBlockedForUrls`, and for the fallback `AllowFileSelectionDialogs`.

## 13. Out of scope in this design

Per the source document: collaborative editing, servers, simulation, Firefox/Safari, the
full BPMN palette. Also not in the MVP design: the legend and notes in the PNG (an "Export
with notes" option is a *Later* candidate), levels on gateways and events, drag-and-drop lane
reordering, a
folder view or recent files (not possible from `file://`, §12), and the "Later" candidates (SVG export, PNG with embedded source, process metadata,
autosave, more languages). The design leaves room for them: SVG export is step 1 of §10
saved directly; metadata fits as further `auto:` attributes on the participant or process.

An automation summary (counts of steps per level or band) is **not planned**, neither in the
side panel nor elsewhere: the mockup review found it not needed.

## 14. Testing

| Level | Tool | What |
|-------|------|------|
| Unit | Vitest | `levels.js` (bands cover 1–10 exactly once, annotation text), PNG scale function, file-name sanitising, namespace version detection |
| Browser integration | Vitest browser mode or Karma with headless Chrome (bpmn-js's own setup) | Create a modeler, run commands, assert model and XML: set/change/clear level with and without annotation, undo/redo of each, defaults by lane type, delete step removes annotation, edit annotation text drops `generated`, copy/paste keeps level, AI lane toggle sets attribute and both colour namespaces, lane move up/down (bounds, contents, `laneSet` order, undo), notes set/change/clear on a step, lane, pool and the process target (§5.3), other `documentation` elements kept, a notes edit is one undo step, pending notes flushed before save, copy/paste keeps notes, palette has exactly the expected entries, badges present in `saveSVG()` output, `L?` placeholder on AI-lane steps without a level only, no level possible on gateways and events, tool-only graphics (placeholder, notes markers) absent from the PNG's SVG |
| Round trip | Browser tests with fixtures | Open → save without changes → XML is equivalent; fixtures from Camunda Modeler and others open without errors and keep unknown extensions; file with invalid level; file with a future namespace |
| Build check | Script in CI | Output is one file, has the CSP meta tag, contains no external URLs except the watermark link, size within budget (alert above 1.5 MB) |
| Manual | Checklist in `test/manual.md` | Single-file mode on the target machines (open, first save confirms the file, later saves direct, conflict question), PNG of a large diagram, file opened in Camunda Modeler shows lanes, tint, annotations and notes (as documentation), side panel closed and reopened (state kept after a reload), watermark visible at every window size with the panel open and closed |

## 15. Implementation plan

The plan, with a test gate after each phase, is in
[implementation-plan.md](implementation-plan.md). In short:

| Phase | Content | Gate |
|-------|---------|------|
| 0 | File System Access PoC (§12) | G0: file mode of the MVP decided: single-file mode |
| 1 | Skeleton: single-file build, CSP, layout B shell, template, limited-mode open/save, PNG export | G1: offline, single file, round trip |
| 2 | Automation levels and notes | G2: automation and notes tests, Camunda interoperability, first-use check |
| 3 | Lanes and palette (starts with a lane-reordering spike) | G3: lane tests, tint in Camunda |
| 4 | Single-file mode (§9) | G4: manual checklist on a corporate laptop |
| 5 | Pilot with 3–5 users, two weeks | G5: real processes done, no data loss |
| 6 | Release 1.0 | G6: release build checked, guide published |

Phases 2, 3 and 4 can run in parallel after G1 (phase 4 also needs G0).

## 16. Design decisions

Decisions 1–8 are in [process-studio.md](process-studio.md#decisions).

| # | Decision | Reason |
|---|----------|--------|
| 9 | Badges and the AI tag are drawn by a **custom SVG renderer**, not HTML overlays | They must appear in the PNG, which is made from `saveSVG()` |
| 10 | **No "annotation on/off" attribute**: the presence of a generated annotation is the state | One source of truth; stays correct when another tool deletes the annotation |
| 11 | An annotation edited by hand **stops being generated** | The tool never overwrites the user's text |
| 12 | The annotation default (on in a person's lane, off in an AI lane) applies **only when the level is first set** | Moving a step doesn't change what the user chose |
| 13 | All custom changes are **command-stack commands** | Undo/redo and dirty tracking work for everything |
| 14 | **CSP meta tag** that blocks all network access | Makes "no network" verifiable by IT |
| 15 | **Conflict check** on save (compare `lastModified`) | Cheap protection against silently overwriting a change made since the file was opened |
| 16 | Lane reordering by **move up/down commands** | bpmn-js has no lane reordering; buttons are simpler and safer than drag-and-drop |
| 17 | Custom **side panel**, not `bpmn-js-properties-panel` | Shows only what these users need, in plain words, and keeps the bundle small |
| 18 | `exporter` / `exporterVersion` written on save | Standard way to tell which tool and version wrote a file |
| 19 | Level badge = **pill on the step's top-right corner**; AI lane = **tint plus "AI" tag** | Chosen in the mockup review: readable at any zoom, leaves the shape untouched, the tint also shows in other tools |
| 20 | The side panel sets the level with a **scale of ten buttons** in the band colours, not a dropdown | All ten levels are visible at once, and the colours teach the bands |
| 21 | The side panel **can be closed, and selecting doesn't reopen it** | The diagram is the work; the level menu on the canvas covers the common case |
| 22 | Notes are **committed on blur**, as one command; pending text is flushed before save, export and open | One undo step per edit, and no typed text is lost |
| 23 | Process notes live on the **main pool's participant** (on the process when there is no pool) | One place for them, on the pool that stands for the process; other tools show it as the pool's documentation |
| 24 | **Single-file mode**: open and save through the browser's dialogs; the first save after opening goes through the save dialog on the same file | PoC (§12): from `file://`, Edge refuses every permission request, so no folder access and no silent write into a file from the open dialog; the access the dialogs grant works |
| 25 | File handles are **kept for the session only** | Reusing a stored handle needs `requestPermission`, which fails from `file://` |
| 26 | Namespace URI **`urn:process-studio:automation:1.0`** | Needs no company domain; unique and stable; the last segment carries the format version |
| 27 | **No levels on gateways** (nor events); a hint in the side panel points to the deciding step | A gateway only routes on a result a step produced; the decision and its level belong to that step. One simple rule; adding gateways later stays format `1.0` |
| 28 | A level is **not required** in an AI lane; a missing one shows as a dashed `L?` placeholder on the step, in the tool only | Drafts are incomplete, so nothing is blocked; the gap shows where the work is, without a count or summary (decision 7) |
| 29 | **No notes in the PNG**, not even the marker; "Export with notes" is a *Later* candidate | A picture's reader can't hover; the page around the picture carries the explanation; footnote layout adds work and very tall images |

## 17. Open questions

From the source document, with what the design needs from each answer:

| Question | Impact on the design |
|----------|----------------------|
| Which Visio edition, is the BPMN add-in allowed? | None on the code; affects what we promise in the user guide. Until answered, the guide promises only the PNG (*Insert → Pictures*), which works in every edition, and says Visio does not open `.bpmn` files without an add-in |
| Where do the tool and the process folder live? | Users must open the HTML from a **local or synced folder**, not from the SharePoint web view (which downloads it instead). File handling no longer depends on the answer (§12) |

Decided on 2026-12-14 (decisions 26–29): the namespace URI, levels on gateways, levels in AI
lanes, notes in the PNG.
