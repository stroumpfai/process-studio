// Smoke test of the built file, opened from disk like a user would (gates G1 and G4).
// Uses an installed browser: Edge by default, PS_BROWSER=chrome for Chrome (CI).
//   npm run build && npm run smoke
//
// Two runs:
//  - limited mode: the File System Access dialogs are removed; open with the classic picker,
//    save by download;
//  - single-file mode: the open and save dialogs are replaced by stand-ins over an in-memory
//    disk that follow what the PoC showed (design.md §12): files from the open dialog can be
//    read but not written, files from the save dialog can be written. Test runners can't click
//    the browser's own dialogs; the real ones are checked by hand (test/manual.md).

import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const app = pathToFileURL(fileURLToPath(new URL('dist/process-studio.html', root))).href;
const fixturePath = fileURLToPath(new URL('test/fixtures/camunda-modeler.bpmn', root));
const fixtureText = readFileSync(fixturePath, 'utf8');
const outDir = fileURLToPath(new URL('test-results/', root));
mkdirSync(outDir, { recursive: true });

const channel = process.env.PS_BROWSER || 'msedge';
const headless = process.env.PS_HEADED ? false : true;

const problems = [];
const steps = [];
const step = (name) => steps.push(name) && console.log('  ✓ ' + name);
const check = (ok, msg) => { if (!ok) throw new Error(msg); };

// ---------- page set-up ----------

function removeDialogs() {
  for (const name of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
    delete window[name];
    delete Window.prototype[name];
  }
}

function fakeDialogs() {
  const disk = new Map(); // name -> { blob, lastModified }
  let clock = Date.now();
  const calls = [];
  const answers = { open: [], save: [] };
  const fail = (name, message) => new DOMException(message || name, name);
  const handle = (name, writable) => ({
    kind: 'file',
    name,
    async getFile() {
      const f = disk.get(name);
      if (!f) throw fail('NotFoundError');
      return new File([f.blob], name, { lastModified: f.lastModified });
    },
    async queryPermission({ mode } = {}) { return mode === 'readwrite' && !writable ? 'prompt' : 'granted'; },
    async requestPermission() { throw fail('SecurityError', 'Not allowed to request permissions in a third-party context.'); },
    async isSameEntry(other) { return !!other && other.name === name; },
    async createWritable() {
      if (!writable) throw fail('SecurityError', 'Not allowed to request permissions in a third-party context.');
      const parts = [];
      return {
        async write(d) { parts.push(d); },
        async close() { disk.set(name, { blob: new Blob(parts), lastModified: ++clock }); },
        async abort() {}
      };
    }
  });
  const answer = (kind, fallback) => (answers[kind].length ? answers[kind].shift() : fallback);
  window.showOpenFilePicker = async () => {
    calls.push({ type: 'open' });
    const a = answer('open', 'cancel');
    if (a === 'cancel') throw fail('AbortError', 'The user aborted a request.');
    if (a === 'security') throw fail('SecurityError');
    return [handle(a, false)];
  };
  window.showSaveFilePicker = async (opts = {}) => {
    calls.push({ type: 'save', suggestedName: opts.suggestedName, startIn: opts.startIn ? opts.startIn.name : null });
    const a = answer('save', opts.suggestedName);
    if (a === 'cancel') throw fail('AbortError', 'The user aborted a request.');
    if (a === 'security') throw fail('SecurityError');
    return handle(a, true);
  };
  window.__fake = {
    calls,
    answers,
    put(name, text) { disk.set(name, { blob: new Blob([text]), lastModified: ++clock }); },
    touch(name) { disk.get(name).lastModified = ++clock + 5000; },
    async text(name) { return disk.has(name) ? disk.get(name).blob.text() : null; },
    async bytes(name) { return [...new Uint8Array(await disk.get(name).blob.arrayBuffer())].slice(0, 24); }
  };
}

