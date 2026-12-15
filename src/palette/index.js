// Reduced palette (design.md §8.6): the default entries minus data object, data store and
// group, plus timer and message intermediate events, parallel gateway and text annotation.

const PRIORITY = 500; // after bpmn-js's own provider (1000), so its entries can be filtered

/** Palette entries, in this order. null = an entry kept from bpmn-js. */
export const PALETTE_ORDER = [
  'hand-tool', 'lasso-tool', 'space-tool', 'global-connect-tool', 'tool-separator',
  'create.start-event', 'create.intermediate-event', 'create.intermediate-timer-event',
  'create.intermediate-message-event', 'create.end-event',
  'create.exclusive-gateway', 'create.parallel-gateway',
  'create.task', 'create.subprocess-expanded',
  'create.participant-expanded', 'create.text-annotation'
];

export class StudioPaletteProvider {
  static $inject = ['palette', 'create', 'elementFactory', 'translate'];

  constructor(palette, create, elementFactory, translate) {
    this.create = create;
    this.elementFactory = elementFactory;
    this.translate = translate;
    palette.registerProvider(PRIORITY, this);
  }

  _createAction(group, className, title, attrs) {
    const start = (event) => this.create.start(event, this.elementFactory.createShape(attrs));
    return { group, className, title: this.translate(title), action: { dragstart: start, click: start } };
  }

  getPaletteEntries() {
    const added = {
      'create.intermediate-timer-event': this._createAction('event', 'bpmn-icon-intermediate-event-catch-timer',
        'Create timer intermediate event', { type: 'bpmn:IntermediateCatchEvent', eventDefinitionType: 'bpmn:TimerEventDefinition' }),
      'create.intermediate-message-event': this._createAction('event', 'bpmn-icon-intermediate-event-catch-message',
        'Create message intermediate event', { type: 'bpmn:IntermediateCatchEvent', eventDefinitionType: 'bpmn:MessageEventDefinition' }),
      'create.parallel-gateway': this._createAction('gateway', 'bpmn-icon-gateway-parallel',
        'Create parallel gateway', { type: 'bpmn:ParallelGateway' }),
      'create.text-annotation': this._createAction('artifact', 'bpmn-icon-text-annotation',
        'Create text annotation', { type: 'bpmn:TextAnnotation' })
    };
    return (entries) => {
      const result = {};
      for (const id of PALETTE_ORDER) {
        const entry = added[id] || entries[id];
        if (entry) result[id] = entry;
      }
      return result;
    };
  }
}

export default {
  __init__: ['studioPaletteProvider'],
  studioPaletteProvider: ['type', StudioPaletteProvider]
};
