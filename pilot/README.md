# Pilot kit (phase 5, gate G5)

For the product owner running the pilot. Plan: [implementation-plan.md](../implementation-plan.md),
phase 5. Two weeks, 3–5 pilot users (Product Owners and project managers), each modelling
at least one real process.

| File | What it is |
|------|------------|
| [`../docs/quick-guide.html`](../docs/quick-guide.html) | The one-page guide; the release fills in its placeholders and keeps the pilot box for `rc` versions |
| [`../release.config.json`](../release.config.json) | Where the tool lives and where feedback goes: **fill in before the release** |
| [`../docs/example-invoice-approval.bpmn`](../docs/example-invoice-approval.bpmn) | A finished example to start from (`npm run example` rebuilds it) |
| `feedback-log.csv` | The one place where all feedback goes; opens in Excel |

## Before the pilot

1. ☐ Gates G1–G4 passed on a corporate laptop ([test/manual.md](../test/manual.md)).
2. ☐ Decide where the tool lives (open question in process-studio.md) and where feedback
   goes (a Teams channel works well: people see each other's questions). Write both in
   `release.config.json`.
3. ☐ Pick 3–5 pilot users with a real process to model in the next two weeks; at least one
   should share a file with another pilot user (use case 6).
4. ☐ `npm run release`: runs every automated test, then writes
   `release/process-studio-<version>/` with the tool, the guide (HTML and PDF), the example,
   the licence list and `SHA256SUMS.txt`. It warns if `release.config.json` is not filled in.
5. ☐ Copy the files to the agreed location. Open the tool from there once, on a
   corporate laptop, and check *⋯ → About* shows the release candidate version.

## Schedule

| When | What | Who |
|------|------|-----|
| Day 1 | Kick-off, 30 min: why levels matter, a 10-minute demo with the example, the guide, how to give feedback | All |
| Days 1–5 | Each user models a real process end to end | Pilot users |
| Day 3 | Short check-in with each user (10 min): stuck anywhere? anything lost? | Product owner |
| Day 5 | Triage the log; ship `rc.2` if there are fixes | Product owner, developer |
| Days 6–9 | Second process or a revision; share a file with another user; PNG into a real page or slide | Pilot users |
| Day 10 | Debrief with each user (30 min, questions below); G5 review | All |

Ask users to report **any lost or damaged work at once**, not at the debrief: it stops the
pilot until it is understood.

## Use cases to cover

Tick who did it **without help**. Every row needs at least one name for G5.

| # | Use case (process-studio.md) | Done without help by |
|---|------------------------------|----------------------|
| 1 | Model a process: new process, lanes, steps, decisions, events | |
| 2 | Add an AI lane | |
| 3 | Set the automation level of a step | |
| 4 | Use pools: a second pool for an external party, message flows | |
| 5 | Open and save a file, saved back into the same file | |
| 6 | Share a process: another user opens it from the shared folder | |
| 7 | Export a PNG and use it in Confluence, Word or slides | |
| 8 | Open the file in another BPMN tool (if anyone has one) | |
| 9 | Add notes to the process, a lane and a step | |

## Feedback

Everything goes into `feedback-log.csv`, one row per item, whatever the channel it came
through. Pilot users paste the details of *⋯ → Report a problem…* (version, browser, file
mode, diagram size, recent errors; no file names or process content).

| Column | Values |
|--------|--------|
| Type | defect · question · idea |
| Severity (defects) | **blocker**: work lost or damaged, or the tool can't be used · **critical**: a use case fails and the workaround is hard · **major**: works with an easy workaround · **minor**: cosmetic or wording |
| Use case | 1–9 from the table above, or blank |
| Status | new · fixing · fixed in rc.N · won't fix |
| Decision | **fix before 1.0** · **later** · **no** (gate G5: every row has one) |

A question that several people ask is a defect of the wording or the guide.

**Fixing during the pilot:** blockers and criticals are fixed in the candidate as they come
in. Set the next version with `npm version 1.0.0-rc.N --no-git-tag-version`, run `npm run release`, replace
the files in the agreed location and tell the pilot users; they close and reopen the tool.
Note `fixed in rc.N` in the log.

## Debrief questions

1. Walk me through the process you modelled. Where did you hesitate?
2. Which steps were hard to give a level to? Which levels did you never use, and why?
3. Did the annotation next to the step help readers who don't have the tool?
4. Did saving and reopening ever surprise you? Did you lose anything?
5. Where did the PNG end up, and did it read well there?
6. What did you look for and not find?
7. Would you use it for your next process? What would stop you?

## After the pilot: release 1.0 (phase 6, gate G6)

1. ☐ G5 passed: every row of the log has a decision.
2. ☐ Every *fix before 1.0* row is fixed and released as an `rc` that the pilot users
   confirmed.
3. ☐ Decide what the guide promises for Visio (process-studio.md, open question). Today it
   promises the PNG only, which works in every edition. If a BPMN add-in is allowed, test it
   first (test/manual.md, section 13).
4. ☐ `release.config.json` holds the final location and the place for problems (no longer a
   pilot contact). A `1.0.0` release stops if either still says TODO.
5. ☐ `npm version 1.0.0 --no-git-tag-version`, then `npm run release`. The guide switches to
   its release edition by itself: no *pilot* in the header, a *Help* box instead of the pilot
   box.
6. ☐ Copy the files from `release/process-studio-1.0.0/` to the agreed location, replacing the
   candidate. Then the manual checklist's G6 part on that copy, in Edge and Chrome.
7. ☐ Commit, tag `v1.0.0`, and tell the users; *later* rows become the backlog.

## Gate G5 evidence

| G5 checklist item | Evidence |
|-------------------|----------|
| Every pilot user completed at least one real process | The files, and the debrief notes |
| No data loss reported; no open blocker or critical | The log, filtered on Severity and Status |
| Each use case done by at least one user without help | The use-case table above |
| All feedback sorted into fix before 1.0 / later / no | The Decision column, no blanks |
