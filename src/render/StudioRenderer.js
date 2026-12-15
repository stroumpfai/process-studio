// Level badges, the L? placeholder, the AI tag and the notes marker (design.md §6.3, §6.8).
// Drawn in SVG, inline-styled, so they are part of saveSVG() and the PNG. Tool-only
// graphics carry data-ps-export="omit" and are removed by the PNG export (§10).

import BaseRenderer from 'diagram-js/lib/draw/BaseRenderer';
import { is } from 'bpmn-js/lib/util/ModelUtil';
import { bandOf, AI_LANE_COLORS } from '../automation/levels.js';
import { canHaveLevel, getLevel, isAiLane, isInAiLane, getNotes } from '../automation/model.js';

const NS = 'http://www.w3.org/2000/svg';
const FONT = 'Arial, sans-serif';

function el(name, attrs, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.appendChild(node);
  return node;
}

function group(parent, toolOnly) {
  const g = el('g', { 'pointer-events': 'none' }, parent);
  if (toolOnly) g.setAttribute('data-ps-export', 'omit');
  return g;
}

export default class StudioRenderer extends BaseRenderer {
  static $inject = ['eventBus', 'bpmnRenderer', 'elementRegistry'];

  constructor(eventBus, bpmnRenderer, elementRegistry) {
    super(eventBus, 1500);
    this.bpmnRenderer = bpmnRenderer;
    this.elementRegistry = elementRegistry;
  }

  canRender(element) {
    if (element.type === 'label' || element.waypoints || !element.businessObject || !element.parent) return false;
    if (canHaveLevel(element)) return true; // badge or L? placeholder, decided while drawing
    if (isAiLane(element)) return true;
    return this._hasNotesMarker(element) && getNotes(element) !== '';
  }

  drawShape(parentGfx, element) {
    const shape = this.bpmnRenderer.drawShape(parentGfx, element);

    if (canHaveLevel(element)) {
      const level = getLevel(element);
      if (level !== undefined) this._badge(parentGfx, element, level);
      else if (isInAiLane(element, this.elementRegistry)) this._placeholder(parentGfx, element);
    }
    if (isAiLane(element)) this._aiTag(parentGfx);
    if (this._hasNotesMarker(element) && getNotes(element)) this._notesMarker(parentGfx, element);
    return shape;
  }

  getShapePath(shape) {
    return this.bpmnRenderer.getShapePath(shape);
  }

  _hasNotesMarker(element) {
    return canHaveLevel(element) || is(element, 'bpmn:Lane') || is(element, 'bpmn:Participant');
  }

  /** Pill 30 × 16 on the top-right corner, 4 px outside (design.md §6.3). */
  _badge(parentGfx, element, level) {
    const band = bandOf(level);
    const g = group(parentGfx, false);
    g.setAttribute('data-ps-badge', String(level));
    const x = element.width - 26;
    el('rect', { x, y: -6, width: 30, height: 16, rx: 8, ry: 8, fill: band.fill, stroke: '#ffffff', 'stroke-width': 1.5 }, g);
    el('text', {
      x: x + 15, y: 6, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 10, 'font-weight': 700, fill: band.text
    }, g).textContent = `L${level}`;
  }

  /** Dashed L? on a step in an AI lane without a level: tool only (design decision 28). */
  _placeholder(parentGfx, element) {
    const g = group(parentGfx, true);
    g.setAttribute('data-ps-badge', '?');
    const x = element.width - 26;
    el('rect', {
      x, y: -6, width: 30, height: 16, rx: 8, ry: 8, fill: '#ffffff', stroke: '#9ca3af', 'stroke-width': 1.2, 'stroke-dasharray': '3 2'
    }, g);
    el('text', {
      x: x + 15, y: 6, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 10, 'font-weight': 700, fill: '#6b7280'
    }, g).textContent = 'L?';
  }

  /** "AI" at the top of the lane's 30 px header strip. */
  _aiTag(parentGfx) {
    const g = group(parentGfx, false);
    g.setAttribute('data-ps-ai-tag', 'true');
    el('rect', { x: 4, y: 6, width: 22, height: 15, rx: 3, ry: 3, fill: AI_LANE_COLORS.stroke }, g);
    el('text', {
      x: 15, y: 17, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 9, 'font-weight': 700, fill: '#ffffff'
    }, g).textContent = 'AI';
  }

  /** A small page icon: bottom right of a step, bottom of the header strip of a lane or pool. Tool only. */
  _notesMarker(parentGfx, element) {
    const g = group(parentGfx, true);
    g.setAttribute('data-ps-notes-marker', 'true');
    const header = is(element, 'bpmn:Lane') || is(element, 'bpmn:Participant');
    const x = header ? 9 : element.width - 17;
    const y = element.height - 18;
    el('path', {
      d: `M${x} ${y} h8 l4 4 v9 h-12 z M${x + 8} ${y} v4 h4`,
      fill: '#ffffff', stroke: '#6b7280', 'stroke-width': 1, 'stroke-linejoin': 'round'
    }, g);
    el('path', { d: `M${x + 2.5} ${y + 7} h7 M${x + 2.5} ${y + 9.5} h7`, stroke: '#6b7280', 'stroke-width': 1 }, g);
  }
}

export const renderModule = {
  __init__: ['studioRenderer'],
  studioRenderer: ['type', StudioRenderer]
};
