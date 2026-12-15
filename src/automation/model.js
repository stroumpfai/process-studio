// Reading the automation data from diagram elements (design.md §5.1, §6.2, §6.4).
// Pure functions over bpmn-js shapes and business objects; no commands here.

import { is, getBusinessObject } from 'bpmn-js/lib/util/ModelUtil';
import { isValidLevel } from './levels.js';

export const NAMESPACE = 'urn:process-studio:automation:1.0';
export const NAMESPACE_BASE = 'urn:process-studio:automation:';

/** Only activities carry a level: not gateways, not events (design decision 27). */
export function canHaveLevel(element) {
  return !!element && element.type !== 'label' && is(element, 'bpmn:Activity');
}

/** The level 1–10, or undefined when not set or not valid. */
export function getLevel(element) {
  if (!canHaveLevel(element)) return undefined;
  const value = getBusinessObject(element).get('auto:level');
  return isValidLevel(value) ? value : undefined;
}

/** True when the file has an auto:level that is not 1–10 (shown as no level). */
export function hasInvalidLevel(element) {
  if (!canHaveLevel(element)) return false;
  const value = getBusinessObject(element).get('auto:level');
  return value !== undefined && value !== null && !isValidLevel(value);
}

export function isAiLane(element) {
  return !!element && is(element, 'bpmn:Lane') && getBusinessObject(element).get('auto:aiLane') === true;
}

/** The innermost lane whose flowNodeRef holds the element, or undefined. */
export function laneOf(element, elementRegistry) {
  if (!element || element.type === 'label') return undefined;
  const bo = getBusinessObject(element);
  const lanes = elementRegistry.filter((e) => is(e, 'bpmn:Lane') && (getBusinessObject(e).flowNodeRef || []).includes(bo));
  if (!lanes.length) return undefined;
  // Nested lanes list the node too; the innermost one is the smallest.
  return lanes.reduce((a, b) => (b.width * b.height < a.width * a.height ? b : a));
}

export function isInAiLane(element, elementRegistry) {
  return isAiLane(laneOf(element, elementRegistry));
}

export function isGeneratedAnnotation(element) {
  return !!element && is(element, 'bpmn:TextAnnotation') && getBusinessObject(element).get('auto:generated') === true;
}

/** The generated annotation linked to the step, in either association direction (§6.4). */
export function findGeneratedAnnotation(element) {
  if (!element) return undefined;
  const connections = [...(element.incoming || []), ...(element.outgoing || [])];
  for (const c of connections) {
    if (!is(c, 'bpmn:Association')) continue;
    const other = c.source === element ? c.target : c.source;
    if (isGeneratedAnnotation(other)) return other;
  }
  return undefined;
}

/** The step a generated annotation belongs to. */
export function stepOfAnnotation(annotation) {
  const connections = [...(annotation.incoming || []), ...(annotation.outgoing || [])];
  for (const c of connections) {
    const other = c.source === annotation ? c.target : c.source;
    if (canHaveLevel(other)) return other;
  }
  return undefined;
}

/** Notes: the first bpmn:documentation, as plain text (design.md §5.3). */
export function getNotes(element) {
  const bo = element && element.businessObject;
  if (!bo) return '';
  const docs = bo.get('documentation') || [];
  return docs.length ? docs[0].text || '' : '';
}
