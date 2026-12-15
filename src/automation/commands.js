// Commands of the automation module (design.md §6.4). Each handler works in postExecute
// through `modeling`, so the whole change, annotation included, is one undo step.

import { annotationText, isValidLevel } from './levels.js';
import { canHaveLevel, getLevel, findGeneratedAnnotation, isInAiLane, laneOf } from './model.js';

const ANNOTATION_SIZE = { width: 170, height: 46 };

const inside = (r, box) => r.x >= box.x && r.y >= box.y && r.x + r.width <= box.x + box.width && r.y + r.height <= box.y + box.height;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where the annotation of a step goes (design.md §6.4). Spots, in order: above and to the
 * right, to the right, below and to the right. The first free spot (covering no other shape)
 * inside the step's lane, else the first free spot inside the pool, else to the right.
 */
export function annotationBounds(step, elementRegistry) {
  const { width, height } = ANNOTATION_SIZE;
  const lane = laneOf(step, elementRegistry);
  const pool = step.parent && step.parent.type === 'bpmn:Participant' ? step.parent : null;
  const left = step.x + step.width / 2 + 20;
  const candidates = [
    { x: left, y: step.y - height - 16 },
    { x: step.x + step.width + 30, y: step.y - 6 },
    { x: left, y: step.y + step.height + 16 }
  ].map((p) => ({ ...p, width, height }));

  const others = elementRegistry.filter((e) => e !== step && !e.waypoints && e.type !== 'label' && e.parent &&
    !['bpmn:Participant', 'bpmn:Lane'].includes(e.type) && e.width !== undefined);
  const free = (r) => !others.some((o) => overlaps(r, o));
  for (const box of [lane, pool, null]) {
    if (box === null && (lane || pool)) break;
    const r = candidates.find((c) => (!box || inside(c, box)) && free(c));
    if (r) return r;
  }
  return candidates[1];
}

/** Creates the generated annotation of a step and links it (design.md §6.4). */
export function createAnnotation(step, level, { modeling, elementFactory, bpmnFactory, elementRegistry }) {
  const bo = bpmnFactory.create('bpmn:TextAnnotation', { text: annotationText(level) });
  bo.set('auto:generated', true);
  const shape = elementFactory.createShape({ type: 'bpmn:TextAnnotation', businessObject: bo, ...ANNOTATION_SIZE });
  const r = annotationBounds(step, elementRegistry);
  const annotation = modeling.createShape(shape, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, step.parent);
  modeling.connect(step, annotation);
  return annotation;
}

export class SetLevelHandler {
  static $inject = ['modeling', 'elementFactory', 'bpmnFactory', 'elementRegistry'];

  constructor(modeling, elementFactory, bpmnFactory, elementRegistry) {
    this.deps = { modeling, elementFactory, bpmnFactory, elementRegistry };
    this.elementRegistry = elementRegistry;
  }

  preExecute(context) {
    const { level } = context;
    if (level !== null && !isValidLevel(level)) throw new Error(`Invalid automation level: ${level}`);
  }

  postExecute(context) {
    const { modeling } = this.deps;
    const { level } = context;
    for (const element of context.elements) {
      if (!canHaveLevel(element)) continue;
      const before = getLevel(element);
      const annotation = findGeneratedAnnotation(element);
      if (level === null) {
        if (element.businessObject.get('auto:level') === undefined) continue;
        modeling.updateProperties(element, { 'auto:level': undefined });
        if (annotation) modeling.removeShape(annotation);
        continue;
      }
      if (before === level) continue;
      modeling.updateProperties(element, { 'auto:level': level });
      if (annotation) {
        modeling.updateProperties(annotation, { text: annotationText(level) });
      } else if (before === undefined && !isInAiLane(element, this.elementRegistry)) {
        // The default applies only when the level is first set (design decision 12).
        createAnnotation(element, level, this.deps);
      }
    }
  }
}

export class SetAnnotationHandler {
  static $inject = ['modeling', 'elementFactory', 'bpmnFactory', 'elementRegistry'];

  constructor(modeling, elementFactory, bpmnFactory, elementRegistry) {
    this.deps = { modeling, elementFactory, bpmnFactory, elementRegistry };
  }

  postExecute({ element, on }) {
    const existing = findGeneratedAnnotation(element);
    const level = getLevel(element);
    if (on && !existing && level !== undefined) createAnnotation(element, level, this.deps);
    if (!on && existing) this.deps.modeling.removeShape(existing);
  }
}
