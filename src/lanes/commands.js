// Commands of the lane module (design.md §7.3, §7.4).

import { is, getDi } from 'bpmn-js/lib/util/ModelUtil';
import { AI_LANE_COLORS } from '../automation/levels.js';
import { findGeneratedAnnotation } from '../automation/model.js';

const isLaneShape = (e) => is(e, 'bpmn:Lane') && e.type !== 'label';

/** The lane and all lanes nested in it. */
export function laneAndDescendants(lane) {
  const all = [lane];
  for (const c of lane.children || []) if (isLaneShape(c)) all.push(...laneAndDescendants(c));
  return all;
}

/** Lanes next to each other in the same lane set, top to bottom. */
export function siblingLanes(lane) {
  return (lane.parent ? lane.parent.children : []).filter(isLaneShape).sort((a, b) => a.y - b.y);
}

/** The lane the given lane swaps with, or null at the end. */
export function neighbour(lane, direction) {
  const lanes = siblingLanes(lane);
  const i = lanes.indexOf(lane);
  const j = direction === 'up' ? i - 1 : i + 1;
  return i >= 0 && j >= 0 && j < lanes.length ? lanes[j] : null;
}

/** Steps of the lane, nested lanes included (from flowNodeRef). */
export function stepShapesOf(lane, elementRegistry) {
  const shapes = [];
  for (const l of laneAndDescendants(lane)) {
    for (const ref of l.businessObject.flowNodeRef || []) {
      const shape = elementRegistry.get(ref.id);
      if (shape && !shapes.includes(shape)) shapes.push(shape);
    }
  }
  return shapes;
}

/** The pool shape a lane belongs to. */
function poolOf(lane) {
  let p = lane.parent;
  while (p && !is(p, 'bpmn:Participant')) p = p.parent;
  return p;
}

const centerInside = (s, box) => {
  const cx = s.x + s.width / 2;
  const cy = s.y + s.height / 2;
  return cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height;
};

/**
 * What moves with a lane: its steps (flowNodeRef) with their generated annotations, and other shapes of the pool or of the
 * collaboration whose centre is inside the lane (annotations, data objects, steps no lane
 * refers to).
 */
export function contentsOf(lane, other, elementRegistry) {
  const withAnnotations = (steps) => [...steps, ...steps.map(findGeneratedAnnotation).filter(Boolean)];
  const own = withAnnotations(stepShapesOf(lane, elementRegistry));
  const claimed = new Set([...own, ...withAnnotations(stepShapesOf(other, elementRegistry))]);
  const pool = poolOf(lane);
  // Annotations in a collaboration belong to its root, not to the pool.
  const candidates = pool ? [...pool.children, ...(pool.parent ? pool.parent.children : [])] : [];
  const loose = candidates.filter((s) => !s.waypoints && s.type !== 'label' && !isLaneShape(s) &&
    !is(s, 'bpmn:Participant') && !claimed.has(s) && !s.host && centerInside(s, lane));
  // Boundary events go with their host: moveElements takes attached shapes along.
  return [...own, ...loose].filter((s) => !s.host || ![...own, ...loose].includes(s.host));
}

/**
 * lane.move { lane, direction }: swaps a lane with its neighbour (design.md §7.4).
 * execute/revert swap the lanes' bounds and their order in the lane set; postExecute moves
 * their contents with modeling, so connections are laid out again and flowNodeRef stays right.
 */
export class LaneMoveHandler {
  static $inject = ['modeling', 'elementRegistry'];

  constructor(modeling, elementRegistry) {
    this.modeling = modeling;
    this.elementRegistry = elementRegistry;
  }

  preExecute(context) {
    const other = neighbour(context.lane, context.direction);
    if (!other) throw new Error(`Cannot move lane ${context.lane.id} ${context.direction}`);
    const [upper, lower] = context.direction === 'up' ? [other, context.lane] : [context.lane, other];
    context.upper = upper;
    context.lower = lower;
    context.upperContents = contentsOf(upper, lower, this.elementRegistry);
    context.lowerContents = contentsOf(lower, upper, this.elementRegistry);
  }

  execute(context) {
    return this._swap(context, 1);
  }

  revert(context) {
    return this._swap(context, -1);
  }

  _swap({ upper, lower }, sign) {
    // Forward: the lower lane takes the upper lane's place; the upper one goes below it.
    // Heights don't change, so the same shifts undo it with the opposite sign.
    const hA = upper.height;
    const hB = lower.height;
    const changed = [];
    const shift = (lane, dy) => {
      for (const l of laneAndDescendants(lane)) {
        l.y += dy;
        getDi(l).bounds.y = l.y;
        changed.push(l);
      }
    };
    shift(lower, -hA * sign);
    shift(upper, hB * sign);

    const lanes = upper.businessObject.$parent.lanes;
    const i = lanes.indexOf(upper.businessObject);
    const j = lanes.indexOf(lower.businessObject);
    if (i >= 0 && j >= 0) [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    return changed;
  }

  postExecute({ upper, lower, upperContents, lowerContents }) {
    // No auto-resize: a step taller than its lane must not grow the pool half-way through.
    const hints = { autoResize: false };
    if (lowerContents.length) this.modeling.moveElements(lowerContents, { x: 0, y: -upper.height }, null, hints);
    if (upperContents.length) this.modeling.moveElements(upperContents, { x: 0, y: lower.height }, null, hints);
  }
}

/**
 * lane.setAiLane { lane, on }: the attribute decides, the colour is for other tools (§7.3).
 * execute/revert do nothing but report the lane's steps as changed, so their L? placeholder
 * is drawn or removed.
 */
export class SetAiLaneHandler {
  static $inject = ['modeling', 'elementRegistry'];

  constructor(modeling, elementRegistry) {
    this.modeling = modeling;
    this.elementRegistry = elementRegistry;
  }

  execute({ lane }) {
    return [lane, ...stepShapesOf(lane, this.elementRegistry)];
  }

  revert({ lane }) {
    return [lane, ...stepShapesOf(lane, this.elementRegistry)];
  }

  postExecute({ lane, on }) {
    this.modeling.updateProperties(lane, { 'auto:aiLane': on ? true : undefined });
    this.modeling.setColor(lane, on ? { ...AI_LANE_COLORS } : { fill: undefined, stroke: undefined });
  }
}
