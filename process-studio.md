# Process Studio: vision, use cases and scope

Status: idea agreed, phases 0 and 1 built. Date: 2026-12-11, updated after the mockup review
and, on 2026-12-14, after the File System Access PoC (single-file mode).
Technical design: [design.md](design.md). Mockups:
[Process Studio mockups](https://claude.ai/artifact/QynFkXFL721FHirzSJZRTh) (layout B is the
chosen one).

## Vision

Product Owners and project managers need a quick way to document a business process and
show **how much of it is automated, and by AI in particular**. Today that means a heavy
modelling tool, or boxes drawn in PowerPoint.

Process Studio is **one HTML file** that runs locally in the browser with no installation,
no server and no network access, so it is acceptable in a controlled corporate environment.
Users draw a simple BPMN process in swimlanes and set an **automation level** on each step.
They save the process as a standard `.bpmn` file in a shared folder and export a PNG for
Confluence, Word or slides.

## Users

| User | Need |
|------|------|
| Product Owner | Document the current or target process of a product; show where AI is or will be used |
| Project manager | Document a process for a project, a workshop or a decision |
| Reader / colleague | Open a process someone shared, or see it as a picture in another tool |

The users are not BPMN experts. The tool must be usable without training.

## Use cases

1. **Model a process.** Create a new process, add and remove swimlanes, and place steps,
   decisions and events.
2. **Add an AI lane.** Add a swimlane marked as an **AI lane** for the steps an AI agent does.
   An AI lane is optional and is shown distinctly: a tinted background and an "AI" tag.
3. **Set the automation level of a step.** Set a level from 1 to 10 on any step (activity), in an AI lane
   or a person's lane (see *Automation levels*). A step with simple automation stays in the
   person's lane and shows its level in a **text annotation**.
4. **Use pools when needed.** By default the process has a single pool with lanes. Users who
   need to show an external party (e.g. customer, supplier) can add more pools and message
   flows, but don't have to.
5. **Open and save a file.** Open a `.bpmn` file with the browser's open dialog, edit it, and
   save it back to the same file. The first save after opening shows the save dialog once,
   already on that file, to confirm it; later saves go straight into the file.
6. **Share a process.** Put the `.bpmn` file in a shared folder (Teams/SharePoint/OneDrive) or
   send it. Any other user of the page can open it.
7. **Export a PNG.** Export the diagram, with its level badges and annotations (not the notes), as a PNG for
   documentation in other tools.
8. **Open in other tools.** Because the file is standard BPMN 2.0 XML, it can also be opened in
   other BPMN tools (see *Interoperability*).
9. **Add notes.** Write a free-text description on the process, a pool, a lane or a step: what
   happens, the rules, the systems or people involved. Notes don't clutter the diagram: a small
   marker shows that a step has notes, and the text appears on hover and in the side panel.

## Automation levels

The levels are the ten levels of automation of decision and action selection from
Parasuraman, Sheridan & Wickens (2000), *A model for types and levels of human interaction
with automation* (after Sheridan & Verplank, 1978). "The computer" in the original is read
as "the AI".

| Level | Short label | Meaning |
|------:|-------------|---------|
| 1 | Manual, no AI assistance | The AI offers no assistance: the human takes all decisions and actions |
| 2 | AI offers all alternatives | The AI offers a complete set of decision/action alternatives |
| 3 | AI narrows to a few options | The AI narrows the selection down to a few |
| 4 | AI suggests one option | The AI suggests one alternative |
| 5 | AI acts if the human approves | The AI executes its suggestion if the human approves |
| 6 | AI acts unless the human vetoes in time | The AI allows the human a restricted time to veto before automatic execution |
| 7 | AI acts, then always informs | The AI executes automatically, then necessarily informs the human |
| 8 | AI acts, informs only if asked | The AI executes automatically and informs the human only if asked |
| 9 | AI acts, informs only if it decides to | The AI executes automatically and informs the human only if it decides to |
| 10 | AI fully autonomous | The AI decides everything and acts autonomously, ignoring the human |

Design rules:

- **The level belongs to a step, not to a lane.** A lane is an actor; who is accountable
  doesn't change because a step is AI-assisted. Any step can therefore have a level, wherever
  it sits.
