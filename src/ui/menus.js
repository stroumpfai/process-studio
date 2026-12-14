// Drop-down menus of the top bar.

/** Wires a menu button and its menu. onAction(action) is called with the item's data-action. */
export function setupMenu(button, menu, onAction) {
  const items = () => [...menu.querySelectorAll('[role=menuitem]:not([disabled])')];

  const open = () => {
    closeAllMenus();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    items()[0]?.focus();
  };
  const close = (focusButton) => {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focusButton) button.focus();
  };
  menu._close = close;

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.hidden) open();
    else close(false);
  });

  menu.addEventListener('click', (e) => {
    const item = e.target.closest('[role=menuitem]');
    if (!item || item.disabled) return;
    e.stopPropagation();
    close(false);
    onAction(item.dataset.action);
  });

  menu.addEventListener('keydown', (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  });
}

export function closeAllMenus() {
  for (const m of document.querySelectorAll('.menu')) m._close?.(false);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu')) closeAllMenus();
});
