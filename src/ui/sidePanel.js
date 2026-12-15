// Closable side panel with Properties and Levels tabs (design.md §8.2–§8.4).

import { LEVELS, bandOf } from '../automation/levels.js';
import { loadPrefs, savePrefs } from './prefs.js';
import { setupProperties } from './properties.js';

const $ = (id) => document.getElementById(id);

/**
 * options: { getFileName(), onPendingChange(pending) }
 * Returns { setOpen, showTab, open, flush(), pending, refresh() }.
 */
export function setupSidePanel(modeler, options = {}) {
  const panel = $('side-panel');
  const toggle = $('panel-toggle');
  const tabs = { properties: $('tab-properties'), levels: $('tab-levels') };
  const panes = { properties: $('pane-properties'), levels: $('pane-levels') };

  const prefs = loadPrefs();
  let open = prefs.panelOpen !== false;
  let tab = prefs.panelTab === 'levels' ? 'levels' : 'properties';

  const properties = setupProperties(modeler, panes.properties, options);

  const apply = () => {
    panel.hidden = !open;
    toggle.setAttribute('aria-pressed', String(open));
    for (const k of Object.keys(tabs)) {
      tabs[k].setAttribute('aria-selected', String(k === tab));
      tabs[k].tabIndex = k === tab ? 0 : -1;
      panes[k].hidden = k !== tab;
    }
    savePrefs({ panelOpen: open, panelTab: tab });
    // The canvas changes size: let diagram-js measure again.
    modeler.get('canvas').resized();
  };

  const setOpen = (value) => {
    if (!value) properties.flush();
    open = value;
    apply();
  };
  const showTab = (name) => {
    if (name !== 'properties') properties.flush();
    tab = name;
    open = true;
    apply();
  };

  toggle.addEventListener('click', () => setOpen(!open));
  $('panel-close').addEventListener('click', () => {
    setOpen(false);
    toggle.focus();
  });
  tabs.properties.addEventListener('click', () => showTab('properties'));
  tabs.levels.addEventListener('click', () => showTab('levels'));
  panel.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    showTab(tab === 'properties' ? 'levels' : 'properties');
    tabs[tab].focus();
  });

  // Context pad "Notes": open the panel on Properties and focus the notes field (§6.8).
  modeler.get('eventBus').on('studio.notes.open', ({ element }) => {
    const selection = modeler.get('selection');
    if (selection.get().length !== 1 || selection.get()[0] !== element) selection.select(element);
    showTab('properties');
    properties.focusNotes();
  });

  renderLevels(panes.levels);
  apply();

  return {
    setOpen,
    showTab,
    get open() { return open; },
    get pending() { return properties.pending; },
    flush: () => properties.flush(),
    refresh: () => properties.refresh()
  };
}

function renderLevels(pane) {
  pane.textContent = '';
  const intro = document.createElement('p');
  intro.className = 'muted small';
  intro.textContent = 'Levels of automation of decision and action selection (Parasuraman, Sheridan & Wickens, 2000). "The computer" is read as "the AI". The level belongs to a step, not to a lane.';
  const list = document.createElement('ol');
  list.className = 'level-list';
  for (const l of LEVELS) {
    const band = bandOf(l.level);
    const li = document.createElement('li');
    const chip = document.createElement('span');
    chip.className = 'level-chip';
    chip.style.background = band.fill;
    chip.style.color = band.text;
    chip.textContent = `L${l.level}`;
    const body = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'strong';
    title.textContent = l.label;
    const meaning = document.createElement('div');
    meaning.className = 'muted small';
    meaning.textContent = `${band.name}. ${l.meaning}`;
    body.append(title, meaning);
    li.append(chip, body);
    list.append(li);
  }
  pane.append(intro, list);
}
