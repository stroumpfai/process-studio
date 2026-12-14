// Limited mode (design.md §9.1): open with the classic file picker, save by downloading.
// Used where the open and save dialogs of the File System Access API are missing or blocked.

export class FallbackStore {
  constructor(fileInput) {
    this.mode = 'limited';
    this.input = fileInput;
  }

  /** Lets the user pick a file. Resolves { name, text, handle: null, lastModified }, or null if cancelled. */
  pickFile() {
    return new Promise((resolve, reject) => {
      const input = this.input;
      const done = () => {
        input.removeEventListener('change', onChange);
        input.removeEventListener('cancel', onCancel);
      };
      const onChange = async () => {
        done();
        const file = input.files && input.files[0];
        input.value = '';
        if (!file) return resolve(null);
        try {
          resolve({ name: file.name, text: await file.text(), handle: null, lastModified: file.lastModified });
        } catch (e) {
          reject(e);
        }
      };
      const onCancel = () => {
        done();
        resolve(null);
      };
      input.addEventListener('change', onChange);
      input.addEventListener('cancel', onCancel);
      input.click();
    });
  }

  /** Saves by downloading. The browser may rename it ("name (1).bpmn") if the file exists. */
  async download(fileName, blob) {
    downloadBlob(fileName, blob);
  }
}

export function downloadBlob(fileName, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
