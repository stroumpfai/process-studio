// FileService against stand-ins for the dialogs, following what the PoC showed (design.md §12):
// open-dialog handles can be read but not written; save-dialog handles can be written.

import { describe, it, expect, beforeEach } from 'vitest';
import { FileService, SAVED, CANCELLED } from '../../src/files/FileService.js';
import { SingleFileStore } from '../../src/files/SingleFileStore.js';

const err = (name, message = name) => Object.assign(new Error(message), { name });

function fakeDisk() {
  const files = new Map(); // name -> { text, lastModified }
  let clock = 1000;
  const calls = [];
  const answers = { open: [], save: [] };

  const handle = (name, writable) => ({
    kind: 'file',
    name,
    writable,
    async getFile() {
      const f = files.get(name);
      if (!f) throw err('NotFoundError');
      return { name, lastModified: f.lastModified, text: async () => f.text };
    },
    async createWritable() {
      if (!writable) throw err('SecurityError', 'Not allowed to request permissions in a third-party context.');
      const parts = [];
      return {
        write: async (blob) => parts.push(await blob.text()),
        close: async () => files.set(name, { text: parts.join(''), lastModified: ++clock }),
        abort: async () => {}
      };
    }
  });

  const win = {
    async showOpenFilePicker(opts) {
      calls.push({ type: 'open', opts });
      const a = answers.open.shift();
      if (!a) throw err('AbortError');
      if (a instanceof Error) throw a;
      return [handle(a, false)];
    },
    async showSaveFilePicker(opts) {
      calls.push({ type: 'save', suggestedName: opts.suggestedName, startIn: opts.startIn?.name ?? null, types: opts.types });
      const a = answers.save.length ? answers.save.shift() : opts.suggestedName;
      if (a === 'cancel') throw err('AbortError');
      if (a instanceof Error) throw a;
      return handle(a, true);
    }
  };
  return {
    files, calls, answers, win,
    put: (name, text) => files.set(name, { text, lastModified: ++clock }),
    touch: (name) => { files.get(name).lastModified = ++clock + 500; }
  };
}

function fakeDoc() {
  let position = 0;
  return {
    name: 'New process',
    file: null,
    saved: [],
    get everSaved() { return this.file !== null; },
    get fileName() { return this.file ? this.file.fileName : `${this.name}.bpmn`; },
    edit() { position += 1; },
    async serialize() { return { xml: `<xml v="${position}"/>`, position }; },
    markSaved(file, pos) {
      this.file = file;
      this.name = file.fileName.replace(/\.(bpmn|xml)$/i, '');
      this.saved.push({ file, pos });
    },
    open(picked) {
      this.file = { fileName: picked.name, handle: picked.handle, writable: false, lastModified: picked.lastModified };
      this.name = picked.name.replace(/\.bpmn$/, '');
    }
  };
}

function setup({ single = true } = {}) {
  const disk = fakeDisk();
  const doc = fakeDoc();
  const downloads = [];
  const ui = {
    notices: [],
    nameAnswers: [],
    conflictAnswers: [],
    async askName() { return this.nameAnswers.shift() ?? null; },
    async askConflict(fileName) { this.conflictFor = fileName; return this.conflictAnswers.shift() ?? null; },
    notice(text) { this.notices.push(text); }
  };
  const fallbackStore = {
    mode: 'limited',
    async pickFile() { return null; },
    async download(fileName, blob) { downloads.push({ fileName, text: await blob.text() }); }
  };
  const files = new FileService({
    doc,
    singleFileStore: single ? new SingleFileStore(disk.win) : null,
    fallbackStore,
    ui
  });
  return { disk, doc, ui, files, downloads };
}

const saveCalls = (disk) => disk.calls.filter((c) => c.type === 'save');