- **Levels go on steps only, not on gateways or events.** A gateway only routes on a result
  that a step produced; the decision work, and so its level, belongs to that step ("Check
  invoice" before "Approved?").
- **The AI lane** is for steps an AI agent performs itself. It is a marked lane, not a
  separate concept. Its steps don't have to have a level, but a step there without one shows
  a dashed `L?` placeholder in the tool (not in the PNG), so the gap is visible.
- **Badge in the tool, annotation for everyone.** In the tool a step shows a coloured
  badge (`L5`). Optionally the level is also written as a BPMN text annotation linked to the
  step ("Automation L5: AI acts if the human approves"). Unlike the badge, the annotation is
  visible in every other BPMN tool. The annotation is on by default for steps in a person's
  lane and off by default in the AI lane.
- Badge colours group the levels into bands, and neighbouring bands differ in lightness, not
  only in hue:

  | Levels | Band | Colour |
  |--------|------|--------|
  | 1 | Manual | grey |
  | 2–4 | Decision support (the human decides) | blue |
  | 5–6 | Shared (the human approves or vetoes) | light orange |
  | 7–9 | Automated (the human is informed) | dark orange |
  | 10 | Autonomous | deep red |

  No badge uses the AI lane's violet. A compact legend in the status bar explains the bands,
  and a *Levels* tab in the side panel lists all ten levels with their meaning.

## Scope

### MVP

- **Modelling** with a reduced palette (about 10 elements): start/end event, intermediate event
  (timer, message), task, exclusive and parallel gateway, sub-process, text annotation, pool,
  sequence/message flow. A step's type (user, service, manual task…) can still be changed
  through the standard replace menu.
- **Swimlanes:** add, remove, rename and reorder them, and mark one as an AI lane. A new process
  starts with one pool and two lanes: a role lane and an AI lane, which can be deleted.
- **Optional pools:** add more pools when needed.
- **Automation levels** 1–10 on any activity: badge, optional annotation, legend.
- **Notes** on the process, pools, lanes and steps, saved as standard BPMN documentation.
- **Canvas-first screen:** the diagram gets the room. Files are opened from a menu in the top
  bar, and the side panel (*Properties*, *Levels*) can be closed when it isn't needed.
- **Open/save single files** through the browser's open and save dialogs (File System Access
  API). Save writes back into the same file; the first save after opening confirms the file
  once in the save dialog. Warn about unsaved changes, and before overwriting a file that
  changed since it was opened. Where the dialogs are blocked, saving falls back to downloads.
- **PNG export** at 2× resolution on a white background, with badges and annotations but
  without notes.
- **English UI** only.

### Later (candidates, not committed)

- SVG export (sharper in Confluence/Word).
- A PNG that carries the diagram source in its metadata, so a picture pasted into Confluence
  can be dropped back into the tool and edited.
- Process metadata: owner, version, status (draft/validated), last editor.
- Autosave of a draft in browser storage.
- "Export with notes": numbered markers on the steps and the notes texts under the diagram.
- More UI languages (FR/DE).

### Out of scope

- Simultaneous editing of the same file by several people. A file has one editor at a time.
  On a synced folder, the last save wins or OneDrive creates conflict copies.
- A server, accounts, or any network access.
- Process execution or simulation. This is documentation, not a workflow engine.
- Firefox/Safari support. Edge and Chrome only.
- A folder view of the process files, and reopening files from a previous session without the
  open dialog. A page opened from disk may not do either (see the PoC result below).
- Full BPMN 2.0 palette.

## Decisions

Numbers are shared with [design.md](design.md), which adds the technical decisions from 9
onward; those that change the scope are repeated here.

