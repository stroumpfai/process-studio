// Integration tests of automation levels and notes (phase 2, gate G2) in the built file.
// Uses an installed browser like the smoke test: Edge by default, PS_BROWSER=chrome for CI.
//   npm run build && npm run integration

import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const app = pathToFileURL(fileURLToPath(new URL('dist/process-studio.html', root))).href;
const outDir = fileURLToPath(new URL('test-results/', root));
mkdirSync(outDir, { recursive: true });

const channel = process.env.PS_BROWSER || 'msedge';
const headless = !process.env.PS_HEADED;

const problems = [];
let passed = 0;
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const eq = (actual, expected, msg) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`);
};

// Helpers available in the page as window.__t, once the app is ready.
function pageHelpers() {
  window.__t = {
    get m() { return window.__processStudio.modeler; },
    s(name) { return this.m.get(name); },
    el(id) { return this.s('elementRegistry').get(id); },
    addTask(id, laneId, x = 400, type = 'bpmn:Task') {
      const lane = this.el(laneId);
      const businessObject = this.s('bpmnFactory').create(type, { id });
      const shape = this.s('elementFactory').createShape({ type, businessObject });
      return this.s('modeling').createShape(shape, { x, y: lane.y + lane.height / 2 }, lane).id;
    },
    level(id) { return this.el(id).businessObject.get('auto:level'); },
    setLevel(ids, level) { this.s('automationService').setLevel([].concat(ids).map((i) => this.el(i)), level); },
    annotation(id) {
      const step = this.el(id);
      const assoc = [...(step.outgoing || []), ...(step.incoming || [])].find((c) => c.type === 'bpmn:Association');
      if (!assoc) return null;
      const other = assoc.source === step ? assoc.target : assoc.source;
      return { id: other.id, text: other.businessObject.text, generated: other.businessObject.get('auto:generated') === true };
    },
    badge(id) {
      const n = this.s('elementRegistry').getGraphics(id).querySelector('[data-ps-badge]');
      return n ? n.getAttribute('data-ps-badge') : null;
    },
    title(id) {
      const n = [...this.s('elementRegistry').getGraphics(id).children].find((c) => c.tagName === 'title');
      return n ? n.textContent : null;
    },
    notes(id) { return this.s('notesService').getNotes(this.el(id)); },
    docs(id) { return (this.el(id).businessObject.documentation || []).map((d) => d.text); },
    /** Undo steps so far: commands run inside another share its action id. */
    stack() {
      const cs = this.s('commandStack');
      return new Set(cs._stack.slice(0, cs._stackIdx + 1).map((a) => a.id)).size;
    },
    undo() { this.s('commandStack').undo(); },
    redo() { this.s('commandStack').redo(); },
    select(ids) { this.s('selection').select([].concat(ids).map((i) => this.el(i))); },
    count(type) { return this.s('elementRegistry').filter((e) => e.type === type).length; },
    async xml() { return (await window.__processStudio.doc.serialize()).xml; },
    /** Lane ids of a lane set, in XML order, and top to bottom on the canvas. */
    lanes(parentId) {
      const shapes = this.s('elementRegistry').filter((e) => e.type === 'bpmn:Lane' && e.parent.id === parentId);
      const set = shapes[0].businessObject.$parent.lanes.map((l) => l.id);
      return { xml: set, canvas: shapes.sort((a, b) => a.y - b.y).map((l) => l.id) };
    },
    /** The innermost lane a step is drawn in, and the lane whose flowNodeRef lists it. */
    where(id) {
      const step = this.el(id);
      const cy = step.y + step.height / 2;
      const lanes = this.s('elementRegistry').filter((e) => e.type === 'bpmn:Lane' && cy > e.y && cy < e.y + e.height);
      const drawn = lanes.sort((a, b) => a.height - b.height)[0];
      const ref = this.s('elementRegistry').filter((e) => e.type === 'bpmn:Lane' &&
        (e.businessObject.flowNodeRef || []).includes(step.businessObject)).sort((a, b) => a.height - b.height)[0];
      return { drawn: drawn && drawn.id, ref: ref && ref.id };
    },
    snapshot() {
      return this.s('elementRegistry').filter((e) => e.type !== 'label').map((e) =>
        e.waypoints ? [e.id, e.waypoints.map((p) => [Math.round(p.x), Math.round(p.y)])] : [e.id, e.x, e.y, e.width, e.height]);
    }
  };
}

async function newPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  // Limited mode: no File System Access dialogs, open goes through the classic picker.
  await context.addInitScript(() => {
    for (const name of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
      delete window[name];
      delete Window.prototype[name];
    }
  });
  await context.addInitScript(pageHelpers);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  await page.goto(app);
  await page.waitForSelector('html[data-ready="true"]', { timeout: 15000 });
  return page;
}

/** Each case starts from a fresh new process. */
async function run(browser, name, fn) {
  const page = await newPage(browser);
  const t = (f, arg) => page.evaluate(f, arg);
  try {
    await fn({ page, t });
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    problems.push(`${name}: ${err.message}`);
    console.log('  ✗ ' + name + '\n      ' + err.message);
    await page.screenshot({ path: outDir + 'integration-failed.png' }).catch(() => {});
  } finally {
    await page.context().close();
  }
}

// ---------- cases ----------

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

test('set a level in a person\'s lane: badge and generated annotation, one undo step', async ({ t }) => {
  await t(() => __t.addTask('T1', 'Lane_Role'));
  const before = await t(() => __t.stack());
  await t(() => __t.setLevel('T1', 5));
  eq(await t(() => __t.level('T1')), 5, 'level');
  eq(await t(() => __t.badge('T1')), '5', 'badge');
  const a = await t(() => __t.annotation('T1'));
  check(a && a.generated, 'generated annotation expected');
  eq(a.text, 'Automation L5: AI acts if the human approves', 'annotation text');
  eq(await t(() => __t.stack()), before + 1, 'one undo step');
  await t(() => __t.undo());
  eq(await t(() => __t.level('T1')), undefined, 'level after undo');
  eq(await t(() => __t.annotation('T1')), null, 'annotation after undo');
  eq(await t(() => __t.badge('T1')), null, 'badge after undo');
  await t(() => __t.redo());
  eq(await t(() => __t.level('T1')), 5, 'level after redo');
  check((await t(() => __t.annotation('T1'))).generated, 'annotation after redo');
});

test('the annotation covers neither its step nor other shapes, and stays in the pool', async ({ t }) => {
  await t(() => {
    __t.addTask('T1', 'Lane_Role', 330);
    __t.addTask('G1', 'Lane_Role', 560, 'bpmn:ExclusiveGateway');
    __t.setLevel('T1', 5);
  });
  const r = await t(() => {
    const a = __t.el(__t.annotation('T1').id);
    const box = (e) => ({ x: e.x, y: e.y, width: e.width, height: e.height });
    const hit = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
    const step = __t.el('T1');
    const lane = __t.el('Participant_1');
    const stepWithBadge = { x: step.x, y: step.y - 6, width: step.width + 4, height: step.height + 6 };
    return {
      coversStep: hit(box(a), stepWithBadge),
      coversGateway: hit(box(a), box(__t.el('G1'))),
      inPool: a.x >= lane.x && a.y >= lane.y && a.x + a.width <= lane.x + lane.width && a.y + a.height <= lane.y + lane.height
    };
  });
  eq(r, { coversStep: false, coversGateway: false, inPool: true }, 'placement');
});

test('change a level: same annotation, text follows', async ({ t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.setLevel('T1', 5); });
  const first = await t(() => __t.annotation('T1'));
  await t(() => __t.setLevel('T1', 8));
  const second = await t(() => __t.annotation('T1'));
  eq(second.id, first.id, 'same annotation');
  eq(second.text, 'Automation L8: AI acts, informs only if asked', 'text');
  eq(await t(() => __t.badge('T1')), '8', 'badge');
  await t(() => __t.undo());
  eq((await t(() => __t.annotation('T1'))).text, first.text, 'text after undo');
});

test('clear a level: attribute and annotation removed', async ({ t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.setLevel('T1', 3); __t.setLevel('T1', null); });
  eq(await t(() => __t.level('T1')), undefined, 'level');
  eq(await t(() => __t.annotation('T1')), null, 'annotation');
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 0, 'no annotation left');
  check(!(await t(() => __t.xml())).includes('auto:level'), 'no auto:level in the XML');
});

test('AI lane: no annotation by default, L? placeholder only there', async ({ t }) => {
  await t(() => { __t.addTask('A1', 'Lane_AI'); __t.addTask('R1', 'Lane_Role'); });
  eq(await t(() => __t.badge('A1')), '?', 'placeholder in AI lane');
  eq(await t(() => __t.badge('R1')), null, 'no placeholder in a person\'s lane');
  await t(() => __t.setLevel('A1', 9));
  eq(await t(() => __t.badge('A1')), '9', 'badge');
  eq(await t(() => __t.annotation('A1')), null, 'no annotation in AI lane');
  await t(() => __t.s('automationService').setAnnotation(__t.el('A1'), true));
  check((await t(() => __t.annotation('A1'))).generated, 'annotation switched on');
  await t(() => __t.s('automationService').setAnnotation(__t.el('A1'), false));
  eq(await t(() => __t.annotation('A1')), null, 'annotation switched off');
});

test('no levels on gateways and events; level keys only for steps', async ({ page, t }) => {
  await t(() => { __t.addTask('G1', 'Lane_Role', 400, 'bpmn:ExclusiveGateway'); __t.addTask('T1', 'Lane_Role', 600); });
  eq(await t(() => __t.s('automationService').canHaveLevel(__t.el('G1'))), false, 'gateway');
  eq(await t(() => __t.s('automationService').canHaveLevel(__t.el('StartEvent_1'))), false, 'event');
  await t(() => __t.select('G1'));
  await page.locator('#gateway-hint').waitFor();
  await page.click('#canvas svg', { position: { x: 5, y: 5 } }).catch(() => {});
  await t(() => __t.select('G1'));
  await page.focus('#canvas svg').catch(() => {});
  await page.keyboard.press('7');
  eq(await t(() => __t.el('G1').businessObject.get('auto:level')), undefined, 'key on gateway');
  await t(() => __t.select('T1'));
  await page.keyboard.press('7');
  eq(await t(() => __t.level('T1')), 7, 'key 7 on a step');
  await page.keyboard.press('0');
  eq(await t(() => __t.level('T1')), 10, 'key 0 means 10');
});

test('several steps at once: one command, one undo', async ({ t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role', 400); __t.addTask('T2', 'Lane_Role', 600); });
  const before = await t(() => __t.stack());
  await t(() => __t.setLevel(['T1', 'T2'], 4));
  eq([await t(() => __t.level('T1')), await t(() => __t.level('T2'))], [4, 4], 'levels');
  eq(await t(() => __t.stack()), before + 1, 'one undo step');
  await t(() => __t.undo());
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 0, 'annotations undone');
});

test('deleting a step deletes its generated annotation; undo brings both back', async ({ t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.setLevel('T1', 6); });
  const a = await t(() => __t.annotation('T1'));
  await t(() => __t.s('modeling').removeElements([__t.el('T1')]));
  eq(await t((id) => !!__t.el(id), a.id), false, 'annotation removed');
  await t(() => __t.undo());
  eq((await t(() => __t.annotation('T1'))).id, a.id, 'annotation back');
  // Deleting step and annotation together works too.
  await t((id) => __t.s('modeling').removeElements([__t.el('T1'), __t.el(id)]), a.id);
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 0, 'both removed');
});

test('editing a generated annotation makes it the user\'s', async ({ t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.setLevel('T1', 5); });
  const a = await t(() => __t.annotation('T1'));
  await t((id) => __t.s('modeling').updateLabel(__t.el(id), 'Checked by the team lead'), a.id);
  const edited = await t(() => __t.annotation('T1'));
  eq(edited.generated, false, 'no longer generated');
  await t(() => __t.setLevel('T1', 7));
  eq((await t(() => __t.annotation('T1'))).text, 'Checked by the team lead', 'text kept on level change');
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 1, 'no second annotation');
  await t(() => __t.setLevel('T1', null));
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 1, 'user annotation kept on clear');
});

test('notes on step, lane, pool and process: documentation, tooltip, one undo step', async ({ t }) => {
  await t(() => __t.addTask('T1', 'Lane_Role'));
  for (const id of ['T1', 'Lane_Role', 'Participant_1']) {
    const before = await t(() => __t.stack());
    await t((i) => __t.s('notesService').setNotes(__t.el(i), 'Notes of ' + i + '  \n'), id);
    eq(await t((i) => __t.docs(i), id), ['Notes of ' + id], 'documentation of ' + id);
    eq(await t((i) => __t.title(i), id), 'Notes of ' + id, 'tooltip of ' + id);
    eq(await t(() => __t.stack()), before + 1, 'one undo step for ' + id);
    await t(() => __t.undo());
    eq(await t((i) => __t.docs(i), id), [], 'undo of ' + id);
    eq(await t((i) => __t.title(i), id), null, 'tooltip gone after undo of ' + id);
  }
  eq(await t(() => __t.s('notesService').processNotesTarget().id), 'Participant_1', 'process notes go on the main pool');
});

test('notes keep other documentation', async ({ t }) => {
  await t(() => {
    __t.addTask('T1', 'Lane_Role');
    const f = __t.s('bpmnFactory');
    __t.s('modeling').updateProperties(__t.el('T1'), {
      documentation: [f.create('bpmn:Documentation', { text: 'first' }), f.create('bpmn:Documentation', { text: 'second' })]
    });
  });
  eq(await t(() => __t.notes('T1')), 'first', 'notes = first documentation');
  await t(() => __t.s('notesService').setNotes(__t.el('T1'), 'changed'));
  eq(await t(() => __t.docs('T1')), ['changed', 'second'], 'replace first only');
  await t(() => __t.s('notesService').setNotes(__t.el('T1'), ''));
  eq(await t(() => __t.docs('T1')), ['second'], 'clear removes first only');
});

test('copy and paste keeps level and notes', async ({ t }) => {
  await t(() => {
    __t.addTask('T1', 'Lane_Role');
    __t.setLevel('T1', 4);
    __t.s('notesService').setNotes(__t.el('T1'), 'Copied notes');
  });
  const pasted = await t(() => {
    const before = new Set(__t.s('elementRegistry').getAll().map((e) => e.id));
    __t.s('copyPaste').copy([__t.el('T1')]);
    __t.s('copyPaste').paste({ element: __t.el('Lane_Role'), point: { x: 700, y: __t.el('T1').y + 40 } });
    const task = __t.s('elementRegistry').filter((e) => !before.has(e.id) && e.type === 'bpmn:Task')[0];
    return task && { level: task.businessObject.get('auto:level'), notes: __t.s('notesService').getNotes(task) };
  });
  eq(pasted, { level: 4, notes: 'Copied notes' }, 'pasted step');
});

test('side panel: level scale, meaning, clear, annotation switch', async ({ page, t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.select('T1'); });
  await page.click('.level-btn[data-level="3"]');
  eq(await t(() => __t.level('T1')), 3, 'level from scale');
  check((await page.locator('.level-btn[data-level="3"]').getAttribute('aria-pressed')) === 'true', 'pressed');
  check((await page.locator('.level-meaning').textContent()).includes('AI narrows to a few options'), 'meaning box');
  check(await page.locator('#prop-annotation').isChecked(), 'annotation on by default');
  await page.click('#prop-annotation');
  eq(await t(() => __t.annotation('T1')), null, 'annotation off');
  await page.click('#level-clear');
  eq(await t(() => __t.level('T1')), undefined, 'cleared');
  check(await page.locator('#prop-annotation').isDisabled(), 'switch disabled without level');
  await page.locator('#level-none').waitFor();
});

test('side panel notes: pending shows unsaved, commit on blur, Notes entry focuses the field', async ({ page, t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.select('T1'); });
  await page.click('#side-panel #prop-notes');
  await page.keyboard.type('Ask the controller');
  check(await page.locator('#dirty-dot').isVisible(), 'dirty dot while typing');
  eq(await t(() => __t.notes('T1')), '', 'not committed yet');
  await page.locator('#prop-notes').blur();
  eq(await t(() => __t.notes('T1')), 'Ask the controller', 'committed on blur');
  // Closed panel: the Notes entry of the context pad opens it on Properties.
  await page.click('#panel-close');
  await t(() => __t.s('eventBus').fire('studio.notes.open', { element: __t.el('Lane_Role') }));
  await page.locator('#prop-notes:focus').waitFor();
  check(await page.locator('#side-panel').isVisible(), 'panel open');
  eq(await t(() => __t.s('selection').get().map((e) => e.id)), ['Lane_Role'], 'lane selected');
});

test('save and reopen keeps levels, AI lane, annotations and notes', async ({ t }) => {
  await t(() => {
    __t.addTask('T1', 'Lane_Role');
    __t.addTask('A1', 'Lane_AI');
    __t.setLevel('T1', 2);
    __t.setLevel('A1', 10);
    __t.s('notesService').setNotes(__t.el('A1'), 'Runs at night');
  });
  const xml = await t(() => __t.xml());
  check(xml.includes('xmlns:auto="urn:process-studio:automation:1.0"'), 'namespace');
  check(xml.includes('auto:aiLane="true"'), 'AI lane');
  check(xml.includes('auto:generated="true"'), 'generated annotation');
  await t((x) => window.__processStudio.doc.openText('again.bpmn', x), xml);
  eq(await t(() => [__t.level('T1'), __t.level('A1'), __t.notes('A1')]), [2, 10, 'Runs at night'], 'after reopen');
  eq(await t(() => [__t.badge('T1'), __t.badge('A1')]), ['2', '10'], 'badges after reopen');
  check((await t(() => __t.annotation('T1'))).generated, 'annotation after reopen');
});

test('open a file with an invalid level: notice, no badge, value kept', async ({ page, t }) => {
  const xml = (await t(() => __t.xml())).replace('<bpmn:startEvent id="StartEvent_1"',
    '<bpmn:task id="Bad" auto:level="12" /><bpmn:startEvent id="StartEvent_1"');
  // Give the task a shape so it is drawn.
  const withShape = xml.replace('</bpmndi:BPMNPlane>',
    '<bpmndi:BPMNShape id="Bad_di" bpmnElement="Bad"><dc:Bounds x="400" y="100" width="100" height="80" /></bpmndi:BPMNShape></bpmndi:BPMNPlane>');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await chooser.setFiles({ name: 'bad.bpmn', mimeType: 'application/xml', buffer: Buffer.from(withShape) });
  await page.locator('.notice', { hasText: 'outside 1–10' }).waitFor();
  eq(await t(() => __t.badge('Bad')), null, 'no badge');
  check((await t(() => __t.xml())).includes('auto:level="12"'), 'value kept');
});

test('PNG export leaves out L? placeholders and tooltips, keeps badges and AI tag', async ({ t }) => {
  await t(() => {
    __t.addTask('A1', 'Lane_AI', 400);
    __t.addTask('T1', 'Lane_Role', 600);
    __t.setLevel('T1', 7);
    __t.s('notesService').setNotes(__t.el('T1'), 'Secret notes');
  });
  const live = await t(() => __t.m.saveSVG().then((r) => r.svg));
  check(live.includes('data-ps-export="omit"'), 'tool-only graphics on the canvas');
  const svg = await t(() => window.__processStudio.exportSvg());
  check(!svg.includes('data-ps-export="omit"'), 'tool-only graphics removed');
  check(!svg.includes('data-ps-badge="?"'), 'no placeholder');
  check(!svg.includes('Secret notes'), 'no notes text');
  check(svg.includes('data-ps-badge="7"'), 'badge kept');
  check(svg.includes('data-ps-ai-tag'), 'AI tag kept');
});

// ---------- lanes and palette (phase 3) ----------

test('mark and unmark an AI lane: attribute, both colour formats, tag, L?, one undo step', async ({ t }) => {
  await t(() => { __t.addTask('R1', 'Lane_Role'); });
  eq(await t(() => __t.badge('R1')), null, 'no placeholder before');
  const before = await t(() => __t.stack());
  await t(() => __t.s('aiLaneService').setAiLane(__t.el('Lane_Role'), true));
  eq(await t(() => __t.stack()), before + 1, 'one undo step');
  eq(await t(() => __t.el('Lane_Role').businessObject.get('auto:aiLane')), true, 'attribute');
  eq(await t(() => __t.badge('R1')), '?', 'L? on its steps');
  check(await t(() => !!__t.s('elementRegistry').getGraphics('Lane_Role').querySelector('[data-ps-ai-tag]')), 'AI tag');
  const xml = await t(() => __t.xml());
  const di = xml.match(/<bpmndi:BPMNShape id="Lane_Role_di"[^>]*>/)[0];
  for (const a of ['bioc:fill="#f5f3ff"', 'bioc:stroke="#7c3aed"', 'color:background-color="#f5f3ff"', 'color:border-color="#7c3aed"']) {
    check(di.includes(a), 'missing ' + a + ' in ' + di);
  }
  await t(() => __t.undo());
  eq(await t(() => __t.el('Lane_Role').businessObject.get('auto:aiLane')), undefined, 'undo: attribute');
  eq(await t(() => __t.badge('R1')), null, 'undo: no placeholder');
  check(await t(() => !__t.s('elementRegistry').getGraphics('Lane_Role').querySelector('[data-ps-ai-tag]')), 'undo: no tag');
  // Unmark the template's AI lane: colour gone in both formats.
  await t(() => __t.s('aiLaneService').setAiLane(__t.el('Lane_AI'), false));
  const xml2 = await t(() => __t.xml());
  const di2 = xml2.match(/<bpmndi:BPMNShape id="Lane_AI_di"[^>]*>/)[0];
  check(!/bioc:|color:/.test(di2), 'colours removed: ' + di2);
  check(!xml2.includes('auto:aiLane'), 'attribute removed');
});

test('marking a lane keeps the levels and annotations of its steps', async ({ t }) => {
  await t(() => { __t.addTask('R1', 'Lane_Role'); __t.setLevel('R1', 4); __t.s('aiLaneService').setAiLane(__t.el('Lane_Role'), true); });
  eq(await t(() => __t.level('R1')), 4, 'level');
  check((await t(() => __t.annotation('R1'))).generated, 'annotation kept');
});

test('a step moved into the AI lane gets the L? placeholder', async ({ t }) => {
  await t(() => __t.addTask('R1', 'Lane_Role'));
  await t(() => __t.s('modeling').moveElements([__t.el('R1')], { x: 0, y: 150 }));
  eq(await t(() => __t.where('R1')), { drawn: 'Lane_AI', ref: 'Lane_AI' }, 'in AI lane');
  eq(await t(() => __t.badge('R1')), '?', 'placeholder');
});

test('move lanes up and down in a pool of 4 lanes: contents follow, XML order, one undo step', async ({ t }) => {
  await t(() => {
    const m = __t.s('modeling');
    m.addLane(__t.el('Lane_AI'), 'bottom');
    m.addLane(__t.el('Lane_AI'), 'bottom');
  });
  const ids = (await t(() => __t.lanes('Participant_1'))).canvas;
  eq(ids.length, 4, 'four lanes');
  // Different heights, steps in every lane, connections across lanes, an annotation.
  await t((laneIds) => {
    const m = __t.s('modeling');
    const l3 = __t.el(laneIds[2]);
    m.resizeLane(l3, { x: l3.x, y: l3.y, width: l3.width, height: 240 }, false);
    let n = 0;
    for (const laneId of laneIds) for (const x of [330, 500, 670]) __t.addTask('S' + (++n), laneId, x);
    for (let i = 1; i < n; i++) m.connect(__t.el('S' + i), __t.el('S' + (i + 1)));
    __t.setLevel('S8', 5);
  }, ids);
  const where = async () => t(() => Object.fromEntries([...Array(12)].map((_, i) => ['S' + (i + 1), __t.where('S' + (i + 1))])));
  const placesBefore = await where();
  for (const [id, w] of Object.entries(placesBefore)) eq(w.drawn, w.ref, 'set-up ' + id);
  const snap = await t(() => __t.snapshot());
  const annBefore = await t(() => { const a = __t.el(__t.annotation('S8').id); return a.y - __t.el('S8').y; });

  const stack = await t(() => __t.stack());
  await t((id) => __t.s('aiLaneService').move(__t.el(id), 'up'), ids[2]);
  eq(await t(() => __t.stack()), stack + 1, 'one undo step');
  const after = await t(() => __t.lanes('Participant_1'));
  eq(after.canvas, [ids[0], ids[2], ids[1], ids[3]], 'canvas order');
  eq(after.xml, after.canvas, 'XML order follows');
  const placesAfter = await where();
  eq(placesAfter, placesBefore, 'every step stays in its lane');
  eq(await t(() => { const a = __t.el(__t.annotation('S8').id); return a.y - __t.el('S8').y; }), annBefore, 'annotation moved with its step');
  const geometry = await t(() => {
    const p = __t.el('Participant_1');
    const ls = __t.s('elementRegistry').filter((e) => e.type === 'bpmn:Lane').sort((a, b) => a.y - b.y);
    return { top: ls[0].y === p.y, bottom: ls[ls.length - 1].y + ls[ls.length - 1].height === p.y + p.height,
      gaps: ls.slice(1).every((l, i) => l.y === ls[i].y + ls[i].height) };
  });
  eq(geometry, { top: true, bottom: true, gaps: true }, 'lanes tile the pool');

  await t((id) => __t.s('aiLaneService').move(__t.el(id), 'down'), ids[0]);
  eq((await t(() => __t.lanes('Participant_1'))).canvas, [ids[2], ids[0], ids[1], ids[3]], 'second move');
  eq(await where(), placesBefore, 'still in their lanes');

  await t(() => { __t.undo(); __t.undo(); });
  eq(await t(() => __t.snapshot()), snap, 'undo restores every position');
  eq((await t(() => __t.lanes('Participant_1'))).xml, ids, 'undo restores XML order');
  await t(() => { __t.redo(); });
  eq((await t(() => __t.lanes('Participant_1'))).canvas, [ids[0], ids[2], ids[1], ids[3]], 'redo');
  eq(await where(), placesBefore, 'redo: still in their lanes');

  eq(await t((id) => __t.s('aiLaneService').canMove(__t.el(id), 'up'), ids[0]), false, 'top lane cannot move up');
  eq(await t((id) => __t.s('aiLaneService').canMove(__t.el(id), 'down'), ids[3]), false, 'bottom lane cannot move down');

  // Saved and reopened: same order and membership.
  const xml = await t(() => __t.xml());
  await t((x) => window.__processStudio.doc.openText('lanes.bpmn', x), xml);
  eq((await t(() => __t.lanes('Participant_1'))).canvas, [ids[0], ids[2], ids[1], ids[3]], 'after reopen');
  eq(await where(), placesBefore, 'after reopen: in their lanes');
});

test('a generated annotation outside its step\'s lane moves with the step', async ({ t }) => {
  // Role lane is too low for the annotation: it goes below the step, into the AI lane.
  await t(() => { __t.addTask('T1', 'Lane_Role', 330); __t.addTask('G1', 'Lane_Role', 560, 'bpmn:ExclusiveGateway'); __t.setLevel('T1', 5); });
  const rel = () => t(() => { const a = __t.el(__t.annotation('T1').id); const s = __t.el('T1'); return [a.x - s.x, a.y - s.y]; });
  const before = await rel();
  check(await t(() => { const a = __t.el(__t.annotation('T1').id); return a.y + a.height > __t.el('Lane_Role').y + __t.el('Lane_Role').height; }), 'set-up: annotation crosses into the AI lane');
  await t(() => __t.s('aiLaneService').move(__t.el('Lane_Role'), 'down'));
  eq(await rel(), before, 'annotation kept its place next to the step');
});

test('nested lanes move inside their parent lane', async ({ t }) => {
  await t(() => __t.s('modeling').splitLane(__t.el('Lane_Role'), 2));
  const kids = (await t(() => __t.lanes('Lane_Role'))).canvas;
  eq(kids.length, 2, 'two child lanes');
  await t((k) => { __t.addTask('N1', k[0], 450); __t.addTask('N2', k[1], 450); }, kids);
  const before = await t(() => [__t.where('N1'), __t.where('N2')]);
  eq(before.map((w) => w.drawn), kids, 'set-up');
  await t((k) => __t.s('aiLaneService').move(__t.el(k[1]), 'up'), kids);
  eq((await t(() => __t.lanes('Lane_Role'))).canvas, [kids[1], kids[0]], 'swapped');
  eq(await t(() => [__t.where('N1'), __t.where('N2')]), before, 'steps follow');
  eq((await t(() => __t.lanes('Participant_1'))).canvas, ['Lane_Role', 'Lane_AI'], 'outer lanes unchanged');
});

test('palette has exactly the planned entries', async ({ page }) => {
  const actions = await page.$$eval('.djs-palette .entry', (es) => es.map((e) => e.getAttribute('data-action')));
  eq(actions, ['hand-tool', 'lasso-tool', 'space-tool', 'global-connect-tool',
    'create.start-event', 'create.intermediate-event', 'create.intermediate-timer-event',
    'create.intermediate-message-event', 'create.end-event',
    'create.exclusive-gateway', 'create.parallel-gateway',
    'create.task', 'create.subprocess-expanded',
    'create.participant-expanded', 'create.text-annotation'], 'palette');
});

test('palette creates a timer event, a parallel gateway and an annotation', async ({ page, t }) => {
  for (const [action, type, x] of [['create.intermediate-timer-event', 'bpmn:IntermediateCatchEvent', 420],
    ['create.parallel-gateway', 'bpmn:ParallelGateway', 560], ['create.text-annotation', 'bpmn:TextAnnotation', 700]]) {
    const lane = await t(() => { const l = __t.el('Lane_Role'); const r = __t.s('canvas').getContainer().getBoundingClientRect(); const vb = __t.s('canvas').viewbox(); return { r, vb, y: l.y + l.height / 2 }; });
    await page.click(`.djs-palette [data-action="${action}"]`);
    const sx = lane.r.left + (x - lane.vb.x) * lane.vb.scale;
    const sy = lane.r.top + (lane.y - lane.vb.y) * lane.vb.scale;
    await page.mouse.move(sx - 5, sy);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.up();
    eq(await t((ty) => __t.count(ty), type), 1, 'created ' + type);
  }
  eq(await t(() => __t.s('elementRegistry').filter((e) => e.type === 'bpmn:IntermediateCatchEvent')[0]
    .businessObject.eventDefinitions[0].$type), 'bpmn:TimerEventDefinition', 'timer');
});

test('lane context pad: AI switch and move entries; side panel lane controls', async ({ page, t }) => {
  await t(() => { __t.select('Lane_Role'); __t.s('contextPad').open(__t.el('Lane_Role')); });
  await page.locator('.djs-context-pad [data-action="ps-ai-lane"]').waitFor();
  check(await page.locator('.djs-context-pad [data-action="ps-lane-down"]').count() === 1, 'move down entry');
  check(await page.locator('.djs-context-pad [data-action="ps-lane-up"]').count() === 0, 'no move up for the top lane');
  await page.click('.djs-context-pad [data-action="ps-ai-lane"]');
  eq(await t(() => __t.el('Lane_Role').businessObject.get('auto:aiLane')), true, 'marked from the pad');
  await t(() => { __t.s('contextPad').close(); __t.select([]); __t.select('Lane_Role'); });
  check(await page.locator('#prop-ai-lane').isChecked(), 'panel shows the AI lane');
  check(await page.locator('#lane-up').isDisabled(), 'Move up disabled at the top');
  await page.click('#prop-ai-lane');
  eq(await t(() => __t.el('Lane_Role').businessObject.get('auto:aiLane')), undefined, 'unmarked from the panel');
  await page.click('#lane-down');
  eq((await t(() => __t.lanes('Participant_1'))).canvas, ['Lane_AI', 'Lane_Role'], 'moved from the panel');
  check(await page.locator('#lane-down').isDisabled(), 'panel follows the move');
  await t(() => __t.select('Participant_1'));
  await page.click('#pool-add-lane');
  eq((await t(() => __t.lanes('Participant_1'))).canvas.length, 3, 'Add lane from the pool');
});

test('Change type… opens the standard replace menu', async ({ page, t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.select('T1'); });
  await page.click('#change-type');
  await page.locator('.djs-popup [data-id="replace-with-user-task"]').waitFor();
  await page.click('.djs-popup [data-id="replace-with-user-task"]');
  eq(await t(() => __t.count('bpmn:UserTask')), 1, 'replaced');
});

// ---------- pilot (phase 5) ----------

test('the pilot example opens with its lanes, levels, annotations and notes; panel shows its file name', async ({ page, t }) => {
  const xml = readFileSync(new URL('../docs/example-invoice-approval.bpmn', import.meta.url));
  await page.click('#file-menu-button');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#file-menu [data-action="open"]')]);
  await chooser.setFiles({ name: 'example-invoice-approval.bpmn', mimeType: 'application/xml', buffer: xml });
  await page.locator('#pane-properties dd', { hasText: 'example-invoice-approval.bpmn' }).waitFor();
  eq(await t(() => __t.s('automationService').counts()), { pools: 1, lanes: 3, steps: 5, levels: 5 }, 'counts');
  eq(await t(() => ['Task_Extract', 'Task_Match', 'Task_Resolve', 'Task_Approve', 'Task_Book'].map((id) => __t.badge(id))),
    ['8', '7', '3', '5', '9'], 'badges');
  eq(await t(() => __t.count('bpmn:TextAnnotation')), 2, 'annotations in the people\'s lanes only');
  check((await t(() => __t.notes('Task_Approve'))).includes('four-eyes'), 'notes');
  // Clear of the palette after opening.
  const clear = await t(() => {
    const pal = document.querySelector('.djs-palette').getBoundingClientRect();
    const pool = __t.s('elementRegistry').getGraphics('Participant_1').getBoundingClientRect();
    return pool.left >= pal.right;
  });
  check(clear, 'pool starts right of the palette');
});

test('Report a problem: details without file name or content, copied', async ({ page, t }) => {
  await t(() => { __t.addTask('T1', 'Lane_Role'); __t.s('modeling').updateLabel(__t.el('T1'), 'Confidential step'); __t.setLevel('T1', 4); });
  await page.click('#more-menu-button');
  await page.click('#more-menu [data-action="report"]');
  const text = await page.locator('#report-text').inputValue();
  check(text.startsWith('Process Studio 1.0.0'), 'version line: ' + text.split('\n')[0]);
  check(text.includes('limited (saving downloads a copy)'), 'mode');
  check(text.includes('1 steps, 1 with a level') || text.includes('1 steps'), 'counts: ' + text);
  check(!text.includes('Confidential') && !text.includes('New process.bpmn'), 'no names');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.click('#dialog-buttons .primary');
  await page.locator('.notice', { hasText: 'Details copied' }).or(page.locator('.notice', { hasText: 'did not allow copying' })).first().waitFor();
});

// ---------- release (phase 6) ----------

test('About lists the bundled packages with their licences', async ({ page, t }) => {
  const list = await t(() => window.__processStudio.licences);
  check(list.length >= 10, `${list.length} packages`);
  const byName = Object.fromEntries(list.map((l) => [l.name, l]));
  eq(byName['bpmn-js']?.licence, 'bpmn.io License', 'bpmn-js licence');
  eq(byName['diagram-js']?.licence, 'MIT', 'diagram-js licence');
  check(list.every((l) => l.version && l.licence && l.text.length > 100), 'every package has version, licence and text');

  await page.click('#more-menu-button');
  await page.click('#more-menu [data-action="about"]');
  eq(await page.locator('#about-version').textContent(), await t(() => window.__processStudio.version), 'version shown');
  eq(await page.locator('.licence').count(), list.length, 'one row per package');
  const bpmnJs = page.locator('.licence', { hasText: 'bpmn-js' }).filter({ hasText: 'bpmn.io License' });
  await bpmnJs.locator('summary').click();
  await bpmnJs.locator('pre', { hasText: 'Camunda Services GmbH' }).waitFor();
  // The dialog stays within the window, the list scrolls.
  const fits = await t(() => document.getElementById('dialog').getBoundingClientRect().bottom <= window.innerHeight);
  check(fits, 'dialog fits the window');
  await page.click('#dialog-buttons .primary');
});

test('the bpmn.io watermark is visible and nothing covers it, with the side panel open or closed', async ({ page, t }) => {
  for (const open of [true, false]) {
    await t((o) => window.__processStudio.panel.setOpen(o), open);
    const state = await t(() => {
      const mark = document.querySelector('.bjs-powered-by');
      if (!mark) return { found: false };
      const r = mark.getBoundingClientRect();
      const canvas = document.querySelector('.djs-container').getBoundingClientRect();
      const style = getComputedStyle(mark);
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        found: true,
        shown: r.width > 10 && r.height > 10 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.5,
        inside: r.right <= canvas.right + 1 && r.bottom <= canvas.bottom + 1 && r.left >= canvas.left && r.top >= canvas.top,
        uncovered: !!hit && mark.contains(hit)
      };
    });
    eq(state, { found: true, shown: true, inside: true, uncovered: true }, `watermark with the panel ${open ? 'open' : 'closed'}`);
  }
});

// ---------- run ----------

console.log(`Integration tests with ${channel}: ${app}`);
const browser = await chromium.launch({ channel, headless });
try {
  for (const [name, fn] of cases) await run(browser, name, fn);
} finally {
  await browser.close();
}

if (problems.length) {
  console.error(`\nIntegration tests FAILED (${passed}/${cases.length} passed):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`\nIntegration tests passed: ${passed} cases.`);
