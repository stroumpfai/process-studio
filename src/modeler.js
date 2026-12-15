import BpmnModeler from 'bpmn-js/lib/Modeler';

import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';

import automationDescriptor from './automation/automation.json';
import automationModule from './automation/index.js';
import notesModule from './notes/index.js';
import { renderModule } from './render/StudioRenderer.js';
import lanesModule from './lanes/index.js';
import paletteModule from './palette/index.js';

/** Creates the editor with the automation, notes, rendering, lane and palette modules (design.md §6–§8). */
export function createModeler(container) {
  return new BpmnModeler({
    container,
    additionalModules: [automationModule, notesModule, renderModule, lanesModule, paletteModule],
    moddleExtensions: { auto: automationDescriptor }
  });
}
