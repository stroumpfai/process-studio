// The Properties tab (design.md §8.3): what is selected, its level, its notes.

import { is, getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';
import { LEVELS, bandOf } from '../automation/levels.js';
import { canHaveLevel, getLevel, isAiLane, laneOf, isGeneratedAnnotation } from '../automation/model.js';

const NOTES_HELP = 'Saved in the file as BPMN documentation, so other BPMN tools show it too.';

export function friendlyType(type) {
  const words = String(type).replace(/^bpmn:/, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(' ');
  return words.map((w, i) => (i === 0 ? w : w.toLowerCase())).join(' ');
}

const h = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
};

export function setupProperties(modeler, pane, { getFileName = () => '', onPendingChange = () => {} } = {}) {
  const eventBus = modeler.get('eventBus');
  const selection = modeler.get('selection');
  const modeling = modeler.get('modeling');
  const automation = modeler.get('automationService');
  const notes = modeler.get('notesService');
  const elementRegistry = modeler.get('elementRegistry');
  const lanes = modeler.get('aiLaneService');
  const popupMenu = modeler.get('popupMenu');

  let pending = false;
  let notesField = null;

  const setPending = (value) => {
    if (pending === value) return;
    pending = value;
    onPendingChange(pending);
  };

  /** Commits a field being edited (notes or name): before save, export, open, close (§6.8). */
  const flush = () => {
    const active = document.activeElement;
    if (active && pane.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName)) active.blur();
  };

  // ---------- fields ----------

  function nameField(element, label = 'Name') {
    const bo = getBusinessObject(element);
    const id = 'prop-name';
    const input = h('textarea', { id, className: 'field', rows: 2, value: bo.name || '' });
    input.addEventListener('change', () => {
      const value = input.value.trim();
      if (value !== (bo.name || '')) modeling.updateLabel(element, value || null);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        input.blur();
      }
    });
    return [h('label', { htmlFor: id, className: 'field-label', textContent: label }), input];
  }

  function notesSection(element, placeholder) {
    const id = 'prop-notes';
    const field = h('textarea', { id, className: 'field notes-field', rows: 5, placeholder, value: notes.getNotes(element) });
    field.addEventListener('input', () => setPending(field.value.replace(/\s+$/, '') !== notes.getNotes(element)));
    field.addEventListener('change', () => {
      setPending(false);
      notes.setNotes(element, field.value);
    });
    field.addEventListener('blur', () => setPending(false));
    notesField = field;
    return h('section', { className: 'prop-section' },
      h('label', { htmlFor: id, className: 'field-label', textContent: 'Notes' }),
      field,
      h('p', { className: 'muted small help', textContent: NOTES_HELP }));
  }

  function levelSection(elements) {
    const levels = elements.map(getLevel);
    const same = levels.every((l) => l === levels[0]);
    const current = same ? levels[0] : undefined;
    const section = h('section', { className: 'prop-section', id: 'level-section' });
    section.append(h('div', { className: 'field-label', id: 'level-label', textContent: 'Automation level' }));

    const scale = h('div', { className: 'level-scale', role: 'group' });
    scale.setAttribute('aria-labelledby', 'level-label');
    for (const l of LEVELS) {
      const band = bandOf(l.level);
      const pressed = current === l.level;
      const btn = h('button', { type: 'button', className: 'level-btn' + (pressed ? ' pressed' : ''), textContent: String(l.level) });
      btn.dataset.level = String(l.level);
      btn.setAttribute('aria-pressed', String(pressed));
      btn.setAttribute('aria-label', `Level ${l.level}: ${l.label}`);
      btn.title = `L${l.level}: ${l.label}`;
      btn.style.setProperty('--band', band.fill);
      btn.style.setProperty('--band-text', band.text);
      btn.style.setProperty('--tint', band.tint);
      btn.style.setProperty('--tint-border', band.tintBorder);
      btn.style.setProperty('--tint-text', band.tintText);
      btn.addEventListener('click', () => automation.setLevel(elements, l.level));
      scale.append(btn);
    }
    section.append(scale, h('div', { className: 'scale-ends muted small' }, h('span', { textContent: 'Human does it' }), h('span', { textContent: 'AI does it' })));

    if (current !== undefined) {
      const band = bandOf(current);
      const info = LEVELS[current - 1];
      const box = h('div', { className: 'level-meaning' },
        h('div', { className: 'strong', textContent: `L${current} · ${info.label}` }),
        h('div', { className: 'small', textContent: `${band.name}. ${info.meaning}` }));
      box.style.background = band.tint;
      box.style.borderColor = band.tintBorder;
      box.style.color = band.tintText;
      const clear = h('button', { type: 'button', className: 'link-button', id: 'level-clear', textContent: 'Clear level' });
      clear.addEventListener('click', () => automation.setLevel(elements, null));
      section.append(box, clear);
    } else if (!same) {
      section.append(h('p', { className: 'muted small', textContent: 'The selected steps have different levels. Choose one to set it on all.' }));
    } else {
      const inAi = elements.some((e) => automation.isInAiLane(e));
      section.append(h('p', { className: 'muted small', id: 'level-none',
        textContent: inAi ? 'No level set. Steps in an AI lane usually have one.' : 'No level set.' }));
    }

    if (elements.length === 1) {
      const element = elements[0];
      const on = automation.hasAnnotation(element);
      const id = 'prop-annotation';
      const box = h('input', { type: 'checkbox', id, checked: on, disabled: current === undefined });
      box.addEventListener('change', () => automation.setAnnotation(element, box.checked));
      const def = automation.isInAiLane(element) ? 'off by default in an AI lane' : 'on by default in a person\'s lane';
      section.append(h('div', { className: 'check-row' },
        box, h('label', { htmlFor: id, textContent: 'Show as annotation' })),
      h('p', { className: 'muted small help', textContent: `Writes the level as a text annotation that every BPMN tool shows (${def}).` }));
    }
    return section;
  }

  function laneSection(lane) {
    const section = h('section', { className: 'prop-section' });
    const id = 'prop-ai-lane';
    const box = h('input', { type: 'checkbox', id, checked: isAiLane(lane) });
    box.addEventListener('change', () => lanes.setAiLane(lane, box.checked));
    section.append(h('div', { className: 'check-row first' }, box, h('label', { htmlFor: id }, 'AI lane ', h('span', { className: 'ai-tag', textContent: 'AI' }))),
      h('p', { className: 'muted small help', textContent: 'For the steps an AI agent does itself. The lane is tinted, in other BPMN tools too.' }));
    const row = h('div', { className: 'button-row' });
    for (const [direction, label] of [['up', 'Move up'], ['down', 'Move down']]) {
      const btn = h('button', { type: 'button', className: 'button small-button', id: 'lane-' + direction, textContent: label,
        disabled: !lanes.canMove(lane, direction) });
      btn.addEventListener('click', () => lanes.move(lane, direction));
      row.append(btn);
    }
    section.append(row);
    return section;
  }

  function laneLine(element) {
    const lane = laneOf(element, elementRegistry);
    if (!lane) return null;
    const line = h('div', { className: 'muted small', textContent: `In lane ${lane.businessObject.name || '(unnamed)'}` });
    if (isAiLane(lane)) line.append(' ', h('span', { className: 'ai-tag', textContent: 'AI' }));
    return line;
  }

  // ---------- views ----------

  function renderNothing() {
    const target = notes.processNotesTarget();
    const counts = automation.counts();
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    pane.append(h('h3', { className: 'pane-title', textContent: 'Process' }));
    if (is(target, 'bpmn:Participant')) pane.append(...nameField(target, 'Process name'));
    pane.append(
      h('dl', { className: 'meta' }, h('dt', { textContent: 'File' }), h('dd', { textContent: getFileName() })),
      h('p', { className: 'muted small', textContent: `${plural(counts.pools, 'pool')}, ${plural(counts.lanes, 'lane')}, ${plural(counts.steps, 'step')}.` }),
      target.businessObject ? notesSection(target, 'What this process is for, its scope, owner, open points…') : '',
      h('p', { className: 'muted small hint', textContent: 'Select a step to set its automation level (or press 1–9, and 0 for 10), or a lane to mark it as an AI lane. Close this panel with × to give the diagram more room.' })
    );
  }

  function renderOne(element) {
    const bo = getBusinessObject(element);
    if (canHaveLevel(element)) {
      pane.append(h('h3', { className: 'pane-title', textContent: bo.name || friendlyType(bo.$type) }),
        h('div', { className: 'muted small', textContent: friendlyType(bo.$type) }), laneLine(element));
      const change = h('button', { type: 'button', className: 'link-button', id: 'change-type', textContent: 'Change type…' });
      change.addEventListener('click', () => {
        const r = change.getBoundingClientRect();
        popupMenu.open(element, 'bpmn-replace', { x: r.left, y: r.bottom + 4 }, { title: 'Change element', search: true });
      });
      pane.append(change, ...nameField(element), levelSection([element]),
        notesSection(element, 'What happens in this step: rules, systems, people involved…'));
      return;
    }
    if (is(element, 'bpmn:Lane')) {
      const steps = (bo.flowNodeRef || []).filter((n) => n.$instanceOf('bpmn:Activity')).length;
      pane.append(h('h3', { className: 'pane-title', textContent: bo.name || 'Lane' }),
        h('div', { className: 'muted small', textContent: `Lane · ${steps} step${steps === 1 ? '' : 's'}` }));
      pane.append(...nameField(element), laneSection(element),
        h('p', { className: 'muted small hint', textContent: 'The automation level belongs to each step, not to the lane.' }),
        notesSection(element, 'Who or what this lane stands for…'));
      return;
    }
    if (is(element, 'bpmn:Participant')) {
      pane.append(h('h3', { className: 'pane-title', textContent: bo.name || 'Pool' }),
        h('div', { className: 'muted small', textContent: 'Pool' }), ...nameField(element));
      const add = h('button', { type: 'button', className: 'button small-button', id: 'pool-add-lane', textContent: 'Add lane' });
      add.addEventListener('click', () => modeling.addLane(element, 'bottom'));
      pane.append(h('div', { className: 'button-row' }, add), notesSection(element, 'Who this pool stands for…'));
      return;
    }
    if (is(element, 'bpmn:TextAnnotation')) {
      pane.append(h('h3', { className: 'pane-title', textContent: 'Text annotation' }),
        h('p', { className: 'muted small', textContent: isGeneratedAnnotation(element)
          ? 'Written from the step\'s automation level. Edit its text and it becomes yours: the level no longer updates it.'
          : 'Double-click the annotation on the canvas to edit its text.' }),
        notesSection(element, 'Notes…'));
      return;
    }
    const gateway = is(element, 'bpmn:Gateway');
    pane.append(h('h3', { className: 'pane-title', textContent: bo.name || friendlyType(bo.$type) }),
      h('div', { className: 'muted small', textContent: friendlyType(bo.$type) }));
    if ('name' in bo.$descriptor.propertiesByName) pane.append(...nameField(element));
    if (gateway) pane.append(h('p', { className: 'hint-box small', id: 'gateway-hint', textContent: 'Gateways have no level: set it on the step that makes the decision.' }));
    pane.append(notesSection(element, gateway ? 'What is decided here, and on what basis…' : 'Notes…'));
  }

  function renderMany(selected) {
    pane.append(h('h3', { className: 'pane-title', textContent: `${selected.length} elements selected` }));
    if (selected.every(canHaveLevel)) pane.append(levelSection(selected));
    else pane.append(h('p', { className: 'muted small', textContent: 'Select only steps to set their level together, or one element to see its properties.' }));
  }

  const render = () => {
    notesField = null;
    setPending(false);
    pane.textContent = '';
    const selected = selection.get().filter((e) => e.type !== 'label');
    if (selected.length === 0) renderNothing();
    else if (selected.length === 1) renderOne(selected[0]);
    else renderMany(selected);
  };

  // A field being typed in is never rebuilt under the user's hands.
  const typing = () => {
    const a = document.activeElement;
    return a && pane.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox';
  };

  eventBus.on('selection.changed', () => {
    flush();
    render();
  });
  eventBus.on('import.done', render);
  eventBus.on('elements.changed', () => {
    if (!typing()) render();
  });
  render();

  return {
    render,
    /** Renders again unless the user is typing in the panel. */
    refresh: () => { if (!typing()) render(); },
    flush,
    get pending() { return pending; },
    focusNotes: () => notesField && notesField.focus()
  };
}
