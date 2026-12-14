import BpmnModeler from 'bpmn-js/lib/Modeler';

import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';

/**
 * Creates the editor. Phase 1: standard bpmn-js. The automation, notes and lane modules
 * (design.md §6–§7) are added here in phases 2 and 3.
 */
export function createModeler(container) {
  return new BpmnModeler({
    container,
    additionalModules: [],
    moddleExtensions: {}
  });
}
