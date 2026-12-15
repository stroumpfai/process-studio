// The current document: name, file, unsaved changes, import and XML (design.md §9.2, §9.3).
// Saving and opening through the browser are in FileService; this class holds the state.

import { DirtyTracker, getStackPosition } from './dirtyTracker.js';
import { baseNameOf, bpmnFileName, sanitizeBaseName } from './fileNames.js';
import { newProcessXml } from '../templates/newProcess.js';
import { fitDiagram } from '../ui/fit.js';

export class DocumentController extends EventTarget {
  constructor({ modeler, version }) {
    super();
    this.modeler = modeler;
    this.version = version;
    this.name = 'New process';
    /** { fileName, handle, writable, lastModified } or null for a new process (design.md §9.2). */
    this.file = null;
    this.tracker = new DirtyTracker();

    modeler.get('eventBus').on('commandStack.changed', (e) => {
      this.tracker.update(this._position(), e.trigger);
      this._changed();
    });
  }

  get dirty() {
    return this.tracker.dirty;
  }

  /** True once the document was opened from or saved to a file. */
  get everSaved() {
    return this.file !== null;
  }

  get fileName() {
    return this.file ? this.file.fileName : bpmnFileName(this.name);
  }

  async newProcess(name) {
    const clean = sanitizeBaseName(name);
    await this._import(newProcessXml(name || clean));
    this.name = clean;
    this.file = null;
    this._markClean(this._position());
    return { warnings: [] };
  }

  /**
   * Imports text as the current document. On failure the previous diagram is restored.
   * source: { handle, lastModified } from the store, if any.
   */
  async openText(fileName, text, source = {}) {
    let previous = null;
    try {
      previous = (await this.modeler.saveXML()).xml;
    } catch {
      previous = null;
    }
    try {
      const result = await this._import(text);
      this.name = sanitizeBaseName(baseNameOf(fileName));
      this.file = {
        fileName,
        handle: source.handle || null,
        writable: false,
        lastModified: source.lastModified ?? null
      };
      this._markClean(this._position());
      return { warnings: result.warnings || [] };
    } catch (err) {
      if (previous) {
        try { await this._import(previous); } catch { /* keep the error of the file being opened */ }
      }
      throw err;
    }
  }

  /**
   * The BPMN XML, with exporter and exporterVersion set (design.md §5.2), and the undo
   * position it was taken at: an edit made while a save dialog is open stays unsaved.
   */
  async serialize() {
    const definitions = this.modeler.getDefinitions();
    if (definitions) {
      definitions.exporter = 'Process Studio';
      definitions.exporterVersion = this.version;
    }
    const position = this._position();
    const { xml } = await this.modeler.saveXML({ format: true });
    return { xml, position };
  }

  /** Records a successful save of the XML taken at `position` into `file`. */
  markSaved(file, position) {
    this.file = file;
    this.name = sanitizeBaseName(baseNameOf(file.fileName));
    this._markClean(position);
  }

  async _import(xml) {
    const result = await this.modeler.importXML(xml);
    fitDiagram(this.modeler.get('canvas'));
    return result;
  }

  _position() {
    return getStackPosition(this.modeler.get('commandStack'));
  }

  _markClean(position) {
    this.tracker.markClean(position);
    this.tracker.update(this._position(), 'markClean');
    this._changed();
  }

  _changed() {
    this.dispatchEvent(new Event('change'));
  }
}
