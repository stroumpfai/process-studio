// Lane module (design.md §7.3, §7.4, §8.7): AI lane switch, lane reordering, their context pad entries.

import { is } from 'bpmn-js/lib/util/ModelUtil';
import { isAiLane } from '../automation/model.js';
import { LaneMoveHandler, SetAiLaneHandler, neighbour } from './commands.js';

export class AiLaneService {
  static $inject = ['commandStack'];

  constructor(commandStack) {
    this.commandStack = commandStack;
    commandStack.registerHandler('lane.setAiLane', SetAiLaneHandler);
    commandStack.registerHandler('lane.move', LaneMoveHandler);
  }

  isAiLane(lane) {
    return isAiLane(lane);
  }

  /** One undo step. Steps keep their levels and annotations (design decision 12). */
  setAiLane(lane, on) {
    if (!is(lane, 'bpmn:Lane') || isAiLane(lane) === !!on) return;
    this.commandStack.execute('lane.setAiLane', { lane, on: !!on });
  }

  canMove(lane, direction) {
    return is(lane, 'bpmn:Lane') && !!neighbour(lane, direction);
  }

  /** Swaps the lane with the one above or below it, contents included. One undo step. */
  move(lane, direction) {
    if (!this.canMove(lane, direction)) return;
    this.commandStack.execute('lane.move', { lane, direction });
  }
}

export class LaneContextPad {
  static $inject = ['contextPad', 'aiLaneService'];

  constructor(contextPad, aiLaneService) {
    this.lanes = aiLaneService;
    contextPad.registerProvider(this);
  }

  getContextPadEntries(element) {
    if (!is(element, 'bpmn:Lane') || element.type === 'label') return {};
    const on = isAiLane(element);
    const entries = {
      'ps-ai-lane': {
        group: 'ps-lane',
        html: `<div class="entry ps-pad-ai${on ? ' ps-on' : ''}" role="button">AI</div>`,
        title: on ? 'Unmark AI lane' : 'Mark as AI lane',
        action: { click: (event, lane) => this.lanes.setAiLane(lane, !isAiLane(lane)) }
      }
    };
    for (const [direction, arrow, title] of [['up', '↑', 'Move lane up'], ['down', '↓', 'Move lane down']]) {
      if (!this.lanes.canMove(element, direction)) continue;
      entries['ps-lane-' + direction] = {
        group: 'ps-lane',
        html: `<div class="entry ps-pad-move" role="button">${arrow}</div>`,
        title,
        action: { click: (event, lane) => this.lanes.move(lane, direction) }
      };
    }
    return entries;
  }
}

export default {
  __init__: ['aiLaneService', 'laneContextPad'],
  aiLaneService: ['type', AiLaneService],
  laneContextPad: ['type', LaneContextPad]
};
