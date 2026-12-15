import BpmnModeler from 'bpmn-js/lib/Modeler';

import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';

import automationDescriptor from './automation/automation.json';
import automationModule from './automation/index.js';
import notesModule from './notes/index.js';
import { renderModule } from './render/StudioRenderer.js';

/**
 * Creates the editor with the automation, notes and rendering modules (design.md §6).
 * Lanes and the reduced palette join in phase 3.
 */
export function createModeler(container) {
  return new BpmnModeler({
    container,
    additionalModules: [automationModule, notesModule, renderModule],
    moddleExtensions: { auto: automationDescriptor }
  });
}