| # | Decision | Reason |
|---|----------|--------|
| 1 | Embed **bpmn-js** (bpmn.io) inside the single HTML file, with no runtime downloads | Mature editor (undo, snapping, connector routing, lane resizing, copy/paste), and it reads and writes standard BPMN 2.0 XML. Its licence is MIT-style, but the **bpmn.io watermark must stay visible** and must not be covered by other UI elements |
| 2 | **Edge/Chrome** only | The File System Access API is needed to save back into a file; Firefox doesn't have it |
| 3 | File format: **standard `.bpmn` (BPMN 2.0 XML with diagram layout)** | Interoperability with other tools |
| 4 | Automation data is stored as **extension attributes** in an own namespace (`auto:level` on activities, `auto:aiLane` on lanes, `auto:generated` on generated annotations) | Allowed by the BPMN schema on every element; other tools ignore them without breaking the file |
| 5 | The AI lane is also **tinted with the standard BPMN colour extension** | Other tools that support colours (e.g. Camunda Modeler) show the AI lane too |
| 6 | Levels follow **Parasuraman, Sheridan & Wickens (2000)** | Recognised reference, and fine-grained enough to tell assisted from autonomous |
| 7 | **Canvas-first layout** (mockup B): file menu in the top bar instead of a folder pane, a side panel with *Properties* and *Levels* tabs that can be closed, legend in the status bar. No automation summary, in the panel or elsewhere | Mockup review: the diagram is the work; the panel is there only when the user wants it |
| 8 | **Notes are stored as BPMN documentation** (`bpmn:documentation`), not in our own namespace | It's standard BPMN, so other tools show the notes too |
| 24 | **Single-file mode** instead of folder mode: files are opened and saved through the browser's dialogs, with no folder view | PoC on a corporate laptop: Edge treats a page opened from disk as a third-party context and refuses every permission request, so it can't open a folder or write silently into a file from the open dialog. The open and save dialogs work |
| 26 | Namespace URI **`urn:process-studio:automation:1.0`** | No company domain needed; unique and stable |
| 27 | **No levels on gateways** (nor events) | The decision and its level belong to the step before the gateway; one simple rule for non-experts |
| 28 | A level is **not required** in an AI lane; a missing one shows as `L?` on the step, in the tool only | Drafts are incomplete; the gap shows where the work is, without blocking or a summary |
| 29 | **No notes in the PNG** | A picture's reader can't hover to read them; the page around the picture carries the explanation |

## Interoperability

- **BPMN tools** (Camunda Modeler, Signavio, ARIS, Bizagi, Visual Paradigm…) import BPMN 2.0
  XML with diagram layout. They keep the diagram and the text annotations; they don't show
  the badges. Notes are standard BPMN documentation, which these tools show in their
  properties of the element.
- **Visio has no reliable built-in way to open a `.bpmn` file.** Microsoft's answer for
  Visio Professional 2016/2019 is a third-party add-in (*BPMN 2.0 Modeler for Visio*), and
  sources disagree on whether Visio Plan 2 can import it at all
  ([Microsoft Q&A](https://learn.microsoft.com/en-us/answers/questions/2237497/how-to-get-the-bpmn-2-0-extension-files-import-to)).
  The practical route to Visio is the PNG export (and SVG later). Before promising Visio
  editing, check which Visio edition and add-ins the company has.

## Risks and the File System Access PoC (done)

Folder open/save depended on the File System Access API working **on a page opened from disk
(`file://`)** in the corporate browser. A standalone PoC page tested it on a corporate laptop in
Edge (December 2026; details in [design.md](design.md) §12):

- The open and save dialogs work, and so does writing into a file chosen in the save dialog.
- Picking a folder fails silently after the folder is chosen, and writing into a file chosen
  in the open dialog is refused ("not allowed to request permissions in a third-party
  context"). Edge treats a page opened from disk as third-party and refuses any request for
  extra permission. This is browser behaviour, not a company policy.

Hence **single-file mode** (decision 24 and use case 5). The **fallback**, if even the dialogs
are blocked somewhere, is the classic file picker and saving by download; the PoC showed it
works too.

Other risks:

- **Bundle size:** about 1 MB of embedded JavaScript, which is fine for a local file.
- **Large diagrams:** browsers limit canvas size, so the PNG export must scale down very large
  diagrams.
- **Format evolution:** the extension namespace carries a version (`urn:process-studio:automation:1.0`), so a
  later version of the page can still read older files.

## Open questions

- Which Visio edition is used, and is the BPMN add-in allowed?
- Where will the tool and its shared process folder live (Teams channel, SharePoint library)?
