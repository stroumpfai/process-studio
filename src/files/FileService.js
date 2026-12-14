// Open, save, save as and export flows for both file modes (design.md §9).
// No DOM access here: the stores wrap the browser, `ui` asks the user. That keeps every
// case testable in Node with stand-ins (test/unit/fileService.test.js).
//
// ui: {
//   askName({ title, label, value, okLabel, text }) -> string | null      (limited mode only)
//   askConflict(fileName) -> 'overwrite' | 'copy' | null
//   notice(text, { kind, timeout })
// }

import { bpmnFileName, pngFileName, baseNameOf } from './fileNames.js';

export const SAVED = 'saved';
export const CANCELLED = 'cancelled';

const xmlBlob = (xml) => new Blob([xml], { type: 'application/xml' });

export class FileService extends EventTarget {
  constructor({ doc, singleFileStore, fallbackStore, ui }) {
    super();
    this.doc = doc;
    this.fallback = fallbackStore;
    this.store = singleFileStore || fallbackStore;
    this.ui = ui;
  }

  get mode() {
    return this.store.mode;
  }

  /** Lets the user pick a file. Resolves { name, text, handle, lastModified } or null. */
  pickFile() {
    return this._guard(() => this.store.pickFile());
  }

  /** Saves the current document. Resolves SAVED or CANCELLED; throws on errors. */
  save() {
    return this._guard(() => (this.mode === 'limited' ? this._saveLimited() : this._saveSingle()));
  }

  saveAs() {
    return this._guard(() => (this.mode === 'limited' ? this._saveAsLimited() : this._saveAsSingle()));
  }

  /** Saves an exported PNG. Resolves { result, fileName }. */
  exportPng(blob) {
    return this._guard(async () => {
      const suggested = pngFileName(this.doc.name);
      if (this.mode === 'limited') {
        await this.fallback.download(suggested, blob);
        return { result: SAVED, fileName: suggested };
      }
      const target = await this.store.chooseSaveTarget({ suggestedName: suggested, startIn: this.doc.file?.handle, kind: 'png' });
      if (!target) return { result: CANCELLED };
      await this.store.write(target, blob);
      return { result: SAVED, fileName: target.name };
    });
  }

  // ---------- single-file mode ----------

  async _saveSingle() {
    const file = this.doc.file;
    // New process, or a dropped file without a handle: nothing to write into yet.
    if (!file || !file.handle) return this._saveAsSingle();

    const conflict = await this._checkConflict(file);
    if (conflict) return conflict;

    const { xml, position } = await this.doc.serialize();
    const blob = xmlBlob(xml);

    if (file.writable) {
      try {
        const lastModified = await this.store.write(file.handle, blob);
        this.doc.markSaved({ ...file, lastModified }, position);
        return SAVED;
      } catch (e) {
        if (!e || e.name !== 'NotAllowedError') throw e;
        // Write access lost: fall through to the save dialog.
      }
    }

    // A file from the open dialog: only the save dialog grants write access (design.md §9.2).
    this.ui.notice(`Saving into ${file.fileName}: keep the name and confirm Replace. Later saves go straight into the file.`, { timeout: 9000 });
    const target = await this.store.chooseSaveTarget({ suggestedName: file.fileName, startIn: file.handle, kind: 'bpmn' });
    if (!target) return CANCELLED;
    const lastModified = await this.store.write(target, blob);
    this.doc.markSaved({ fileName: target.name, handle: target, writable: true, lastModified }, position);
    return SAVED;
  }

  /** Asks before overwriting a file changed since it was opened. Resolves null to go on. */
  async _checkConflict(file) {
    let current;
    try {
      current = await this.store.lastModified(file.handle);
    } catch (e) {
      if (e && e.name === 'NotFoundError') {
        this.ui.notice(`${file.fileName} was moved or deleted since you opened it. Choose where to save it.`, { kind: 'warning', timeout: 9000 });
        return this._saveAsSingle();
      }
      if (e && e.name === 'NotAllowedError') return null; // can't read it any more; the save dialog follows
      throw e;
    }
    if (file.lastModified == null || current <= file.lastModified) return null;
    const answer = await this.ui.askConflict(file.fileName);
    if (answer === 'overwrite') return null;
    if (answer === 'copy') return this._saveAsSingle();
    return CANCELLED;
  }

  async _saveAsSingle() {
    const target = await this.store.chooseSaveTarget({
      suggestedName: this.doc.fileName,
      startIn: this.doc.file?.handle,
      kind: 'bpmn'
    });
    if (!target) return CANCELLED;
    const { xml, position } = await this.doc.serialize();
    const lastModified = await this.store.write(target, xmlBlob(xml));
    this.doc.markSaved({ fileName: target.name, handle: target, writable: true, lastModified }, position);
    return SAVED;
  }

  // ---------- limited mode ----------

  async _saveLimited() {
    if (!this.doc.everSaved) return this._saveAsLimited();
    return this._download(this.doc.fileName);
  }

  async _saveAsLimited() {
    const name = await this.ui.askName({
      title: 'Save as',
      label: 'File name',
      value: baseNameOf(this.doc.fileName),
      okLabel: 'Save',
      text: 'Limited mode: the file is downloaded to your browser\'s download folder.'
    });
    if (!name) return CANCELLED;
    return this._download(bpmnFileName(name));
  }

  async _download(fileName) {
    const { xml, position } = await this.doc.serialize();
    await this.fallback.download(fileName, xmlBlob(xml));
    this.doc.markSaved({ fileName, handle: null, writable: false, lastModified: null }, position);
    return SAVED;
  }

  // ---------- switching to limited mode ----------

  /** Runs fn; if the dialogs are blocked by policy, switches to limited mode and runs it again. */
  async _guard(fn) {
    try {
      return await fn();
    } catch (e) {
      if (!e || e.name !== 'SecurityError' || this.mode === 'limited') throw e;
      this.store = this.fallback;
      this.ui.notice('This browser blocks the open and save dialogs here. Process Studio switched to limited mode: files open with the classic picker and are saved as downloads.', { kind: 'warning', timeout: 15000 });
      this.dispatchEvent(new Event('modechange'));
      return fn();
    }
  }
}

