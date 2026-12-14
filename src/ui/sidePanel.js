// Closable side panel with Properties and Levels tabs (design.md §8.3).
// Phase 1: Properties shows the selected element and lets you rename it;
// the automation level control and notes are added in phases 2 and 3.

import { LEVELS, bandOf } from '../automation/levels.js';
import { loadPrefs, savePrefs } from './prefs.js';

const $ = (id) => document.getElementById(id);

export function setupSidePanel(modeler) {
  const panel = $('side-panel');
  const toggle = $('panel-toggle');
  const tabs = { properties: $('tab-properties'), levels: $('tab-levels') };
  const panes = { properties: $('pane-properties'), levels: $('pane-levels') };

  const prefs = loadPrefs();
  let open = prefs.panelOpen !== false;
  let tab = prefs.panelTab === 'levels' ? 'levels' : 'properties';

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
    open = value;
    apply();
  };
  const showTab = (name) => {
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
  $('side-panel').querySelector('[role=tablist]').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    showTab(tab === 'properties' ? 'levels' : 'properties');
    tabs[tab].focus();
  });

  renderLevels(panes.levels);
  const properties = setupProperties(modeler, panes.properties);

  apply();
  return { setOpen, showTab, get open() { return open; }, refresh: properties.render };
}

function setupProperties(modeler, pane) {
  const eventBus = modeler.get('eventBus');
  const selection = modeler.get('selection');
  const modeling = modeler.get('modeling');

  const render = () => {
    const selected = selection.get();
    pane.textContent = '';

    if (selected.length === 0) {
      pane.append(
        heading('Nothing selected'),
        para('Select a task, event or gateway on the canvas to see its properties.', 'muted')
      );
      return;
    }
    if (selected.length > 1) {
      pane.append(heading(`${selected.length} elements selected`), para('Select one element to see its properties.', 'muted'));
      return;
    }

    const element = selected[0];
    const bo = element.businessObject;
    pane.append(heading(friendlyType(bo.$type)));

    if (hasName(bo)) {
      const id = 'prop-name';
      const label = document.createElement('label');
      label.htmlFor = id;
      label.className = 'field-label';
      label.textContent = 'Name';
      const input = document.createElement('textarea');
      input.id = id;
      input.className = 'field';
      input.rows = 2;
      input.value = bo.name || '';
      input.addEventListener('change', () => {
        const value = input.value.trim();
        if (value !== (bo.name || '')) modeling.updateProperties(element, { name: value || undefined });
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          input.blur();
        }
      });
      pane.append(label, input);
    }

    const meta = document.createElement('dl');
    meta.className = 'meta';
    meta.append(dt('ID'), dd(bo.id));
    pane.append(meta);
  };

  eventBus.on(['selection.changed', 'import.done'], render);
  eventBus.on('elements.changed', ({ elements }) => {
    const selected = selection.get();
    if (selected.length === 1 && elements.some((e) => e.id === selected[0].id)) {
      // Do not rebuild while the user is typing in the name field.
      if (!pane.contains(document.activeElement)) render();
    }
  });
  render();
  return { render };
}

function renderLevels(pane) {
  pane.textContent = '';
  pane.append(
    para('Levels of automation of decision and action selection (Parasuraman, Sheridan & Wickens, 2000). "The computer" is read as "the AI".', 'muted small')
  );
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
  pane.append(list);
}

function hasName(bo) {
  return !bo.$instanceOf('bpmn:Process') && !bo.$instanceOf('bpmn:Collaboration') &&
    !bo.$instanceOf('bpmn:TextAnnotation') && 'name' in bo.$descriptor.propertiesByName;
}

export function friendlyType(type) {
  const words = String(type).replace(/^bpmn:/, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(' ');
  return words.map((w, i) => (i === 0 ? w : w.toLowerCase())).join(' ');
}

const heading = (text) => Object.assign(document.createElement('h3'), { className: 'pane-title', textContent: text });
const para = (text, cls = '') => Object.assign(document.createElement('p'), { className: cls, textContent: text });
const dt = (text) => Object.assign(document.createElement('dt'), { textContent: text });
const dd = (text) => Object.assign(document.createElement('dd'), { textContent: text });