async function openPage(browser, initScript) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 860 } });
  await context.addInitScript(initScript);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  page.on('request', (r) => {
    if (!/^(file|data|blob|about):/.test(r.url())) problems.push('network request: ' + r.url());
  });
  const ps = (fn, arg) => page.evaluate(fn, arg);
  const download = async (trigger) => {
    const [d] = await Promise.all([page.waitForEvent('download'), trigger()]);
    return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
  };
  await page.goto(app);
  await page.waitForSelector('html[data-ready="true"]', { timeout: 15000 });
  return { page, ps, download };
}

const addTask = (ps, name, x = 400) => ps(([n, px]) => {
  const { modeler } = window.__processStudio;
  const reg = modeler.get('elementRegistry');
  const lane = reg.get('Lane_Role') || reg.filter((e) => e.type === 'bpmn:Lane')[0];
  const shape = modeler.get('elementFactory').createShape({ type: 'bpmn:UserTask' });
  const task = modeler.get('modeling').createShape(shape, { x: px, y: lane.y + 75 }, lane);
  modeler.get('modeling').updateLabel(task, n);
}, [name, x]);

const isDirty = (page) => page.locator('#dirty-dot').isVisible();

// ---------- limited mode ----------

async function limitedRun(browser) {
  console.log('Limited mode (no File System Access dialogs):');
  const { page, ps, download } = await openPage(browser, removeDialogs);
  try {
    step('app loads from file://');
    const start = await ps(() => {
      const { modeler, doc, files } = window.__processStudio;
      const reg = modeler.get('elementRegistry');
      return {
        title: document.title,
        mode: files.mode,
        status: document.getElementById('status-mode').textContent,
        lanes: reg.filter((e) => e.type === 'bpmn:Lane').map((e) => e.businessObject.name),
        dirty: doc.dirty,
        watermark: !!document.querySelector('.bjs-powered-by'),
        csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || ''
      };
    });
    check(start.mode === 'limited' && start.status === 'Limited mode', 'mode: ' + start.mode + ' / ' + start.status);
    check(start.title === 'New process.bpmn – Process Studio', 'title: ' + start.title);
    check(start.lanes.join('|') === 'Role|AI agent', 'lanes: ' + start.lanes);
    check(!start.dirty, 'new process should be clean');
    check(start.watermark, 'bpmn.io watermark missing');
    check(start.csp.includes("connect-src 'none'"), 'CSP missing');
    step('template: pool with Role and AI agent lanes, clean, watermark, CSP, limited mode shown');

    await addTask(ps, 'Check invoice');
    check(await isDirty(page), 'dirty dot should show');
    check((await page.title()).startsWith('● '), 'title should show the dirty marker');
    step('editing marks the document dirty');

    await page.click('#undo');
    await page.click('#undo');
    check(!(await isDirty(page)), 'undo back to the start should be clean');
    await page.click('#redo');
    await page.click('#redo');
    check(await isDirty(page), 'redo should be dirty again');
    step('undo/redo buttons and dirty state');

    const saved = await download(async () => {
      await page.click('#save');
      await page.waitForSelector('#dialog[open]');
      await page.fill('#dialog-input', 'Invoice approval');
      await page.click('#dialog-buttons .primary');
    });
    const xml = saved.bytes.toString('utf8');
    check(saved.name === 'Invoice approval.bpmn', 'saved name: ' + saved.name);
    check(xml.includes('exporter="Process Studio"'), 'exporter missing');
    check(/exporterVersion="\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?"/.test(xml), 'exporterVersion missing');
    check(xml.includes('name="Check invoice"'), 'task missing in saved XML');
    check(!(await isDirty(page)), 'clean after save');
    check((await page.locator('#file-name').textContent()) === 'Invoice approval.bpmn', 'file name in top bar');
    writeFileSync(outDir + 'saved.bpmn', saved.bytes);
    step('save: name dialog, download, exporter set, clean');

    await ps(() => {
      const { modeler } = window.__processStudio;
      modeler.get('selection').select(modeler.get('elementRegistry').filter((e) => e.type === 'bpmn:UserTask')[0]);
    });
    await page.fill('#prop-name', 'Check supplier invoice');
    const again = await download(() => page.keyboard.press('Control+s'));
    check(again.name === 'Invoice approval.bpmn', 'Ctrl+S name: ' + again.name);
    check(again.bytes.toString('utf8').includes('name="Check supplier invoice"'), 'name typed before Ctrl+S was not saved');
    step('rename in Properties, Ctrl+S downloads without asking and includes the edit');

    const png = await download(() => page.click('#export-png'));
    check(png.name === 'Invoice approval.png', 'png name: ' + png.name);
    check(png.bytes.subarray(1, 4).toString() === 'PNG', 'not a PNG');
    const pngW = png.bytes.readUInt32BE(16);
    const pngH = png.bytes.readUInt32BE(20);
    check(pngW > 1000 && pngH > 400, `PNG too small: ${pngW}x${pngH}`);
    writeFileSync(outDir + 'export.png', png.bytes);
    step(`PNG export (${pngW} × ${pngH})`);

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      (async () => {
        await page.click('#file-menu-button');
        await page.click('#file-menu [data-action="open"]');
      })()
    ]);
    await chooser.setFiles(fixturePath);
    await page.waitForFunction(() => document.getElementById('file-name').textContent === 'camunda-modeler.bpmn');
    const opened = await ps(() => {
      const { modeler, doc } = window.__processStudio;
      return { count: modeler.get('elementRegistry').filter((e) => e.type === 'bpmn:UserTask').length, dirty: doc.dirty };
    });
    check(opened.count === 2, 'fixture user tasks: ' + opened.count);
    check(!opened.dirty, 'opened file should be clean');
    step('open Camunda file through the classic picker');

    const roundTrip = await ps(async () => (await window.__processStudio.doc.serialize()).xml);
    for (const s of ['camunda:assignee="demo"', '<camunda:property name="sla" value="2d"', 'modeler:executionPlatform']) {
      check(roundTrip.includes(s), 'lost on round trip: ' + s);
    }
    step('Camunda extensions survive a round trip');

    const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
    await chooser2.setFiles({ name: 'broken.bpmn', mimeType: 'application/xml', buffer: Buffer.from('<not-bpmn>') });
    await page.waitForSelector('#dialog[open]');
    check((await page.locator('#dialog-title').textContent()) === 'Cannot open this file', 'error dialog missing');
    await page.click('#dialog-buttons .primary');
    check(await ps(() => !!window.__processStudio.modeler.get('elementRegistry').get('Task_Check')), 'previous diagram should be restored');
    check((await page.locator('#file-name').textContent()) === 'camunda-modeler.bpmn', 'file name should not change');
    step('broken file: error shown, previous diagram kept');

    await page.click('#panel-close');
    check(!(await page.locator('#side-panel').isVisible()), 'panel should close');
    await page.reload();
    await page.waitForSelector('html[data-ready="true"]');
    check(!(await page.locator('#side-panel').isVisible()), 'panel should stay closed after reload');
    await page.click('#panel-toggle');
    check(await page.locator('#side-panel').isVisible(), 'panel should open again');
    step('side panel close/open is remembered');

    await addTask(ps, 'Another step', 520);
    await page.click('#more-menu-button');
    await page.click('#more-menu [data-action="new"]');
    await page.waitForSelector('#dialog[open]');
    check((await page.locator('#dialog-title').textContent()) === 'Unsaved changes', 'should ask about unsaved changes');
    await page.click('#dialog-buttons button:has-text("Cancel")');
    check(await isDirty(page), 'cancel keeps the changes');
    step('unsaved changes: New asks first, Cancel keeps the work');

    await ps(() => {
      const { modeler } = window.__processStudio;
      const pool = modeler.get('elementRegistry').get('Participant_1');
      modeler.get('modeling').resizeShape(pool, { x: pool.x, y: pool.y, width: 9500, height: pool.height });
    });
    const wide = await download(() => page.click('#export-png'));
    const wideW = wide.bytes.readUInt32BE(16);
    check(wideW <= 16384 && wideW > 12000, 'wide PNG width: ' + wideW);
    await page.waitForSelector('.notice-warning');
    check((await page.locator('.notice-warning').last().textContent()).includes('instead of 2×'), 'scale-down notice missing');
    step(`large diagram: PNG scaled down to ${wideW} px wide, notice shown`);

    await page.screenshot({ path: outDir + 'smoke-limited.png' });
  } catch (err) {
    problems.push('limited mode: ' + err.message);
    await page.screenshot({ path: outDir + 'smoke-limited-failure.png' }).catch(() => {});
  } finally {
    await page.context().close();
  }
}

