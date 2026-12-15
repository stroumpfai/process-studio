import './styles.css';

import { createModeler } from './modeler.js';
import { FallbackStore } from './files/FallbackStore.js';
import { SingleFileStore } from './files/SingleFileStore.js';
import { FileService, SAVED } from './files/FileService.js';
import { DocumentController } from './files/DocumentController.js';
import { exportPng, exportSvg } from './export/png.js';
import { setupMenu, closeAllMenus } from './ui/menus.js';
import { setupSidePanel } from './ui/sidePanel.js';
import { renderLegend, setMode, setSaved, timeOfDay } from './ui/statusBar.js';
import { showDialog, showError, askName, askUnsaved, isDialogOpen } from './ui/dialogs.js';
import { showNotice } from './ui/notices.js';
import { recordErrors, problemReport } from './ui/problemReport.js';

const VERSION = __APP_VERSION__;
const $ = (id) => document.getElementById(id);
recordErrors();

const modeler = createModeler($('canvas'));
const doc = new DocumentController({ modeler, version: VERSION });
const files = new FileService({
  doc,
  singleFileStore: SingleFileStore.isSupported(window) ? new SingleFileStore(window) : null,
  fallbackStore: new FallbackStore($('file-input')),
  ui: {
    askName,
    askConflict,
    notice: (text, opts) => showNotice(text, opts)
  }
});
const commandStack = modeler.get('commandStack');
const panel = setupSidePanel(modeler, {
  getFileName: () => doc.fileName,
  onPendingChange: () => updateChrome()
});

let lastEvent = 'Not saved yet';
let busy = false;

// ---------- chrome ----------

/** Unsaved: changes in the document, or notes being typed that are not committed yet (§6.8). */
const unsaved = () => doc.dirty || panel.pending;

let shownFileName = null;

function updateChrome() {
  if (doc.fileName !== shownFileName) {
    // The panel shows the file name when nothing is selected; it changes on open and save as.
    shownFileName = doc.fileName;
    panel.refresh();
  }
  $('file-name').textContent = doc.fileName;
  $('dirty-dot').hidden = !unsaved();
  document.title = `${unsaved() ? '● ' : ''}${doc.fileName} – Process Studio`;
  setSaved(unsaved() ? 'Unsaved changes' : lastEvent);
  $('undo').disabled = !commandStack.canUndo();
  $('redo').disabled = !commandStack.canRedo();
}

function updateMode() {
  const limited = files.mode === 'limited';
  setMode(limited ? 'Limited mode' : '');
  $('file-menu-label').hidden = !limited;
}

doc.addEventListener('change', updateChrome);
files.addEventListener('modechange', updateMode);

function askConflict(fileName) {
  return showDialog({
    title: 'File changed since you opened it',
    text: `${fileName} was changed since you opened it, by someone else or in another window. Overwrite it with your version, or save yours as a copy?`,
    buttons: [
      { label: 'Cancel', value: null },
      { label: 'Save as a copy…', value: 'copy' },
      { label: 'Overwrite', value: 'overwrite', danger: true }
    ]
  });
}

// ---------- actions ----------

/** Runs one action at a time, so a second Ctrl+S during a save does nothing. */
function action(fn) {
  return async (...args) => {
    if (busy || isDialogOpen()) return;
    busy = true;
    closeAllMenus();
    // Commit a name or notes being typed in the side panel first.
    panel.flush();
    try {
      await fn(...args);
    } finally {
      busy = false;
      updateChrome();
    }
  };
}

/** True when it is fine to replace the current document. */
async function confirmDiscard() {
  if (!doc.dirty) return true;
  const answer = await askUnsaved(doc.fileName);
  if (answer === 'discard') return true;
  if (answer === 'save') return save();
  return false;
}

async function runSave(kind) {
  try {
    const result = kind === 'save-as' ? await files.saveAs() : await files.save();
    if (result !== SAVED) return false;
    if (files.mode === 'limited') {
      lastEvent = `Downloaded ${timeOfDay()}`;
      showNotice(`Downloaded ${doc.fileName}. If a file with that name exists, the browser may add a number to the name.`);
    } else {
      lastEvent = `Saved ${timeOfDay()}`;
    }
    return true;
  } catch (err) {
    await showError('Could not save', friendlyError(err, 'Try again, or use Save as.'));
    return false;
  }
}

const save = () => runSave('save');