describe('FileService, single-file mode', () => {
  let t;
  beforeEach(() => { t = setup(); });

  it('saves a new process through the save dialog with the suggested name', async () => {
    t.doc.name = 'Invoice approval';
    expect(await t.files.save()).toBe(SAVED);
    expect(saveCalls(t.disk)).toEqual([expect.objectContaining({ suggestedName: 'Invoice approval.bpmn', startIn: null })]);
    expect(t.disk.files.get('Invoice approval.bpmn').text).toBe('<xml v="0"/>');
    expect(t.doc.file).toMatchObject({ fileName: 'Invoice approval.bpmn', writable: true });
  });

  it('writes straight into a file saved in this session', async () => {
    await t.files.save();
    t.doc.edit();
    expect(await t.files.save()).toBe(SAVED);
    expect(saveCalls(t.disk)).toHaveLength(1);
    expect(t.disk.files.get('New process.bpmn').text).toBe('<xml v="1"/>');
  });

  it('saves an opened file through the save dialog on that file once, then directly', async () => {
    t.disk.put('Invoice.bpmn', '<old/>');
    t.disk.answers.open.push('Invoice.bpmn');
    t.doc.open(await t.files.pickFile());
    t.doc.edit();

    expect(await t.files.save()).toBe(SAVED);
    expect(saveCalls(t.disk)).toEqual([expect.objectContaining({ suggestedName: 'Invoice.bpmn', startIn: 'Invoice.bpmn' })]);
    expect(t.ui.notices[0]).toMatch(/confirm Replace/);
    expect(t.disk.files.get('Invoice.bpmn').text).toBe('<xml v="1"/>');
    expect(t.doc.file.writable).toBe(true);

    t.doc.edit();
    expect(await t.files.save()).toBe(SAVED);
    expect(saveCalls(t.disk)).toHaveLength(1);
    expect(t.disk.files.get('Invoice.bpmn').text).toBe('<xml v="2"/>');
  });

  it('takes the name chosen in the save dialog as the document file', async () => {
    t.disk.put('Invoice.bpmn', '<old/>');
    t.disk.answers.open.push('Invoice.bpmn');
    t.doc.open(await t.files.pickFile());
    t.disk.answers.save.push('Invoice v2.bpmn');
    await t.files.save();
    expect(t.doc.fileName).toBe('Invoice v2.bpmn');
    expect(t.disk.files.get('Invoice.bpmn').text).toBe('<old/>');
  });

  it('changes nothing when the save dialog is cancelled', async () => {
    t.disk.answers.save.push('cancel');
    expect(await t.files.save()).toBe(CANCELLED);
    expect(t.doc.saved).toHaveLength(0);
    expect(t.disk.files.size).toBe(0);
  });

  it('returns null when the open dialog is cancelled', async () => {
    expect(await t.files.pickFile()).toBeNull();
  });

  describe('conflict check', () => {
    beforeEach(async () => {
      await t.files.save(); // New process.bpmn, writable
      t.disk.touch('New process.bpmn');
      t.doc.edit();
    });

    it('asks, and overwrites when told to', async () => {
      t.ui.conflictAnswers.push('overwrite');
      expect(await t.files.save()).toBe(SAVED);
      expect(t.ui.conflictFor).toBe('New process.bpmn');
      expect(t.disk.files.get('New process.bpmn').text).toBe('<xml v="1"/>');
    });

    it('saves a copy through the save dialog', async () => {
      t.ui.conflictAnswers.push('copy');
      t.disk.answers.save.push('New process copy.bpmn');
      expect(await t.files.save()).toBe(SAVED);
      expect(t.disk.files.get('New process copy.bpmn').text).toBe('<xml v="1"/>');
      expect(t.doc.fileName).toBe('New process copy.bpmn');
    });

    it('writes nothing on cancel', async () => {
      const before = t.disk.files.get('New process.bpmn').text;
      expect(await t.files.save()).toBe(CANCELLED);
      expect(t.disk.files.get('New process.bpmn').text).toBe(before);
    });
  });

  it('offers Save as when the file was deleted since it was opened', async () => {
    await t.files.save();
    t.disk.files.delete('New process.bpmn');
    t.disk.answers.save.push('Recovered.bpmn');
    expect(await t.files.save()).toBe(SAVED);
    expect(t.ui.notices.some((n) => /moved or deleted/.test(n))).toBe(true);
    expect(t.disk.files.get('Recovered.bpmn')).toBeDefined();
  });

  it('save as starts next to the current file', async () => {
    t.disk.put('Invoice.bpmn', '<old/>');
    t.disk.answers.open.push('Invoice.bpmn');
    t.doc.open(await t.files.pickFile());
    t.disk.answers.save.push('Other.bpmn');
    expect(await t.files.saveAs()).toBe(SAVED);
    expect(saveCalls(t.disk)[0]).toMatchObject({ suggestedName: 'Invoice.bpmn', startIn: 'Invoice.bpmn' });
    expect(t.doc.fileName).toBe('Other.bpmn');
  });

  it('exports a PNG through the save dialog, next to the file', async () => {
    await t.files.save();
    const r = await t.files.exportPng(new Blob(['png']));
    expect(r).toEqual({ result: SAVED, fileName: 'New process.png' });
    expect(saveCalls(t.disk)[1]).toMatchObject({ suggestedName: 'New process.png', startIn: 'New process.bpmn' });
    expect(saveCalls(t.disk)[1].types[0].accept).toEqual({ 'image/png': ['.png'] });
    expect(t.disk.files.get('New process.png').text).toBe('png');
  });

  it('switches to limited mode when the dialogs are blocked, and saves by download', async () => {
    t.disk.answers.save.push(err('SecurityError'));
    t.ui.nameAnswers.push('Invoice');
    let switched = 0;
    t.files.addEventListener('modechange', () => switched++);
    expect(await t.files.save()).toBe(SAVED);
    expect(t.files.mode).toBe('limited');
    expect(switched).toBe(1);
    expect(t.downloads).toEqual([{ fileName: 'Invoice.bpmn', text: '<xml v="0"/>' }]);
    expect(t.ui.notices.some((n) => /limited mode/.test(n))).toBe(true);
  });

  it('records the undo position taken when the XML was made', async () => {
    t.doc.edit();
    await t.files.save();
    expect(t.doc.saved[0].pos).toBe(1);
  });
});

describe('FileService, limited mode', () => {
  let t;
  beforeEach(() => { t = setup({ single: false }); });

  it('asks for a name the first time, then downloads under it', async () => {
    t.ui.nameAnswers.push('Invoice approval');
    expect(await t.files.save()).toBe(SAVED);
    t.doc.edit();
    expect(await t.files.save()).toBe(SAVED);
    expect(t.downloads.map((d) => d.fileName)).toEqual(['Invoice approval.bpmn', 'Invoice approval.bpmn']);
  });

  it('does nothing when the name is cancelled', async () => {
    expect(await t.files.save()).toBe(CANCELLED);
    expect(t.downloads).toHaveLength(0);
  });

  it('downloads the PNG', async () => {
    const r = await t.files.exportPng(new Blob(['png']));
    expect(r.fileName).toBe('New process.png');
    expect(t.downloads[0].fileName).toBe('New process.png');
  });
});
