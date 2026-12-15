// Canvas UI of the automation module (design.md §6.6): context pad entries, the level popup
// menu and the level keys. Notes get their context pad entry here too (§6.8): it asks the
// side panel to open through the event 'studio.notes.open'.

import { LEVELS, bandOf } from './levels.js';
import { canHaveLevel, getLevel } from './model.js';

const POPUP_ID = 'automation-level';

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A small badge image for the popup menu (data URL: allowed by the CSP). */
function badgeImage(level) {
  const band = bandOf(level);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="16"><rect width="30" height="16" rx="8" fill="${band.fill}"/>` +
    `<text x="15" y="12" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="${band.text}">L${level}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export class LevelPopupProvider {
  static $inject = ['popupMenu', 'automationService'];

  constructor(popupMenu, automationService) {
    this.automation = automationService;
    popupMenu.registerProvider(POPUP_ID, this);
  }

  getPopupMenuEntries(element) {
    const current = getLevel(element);
    const set = (level) => () => this.automation.setLevel(element, level);
    const entries = {
      'ps-level-none': {
        label: current === undefined ? 'Not set ✓' : 'Not set',
        className: 'ps-level-entry' + (current === undefined ? ' ps-current' : ''),
        action: set(null)
      }
    };
    for (const l of LEVELS) {
      entries['ps-level-' + l.level] = {
        label: `${l.label}${l.level === current ? ' ✓' : ''}`,
        imageUrl: badgeImage(l.level),
        className: 'ps-level-entry' + (l.level === current ? ' ps-current' : ''),
        action: set(l.level)
      };
    }
    return entries;
  }
}

export class StudioContextPad {
  static $inject = ['contextPad', 'popupMenu', 'eventBus'];

  constructor(contextPad, popupMenu, eventBus) {
    this.contextPad = contextPad;
    this.popupMenu = popupMenu;
    this.eventBus = eventBus;
    contextPad.registerProvider(this);
  }

  getContextPadEntries(element) {
    const entries = {};
    if (element.type === 'label') return entries;

    if (canHaveLevel(element)) {
      const level = getLevel(element);
      entries['ps-automation-level'] = {
        group: 'edit',
        html: `<div class="entry ps-pad-level" role="button">${level ? 'L' + level : 'L'}</div>`,
        title: level ? `Automation level: L${level} (change)` : 'Automation level',
        action: {
          click: (event, target) => {
            const pad = this.contextPad.getPad(target).html.getBoundingClientRect();
            this.popupMenu.open(target, POPUP_ID, { x: pad.left, y: pad.bottom + 5, cursor: { x: event.x, y: event.y } }, {
              title: 'Automation level',
              width: 330
            });
          }
        }
      };
    }

    entries['ps-notes'] = {
      group: 'edit',
      html: `<div class="entry ps-pad-notes" role="button">${escapeHtml('¶')}</div>`,
      title: 'Notes',
      action: { click: (event, target) => this.eventBus.fire('studio.notes.open', { element: target }) }
    };
    return entries;
  }
}

/** Keys 1–9 and 0 (= 10) set the level of the selected activities (design.md §6.6). */
export class LevelKeys {
  static $inject = ['keyboard', 'selection', 'directEditing', 'automationService'];

  constructor(keyboard, selection, directEditing, automationService) {
    keyboard.addListener(1500, ({ keyEvent }) => {
      if (keyEvent.ctrlKey || keyEvent.metaKey || keyEvent.altKey) return;
      if (!/^[0-9]$/.test(keyEvent.key) || directEditing.isActive()) return;
      const selected = selection.get();
      if (!selected.length || !selected.every(canHaveLevel)) return;
      automationService.setLevel(selected, keyEvent.key === '0' ? 10 : Number(keyEvent.key));
      return true;
    });
  }
}
