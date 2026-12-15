// API of the automation module for the context pad, popup menu, keys and side panel
// (design.md §6.4).

import { is } from 'bpmn-js/lib/util/ModelUtil';
import {
  canHaveLevel, getLevel, hasInvalidLevel, findGeneratedAnnotation, isInAiLane, laneOf, NAMESPACE, NAMESPACE_BASE
} from './model.js';
import { SetLevelHandler, SetAnnotationHandler } from './commands.js';

export default class AutomationService {
  static $inject = ['commandStack', 'elementRegistry', 'canvas'];

  constructor(commandStack, elementRegistry, canvas) {
    this.commandStack = commandStack;
    this.elementRegistry = elementRegistry;
    this.canvas = canvas;
    commandStack.registerHandler('automation.setLevel', SetLevelHandler);
    commandStack.registerHandler('automation.setAnnotation', SetAnnotationHandler);
  }

  canHaveLevel(element) {
    return canHaveLevel(element);
  }

  getLevel(element) {
    return getLevel(element);
  }

  /** Sets (1–10) or clears (null) the level of one or more activities: one undo step. */
  setLevel(elements, level) {
    const list = (Array.isArray(elements) ? elements : [elements]).filter(canHaveLevel);
    if (!list.length) return;
    this.commandStack.execute('automation.setLevel', { elements: list, level: level ?? null });
  }

  hasAnnotation(element) {
    return !!findGeneratedAnnotation(element);
  }

  setAnnotation(element, on) {
    if (this.hasAnnotation(element) === !!on) return;
    this.commandStack.execute('automation.setAnnotation', { element, on: !!on });
  }

  isInAiLane(element) {
    return isInAiLane(element, this.elementRegistry);
  }

  laneOf(element) {
    return laneOf(element, this.elementRegistry);
  }

  /**
   * After an import (design.md §5.4): how many steps have a level that is not 1–10, and
   * whether the file uses a newer automation namespace.
   */
  checkImport(definitions) {
    const invalid = this.elementRegistry.filter((e) => hasInvalidLevel(e)).length;
    const attrs = (definitions && definitions.$attrs) || {};
    const newerVersion = Object.entries(attrs).some(([k, v]) =>
      k.startsWith('xmlns:') && typeof v === 'string' && v.startsWith(NAMESPACE_BASE) && v !== NAMESPACE);
    return { invalid, newerVersion };
  }

  /** Activities of the diagram, for the side panel's process overview. */
  counts() {
    const all = this.elementRegistry.getAll().filter((e) => e.type !== 'label');
    const count = (t) => all.filter((e) => is(e, t)).length;
    const steps = all.filter(canHaveLevel);
    return {
      pools: count('bpmn:Participant'),
      lanes: count('bpmn:Lane'),
      steps: steps.length,
      levels: steps.filter((e) => getLevel(e) !== undefined).length
    };
  }
}
