// Short notices over the canvas (bottom left). Errors that need an answer use dialogs instead.

export function showNotice(text, { kind = 'info', timeout = 5000 } = {}) {
  const host = document.getElementById('notices');
  const el = document.createElement('div');
  el.className = `notice notice-${kind}`;
  el.textContent = text;
  const close = document.createElement('button');
  close.className = 'notice-close';
  close.setAttribute('aria-label', 'Dismiss');
  close.textContent = '×';
  close.addEventListener('click', () => el.remove());
  el.append(close);
  host.append(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
  return el;
}