function friendlyError(err, advice) {
  const name = err && err.name;
  if (name === 'NoModificationAllowedError' || name === 'InvalidStateError') {
    return new Error(`The file is locked or was changed while saving (${name}). ${advice} Your changes are still here.`);
  }
  return new Error(`${err && err.message ? err.message : err} ${advice} Your changes are still here.`);
}

const newProcess = action(async () => {
  if (!(await confirmDiscard())) return;
  const name = await askName({ title: 'New process', label: 'Process name', value: 'New process', okLabel: 'Create' });
  if (!name) return;
  await doc.newProcess(name);
  lastEvent = 'Not saved yet';
});

async function openFile(file) {
  try {
    const { warnings } = await doc.openText(file.name, file.text, file);
    lastEvent = `Opened ${timeOfDay()}`;
    if (warnings.length) {
      console.warn('Import warnings', warnings);
      showNotice(`Opened with ${warnings.length} warning${warnings.length > 1 ? 's' : ''}: some parts may not show. Details are in the browser console (F12).`, { kind: 'warning', timeout: 10000 });
    }
    checkAutomation();
  } catch (err) {
    await showDialog({
      title: 'Cannot open this file',
      text: `${file.name} could not be opened. It may not be a BPMN 2.0 diagram, or it may be damaged. The diagram you had open is unchanged.\n\nDetails: ${err.message || err}`,
      buttons: [{ label: 'OK', value: true, primary: true }]
    });
  }
}

/** Notices about automation data this version cannot use (design.md §5.4). */
function checkAutomation() {
  const { invalid, newerVersion } = modeler.get('automationService').checkImport(modeler.getDefinitions());
  if (newerVersion) {
    showNotice('This file was saved by a newer version of Process Studio. Levels are not shown.', { kind: 'warning', timeout: 12000 });
  }
  if (invalid) {
    showNotice(`${invalid} step${invalid > 1 ? 's have' : ' has'} an automation level outside 1–10. ${invalid > 1 ? 'They show' : 'It shows'} no badge: set a level to correct ${invalid > 1 ? 'them' : 'it'}.`, { kind: 'warning', timeout: 12000 });
  }
}

const open = action(async () => {
  if (!(await confirmDiscard())) return;
  let file;
  try {
    file = await files.pickFile();
  } catch (err) {
    return showError('Could not read the file', err);
  }
  if (file) await openFile(file);
});

/** handlePromise: from DataTransferItem.getAsFileSystemHandle(), if the browser gives one. */
const openDropped = action(async (fileObj, handlePromise) => {
  if (!(await confirmDiscard())) return;
  let handle = null;
  try {
    const h = await handlePromise;
    if (h && h.kind === 'file' && files.mode !== 'limited') handle = h;
  } catch { /* no handle: the first save goes through Save as */ }
  try {
    const f = handle ? await handle.getFile() : fileObj;
    await openFile({ name: f.name, text: await f.text(), handle, lastModified: f.lastModified });
  } catch (err) {
    await showError('Could not read the file', err);
  }
});

const saveAction = action(save);
const saveAsAction = action(() => runSave('save-as'));

const exportAction = action(async () => {
  try {
    const png = await exportPng(modeler);
    const { result, fileName } = await files.exportPng(png.blob);
    if (result !== SAVED) return;
    const verb = files.mode === 'limited' ? 'Downloaded' : 'Saved';
    if (png.scaledDown) {
      showNotice(`${verb} ${fileName}. The diagram is large: the PNG was made at ${png.scale.toFixed(2)}× instead of 2× (${png.width} × ${png.height} px).`, { kind: 'warning', timeout: 10000 });
    } else {
      showNotice(`${verb} ${fileName} (${png.width} × ${png.height} px).`);
    }
  } catch (err) {
    await showError('Could not export the PNG', err);
  }
});

// Filled in by the build (vite.config.js): the bundled packages and their licences.
const LICENCES = JSON.parse(__LICENCES__);

const escapeHtml = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Licence files wrap at 80 characters; joined, they read better in the narrow dialog.
const reflow = (text) => text.replace(/([^\n])\n(?=[^\n\s])/g, '$1 ');

