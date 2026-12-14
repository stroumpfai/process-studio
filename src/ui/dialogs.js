// Modal dialogs on the single <dialog> element of index.html.

const $ = (id) => document.getElementById(id);

let queue = Promise.resolve();

/**
 * Shows a dialog. buttons: [{ label, value, primary?, danger? }].
 * Resolves the value of the button pressed, or null on Escape.
 * With input: { label, value } it resolves { button, text }.
 */
export function showDialog({ title, text, html, buttons, input }) {
  const run = () => new Promise((resolve) => {
    const dialog = $('dialog');
    $('dialog-title').textContent = title;
    const body = $('dialog-text');
    body.textContent = '';
    if (html) body.append(html);
    else if (text) {
      for (const para of String(text).split('\n\n')) {
        const p = document.createElement('p');
        p.textContent = para;
        body.append(p);
      }
    }

    const field = $('dialog-field');
    const inputEl = $('dialog-input');
    field.hidden = !input;
    if (input) {
      $('dialog-input-label').textContent = input.label;
      inputEl.value = input.value ?? '';
    }

    const row = $('dialog-buttons');
    row.textContent = '';
    let result = null;
    let primary = null;
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.type = b.primary ? 'submit' : 'button';
      btn.className = 'button' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        result = b.value;
        dialog.close();
      });
      if (b.primary) primary = b;
      row.append(btn);
    }

    const form = dialog.querySelector('form');
    const onSubmit = (e) => {
      e.preventDefault();
      if (primary) {
        result = primary.value;
        dialog.close();
      }
    };
    form.addEventListener('submit', onSubmit);

    dialog.addEventListener('close', () => {
      form.removeEventListener('submit', onSubmit);
      if (input) resolve(result === null ? null : { button: result, text: inputEl.value });
      else resolve(result);
    }, { once: true });

    dialog.showModal();
    if (input) {
      inputEl.focus();
      inputEl.select();
    } else {
      (row.querySelector('.primary') || row.querySelector('button'))?.focus();
    }
  });
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

export const isDialogOpen = () => $('dialog').open;

export function showError(title, err) {
  const message = err && err.message ? err.message : String(err);
  return showDialog({ title, text: message, buttons: [{ label: 'OK', value: true, primary: true }] });
}

/** Asks for a name. Resolves the trimmed text, or null if cancelled or empty. */
export async function askName({ title, label, value, okLabel = 'OK', text }) {
  const r = await showDialog({
    title,
    text,
    input: { label, value },
    buttons: [
      { label: 'Cancel', value: false },
      { label: okLabel, value: true, primary: true }
    ]
  });
  if (!r || !r.button) return null;
  const name = r.text.trim();
  return name || null;
}

/** For unsaved changes. Resolves 'save', 'discard' or null (cancel). */
export function askUnsaved(fileName) {
  return showDialog({
    title: 'Unsaved changes',
    text: `${fileName} has changes that are not saved.`,
    buttons: [
      { label: 'Cancel', value: null },
      { label: 'Discard changes', value: 'discard', danger: true },
      { label: 'Save', value: 'save', primary: true }
    ]
  });
}
