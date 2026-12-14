// Single-file mode (design.md §9.1, §9.2): the browser's open and save dialogs.
// A page opened from file:// may not request permissions (Edge refuses them as a
// third-party context), so this store never calls requestPermission: it only uses the
// access the dialogs grant (read from the open dialog, read/write from the save dialog).

const ID = 'process-studio';

export const FILE_TYPES = {
  bpmn: [{ description: 'BPMN diagram', accept: { 'application/xml': ['.bpmn', '.xml'] } }],
  png: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }]
};

export class SingleFileStore {
  constructor(win = globalThis) {
    this.mode = 'single-file';
    this.win = win;
  }

  static isSupported(win = globalThis) {
    return typeof win.showOpenFilePicker === 'function' && typeof win.showSaveFilePicker === 'function';
  }

  /** Open dialog. Resolves { name, text, handle, lastModified }, or null if cancelled. */
  async pickFile() {
    let handles;
    try {
      handles = await this.win.showOpenFilePicker({ id: ID, multiple: false, types: FILE_TYPES.bpmn });
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      throw e;
    }
    const handle = handles[0];
    const file = await handle.getFile();
    return { name: file.name, text: await file.text(), handle, lastModified: file.lastModified };
  }

  /**
   * Save dialog. kind is 'bpmn' or 'png'. startIn: a handle whose folder the dialog opens in.
   * Resolves a writable file handle, or null if cancelled.
   */
  async chooseSaveTarget({ suggestedName, startIn = null, kind = 'bpmn' }) {
    const opts = { id: ID, suggestedName, types: FILE_TYPES[kind] };
    if (startIn) opts.startIn = startIn;
    try {
      return await this.win.showSaveFilePicker(opts);
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      // A handle the browser no longer accepts as start folder: open the dialog without it.
      if (e && e.name === 'TypeError' && startIn) return this.chooseSaveTarget({ suggestedName, kind });
      throw e;
    }
  }

  /** Writes the blob into the file; resolves the file's new lastModified. */
  async write(handle, blob) {
    const writable = await handle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (e) {
      try { await writable.abort(); } catch { /* already closed */ }
      throw e;
    }
    return (await handle.getFile()).lastModified;
  }

  /** The file's lastModified through a handle we can read (open or save dialog). */
  async lastModified(handle) {
    return (await handle.getFile()).lastModified;
  }
}