const about = action(async () => {
  const html = document.createElement('div');
  const licences = LICENCES.length
    ? `<div class="licence-list">${LICENCES.map((l) => `
        <details class="licence">
          <summary><span class="licence-name">${escapeHtml(l.name)}</span> ${escapeHtml(l.version)}
            <span class="muted">· ${escapeHtml(l.licence)}</span></summary>
          <pre>${escapeHtml(reflow(l.text || `Licensed under ${l.licence}.`))}</pre>
        </details>`).join('')}</div>`
    : '<p class="muted small">The licence list is added when the tool is built.</p>';
  html.innerHTML = `
    <p><strong>Process Studio</strong> <span id="about-version">${VERSION}</span> <span class="muted">(built ${__BUILD_DATE__})</span></p>
    <p>Model processes in BPMN 2.0 and mark how much of each step the AI does.</p>
    <p class="muted small">Works offline: this page makes no network requests.
    Files stay on your computer.</p>
    <h3 class="about-heading">Open-source software</h3>
    <p class="small">Process Studio is built with these ${LICENCES.length || ''} packages. Click one to read its licence.
    bpmn-js is © Camunda Services GmbH, under the bpmn.io license: the bpmn.io logo on the canvas must stay visible.</p>
    ${licences}`;
  await showDialog({ title: 'About Process Studio', html, buttons: [{ label: 'Close', value: true, primary: true }] });
});

const report = action(async () => {
  const text = problemReport({
    version: VERSION,
    buildDate: __BUILD_DATE__,
    bpmnJs: __BPMN_JS_VERSION__,
    mode: files.mode,
    counts: modeler.get('automationService').counts(),
    dirty: unsaved(),
    lastEvent
  });
  const html = document.createElement('div');
  html.innerHTML = `
    <p>Copy these details and paste them into your feedback, with what you did, what you
    expected and what happened. A screenshot helps.</p>
    <p class="muted small">They contain no file name and nothing of your process.</p>`;
  const box = document.createElement('textarea');
  box.className = 'field report-text';
  box.id = 'report-text';
  box.readOnly = true;
  box.rows = 9;
  box.value = text;
  html.append(box);
  const answer = await showDialog({
    title: 'Report a problem',
    html,
    buttons: [{ label: 'Close', value: null }, { label: 'Copy details', value: 'copy', primary: true }]
  });
  if (answer !== 'copy') return;
  try {
    await navigator.clipboard.writeText(text);
    showNotice('Details copied. Paste them into your feedback.');
  } catch {
    showNotice('The browser did not allow copying. Open Report a problem again and copy the text by hand (Ctrl+A, Ctrl+C in the box).', { kind: 'warning', timeout: 10000 });
  }
});

// ---------- wiring ----------

setupMenu($('file-menu-button'), $('file-menu'), (a) => {
  if (a === 'open') open();
});
setupMenu($('more-menu-button'), $('more-menu'), (a) => {
  if (a === 'new') newProcess();
  else if (a === 'save-as') saveAsAction();
  else if (a === 'report') report();
  else if (a === 'about') about();
});

$('save').addEventListener('click', saveAction);
$('export-png').addEventListener('click', exportAction);
$('undo').addEventListener('click', () => commandStack.undo());
$('redo').addEventListener('click', () => commandStack.redo());

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  const run = { s: e.shiftKey ? saveAsAction : saveAction, o: open, e: exportAction }[key];
  if (!run || (key !== 's' && e.shiftKey)) return;
  // Always stop the browser's own Save page / Open file / search shortcuts.
  e.preventDefault();
  if (isDialogOpen()) return;
  run();
}, true);

window.addEventListener('beforeunload', (e) => {
  panel.flush();
  if (doc.dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Drop a .bpmn file anywhere on the page to open it.
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
window.addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  e.preventDefault();
  if (!/\.(bpmn|xml)$/i.test(file.name)) {
    showNotice(`${file.name} is not a .bpmn file.`, { kind: 'warning' });
    return;
  }
  // The handle must be asked for during the drop event; it is used once the action runs.
  const item = e.dataTransfer.items?.[0];
  let handlePromise = Promise.resolve(null);
  try {
    if (item && typeof item.getAsFileSystemHandle === 'function') handlePromise = item.getAsFileSystemHandle();
  } catch { /* not allowed here */ }
  handlePromise.catch(() => {});
  openDropped(file, handlePromise);
});

renderLegend();
updateMode();

await doc.newProcess('New process');
lastEvent = 'Not saved yet';
updateChrome();

// Hook for the smoke test and manual checks in the console.
window.__processStudio = { modeler, doc, files, panel, exportSvg: () => exportSvg(modeler), version: VERSION, licences: LICENCES };
document.documentElement.dataset.ready = 'true';