// ---------- single-file mode ----------

async function singleFileRun(browser) {
  console.log('Single-file mode (open and save dialogs, stand-ins):');
  const { page, ps, download } = await openPage(browser, fakeDialogs);
  const calls = () => ps(() => window.__fake.calls.filter((c) => c.type === 'save'));
  const diskText = (name) => ps((n) => window.__fake.text(n), name);
  const waitClean = () => page.waitForFunction(() => document.getElementById('dirty-dot').hidden);
  try {
    const mode = await ps(() => ({
      mode: window.__processStudio.files.mode,
      statusHidden: document.getElementById('status-mode').hidden,
      labelHidden: document.getElementById('file-menu-label').hidden
    }));
    check(mode.mode === 'single-file' && mode.statusHidden && mode.labelHidden, 'mode: ' + JSON.stringify(mode));
    step('starts in single-file mode, no mode shown');

    await addTask(ps, 'Check invoice');
    await page.keyboard.press('Control+s');
    await waitClean();
    let c = await calls();
    check(c.length === 1 && c[0].suggestedName === 'New process.bpmn' && c[0].startIn === null, 'first save dialog: ' + JSON.stringify(c));
    check((await diskText('New process.bpmn')).includes('name="Check invoice"'), 'new process not written');
    check((await page.locator('#status-saved').textContent()).startsWith('Saved '), 'status should say Saved');
    step('new process: save dialog with the suggested name, file written');

    await addTask(ps, 'Approve invoice', 560);
    await page.keyboard.press('Control+s');
    await waitClean();
    check((await calls()).length === 1, 'second save should not open a dialog');
    check((await diskText('New process.bpmn')).includes('name="Approve invoice"'), 'second save not written');
    step('second save writes straight into the file');

    await ps((t) => { window.__fake.put('Invoice.bpmn', t); window.__fake.answers.open.push('Invoice.bpmn'); }, fixtureText);
    await page.click('#file-menu-button');
    await page.click('#file-menu [data-action="open"]');
    await page.waitForFunction(() => document.getElementById('file-name').textContent === 'Invoice.bpmn');
    check(await ps(() => window.__processStudio.modeler.get('elementRegistry').filter((e) => e.type === 'bpmn:UserTask').length) === 2, 'fixture not opened');
    step('open through the open dialog');

    await ps(() => {
      const { modeler } = window.__processStudio;
      modeler.get('modeling').updateLabel(modeler.get('elementRegistry').get('Task_Check'), 'Check supplier invoice');
    });
    await page.click('#save');
    await waitClean();
    c = await calls();
    check(c.length === 2 && c[1].suggestedName === 'Invoice.bpmn' && c[1].startIn === 'Invoice.bpmn', 'save of opened file: ' + JSON.stringify(c[1]));
    check((await page.locator('.notice').last().textContent()).includes('confirm Replace'), 'Replace hint missing');
    let text = await diskText('Invoice.bpmn');
    check(text.includes('name="Check supplier invoice"') && text.includes('camunda:assignee="demo"'), 'opened file not written back with its extensions');
    step('opened file: first save goes through the save dialog on that file, hint shown');

    await addTask(ps, 'Archive', 700);
    await page.keyboard.press('Control+s');
    await waitClean();
    check((await calls()).length === 2, 'later save should not open a dialog');
    check((await diskText('Invoice.bpmn')).includes('name="Archive"'), 'later save not written');
    step('later saves of the opened file need no dialog');

    await ps(() => window.__fake.touch('Invoice.bpmn'));
    await addTask(ps, 'Pay', 820);
    await page.click('#save');
    await page.waitForSelector('#dialog[open]');
    check((await page.locator('#dialog-title').textContent()) === 'File changed since you opened it', 'conflict dialog missing');
    await page.click('#dialog-buttons button:has-text("Cancel")');
    check(await isDirty(page), 'cancel keeps the document dirty');
    check(!(await diskText('Invoice.bpmn')).includes('name="Pay"'), 'cancel must not write');
    await page.click('#save');
    await page.waitForSelector('#dialog[open]');
    await page.click('#dialog-buttons button:has-text("Overwrite")');
    await waitClean();
    check((await diskText('Invoice.bpmn')).includes('name="Pay"'), 'overwrite not written');
    step('file changed meanwhile: question, Cancel writes nothing, Overwrite saves');

    await page.click('#export-png');
    await page.waitForFunction(() => window.__fake.calls.filter((c) => c.type === 'save').length === 3);
    c = await calls();
    check(c[2].suggestedName === 'Invoice.png' && c[2].startIn === 'Invoice.bpmn', 'export dialog: ' + JSON.stringify(c[2]));
    await page.waitForFunction(async () => (await window.__fake.text('Invoice.png')) !== null);
    const sig = await ps(() => window.__fake.bytes('Invoice.png'));
    check(String.fromCharCode(...sig.slice(1, 4)) === 'PNG', 'export is not a PNG');
    step('Export PNG: save dialog next to the file, PNG written');

    await ps(() => window.__fake.answers.save.push('Invoice v2.bpmn'));
    await page.click('#more-menu-button');
    await page.click('#more-menu [data-action="save-as"]');
    await page.waitForFunction(() => document.getElementById('file-name').textContent === 'Invoice v2.bpmn');
    check((await diskText('Invoice v2.bpmn')).includes('name="Pay"'), 'save as not written');
    step('Save as: the chosen file becomes the document');

    await ps(() => window.__fake.answers.save.push('security'));
    await addTask(ps, 'Blocked', 940);
    const fallback = await download(async () => {
      await page.keyboard.press('Control+Shift+s');
      await page.waitForSelector('#dialog[open]');
      await page.fill('#dialog-input', 'Fallback');
      await page.click('#dialog-buttons .primary');
    });
    check(fallback.name === 'Fallback.bpmn', 'fallback download: ' + fallback.name);
    check(await ps(() => window.__processStudio.files.mode === 'limited' && !document.getElementById('status-mode').hidden), 'should switch to limited mode');
    step('dialogs blocked by policy: switches to limited mode and downloads');

    await page.screenshot({ path: outDir + 'smoke-single-file.png' });
  } catch (err) {
    problems.push('single-file mode: ' + err.message);
    await page.screenshot({ path: outDir + 'smoke-single-file-failure.png' }).catch(() => {});
  } finally {
    await page.context().close();
  }
}

// ---------- run ----------

console.log(`Smoke test with ${channel}: ${app}`);
const browser = await chromium.launch({ channel, headless });
try {
  await limitedRun(browser);
  await singleFileRun(browser);
} finally {
  await browser.close();
}

if (problems.length) {
  console.error(`\nSmoke test FAILED after ${steps.length} step(s):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`\nSmoke test passed: ${steps.length} steps. Screenshots and downloads in test-results/.`);
