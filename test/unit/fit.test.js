import { describe, it, expect } from 'vitest';
import { fitViewbox, PALETTE_SPACE } from '../../src/ui/fit.js';

const toScreen = (vb, outer, p) => (p - vb.x) * (outer.width / vb.width);

describe('fit the diagram', () => {
  it('keeps a wide diagram clear of the palette', () => {
    const outer = { width: 1100, height: 780 };
    const inner = { x: 0, y: 270, width: 1340, height: 345 };
    const vb = fitViewbox(inner, outer);
    expect(toScreen(vb, outer, inner.x)).toBeGreaterThanOrEqual(PALETTE_SPACE - 0.01);
    expect(toScreen(vb, outer, inner.x + inner.width)).toBeLessThanOrEqual(outer.width);
  });

  it('never zooms in beyond 100 %', () => {
    const outer = { width: 1100, height: 780 };
    const vb = fitViewbox({ x: 160, y: 80, width: 300, height: 200 }, outer);
    expect(vb.width).toBe(outer.width);
  });
});
