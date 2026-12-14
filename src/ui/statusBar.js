// Status bar: mode, save state, band legend (design.md §8.5).

import { BANDS } from '../automation/levels.js';

const $ = (id) => document.getElementById(id);

export function renderLegend() {
  const legend = $('legend');
  legend.textContent = '';
  for (const band of BANDS) {
    const item = document.createElement('span');
    item.className = 'legend-item';
    item.title = `L${band.range}: ${band.description}`;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = band.fill;
    item.append(swatch, document.createTextNode(`${band.name} ${band.range}`));
    legend.append(item);
  }
}

/** Shows the mode in the status bar, or nothing when text is empty. */
export function setMode(text) {
  $('status-mode').textContent = text;
  $('status-mode').hidden = !text;
  $('status-mode-sep').hidden = !text;
}

export function setSaved(text) {
  $('status-saved').textContent = text;
}

export const timeOfDay = (d = new Date()) =>
  d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
