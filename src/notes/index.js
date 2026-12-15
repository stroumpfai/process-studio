// Notes on any element, stored as the first bpmn:documentation (design.md §5.3, §6.8).

import { is, getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';
import { getNotes } from '../automation/model.js';

export class NotesService {
  static $inject = ['modeling', 'bpmnFactory', 'canvas', 'elementRegistry'];

  constructor(modeling, bpmnFactory, canvas, elementRegistry) {
    this.modeling = modeling;
    this.bpmnFactory = bpmnFactory;
    this.canvas = canvas;
    this.elementRegistry = elementRegistry;
  }

  getNotes(element) {
    return getNotes(element);
  }

  /** One undoable command. Empty text removes the first documentation; others are kept. */
  setNotes(element, text) {
    const value = String(text ?? '').replace(/\s+$/, '');
    if (value === this.getNotes(element)) return;
    const docs = [...(getBusinessObject(element).get('documentation') || [])];
    if (value) {
      const doc = this.bpmnFactory.create('bpmn:Documentation', { text: value });
      if (docs.length) docs[0] = doc;
      else docs.push(doc);
    } else {
      docs.shift();
    }
    this.modeling.updateProperties(element, { documentation: docs });
  }

  /** Where the process notes live: the main pool's participant, or the process (§5.3). */
  processNotesTarget() {
    const root = this.canvas.getRootElement();
    if (is(root, 'bpmn:Collaboration')) {
      const participants = this.elementRegistry.filter((e) => is(e, 'bpmn:Participant') && e.type !== 'label');
      const order = getBusinessObject(root).participants || [];
      participants.sort((a, b) => order.indexOf(a.businessObject) - order.indexOf(b.businessObject));
      return participants.find((p) => p.businessObject.processRef) || participants[0] || root;
    }
    return root;
  }
}

/** Shows the first 200 characters of the notes as the browser tooltip of the element. */
export class NotesTooltips {
  static $inject = ['eventBus', 'elementRegistry'];

  constructor(eventBus, elementRegistry) {
    const update = (element) => {
      if (!element || element.type === 'label') return;
      const gfx = elementRegistry.getGraphics(element);
      if (!gfx) return;
      const text = getNotes(element);
      let title = [...gfx.children].find((c) => c.tagName === 'title');
      if (!text) {
        if (title) title.remove();
        return;
      }
      if (!title) {
        title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        gfx.prepend(title);
      }
      title.textContent = text.length > 200 ? text.slice(0, 200) + '…' : text;
    };
    eventBus.on('import.done', () => elementRegistry.getAll().forEach(update));
    eventBus.on('elements.changed', ({ elements }) => elements.forEach(update));
    eventBus.on('shape.added', ({ element }) => update(element));
  }
}

export default {
  __init__: ['notesService', 'notesTooltips'],
  notesService: ['type', NotesService],
  notesTooltips: ['type', NotesTooltips]
};
