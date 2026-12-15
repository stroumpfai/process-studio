// Integration tests of automation levels and notes (phase 2, gate G2) in the built file.
// Uses an installed browser like the smoke test: Edge by default, PS_BROWSER=chrome for CI.
//   npm run build && npm run integration

import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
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
    async xml() { return (await window.__processStudio.doc.serialize()).xml; }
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
