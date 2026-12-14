import { describe, it, expect } from 'vitest';
import { computeScale, svgSize, MAX_SIDE, MAX_AREA } from '../../src/export/png.js';

describe('PNG scale', () => {
  it('uses 2x for normal diagrams', () => {
    expect(computeScale(1200, 600)).toBe(2);
  });

  it('scales down for very wide diagrams', () => {
    const s = computeScale(12000, 400);
    expect(s).toBeLessThan(2);
    expect(12000 * s).toBeLessThanOrEqual(MAX_SIDE);
  });

  it('keeps the area inside the limit', () => {
    const s = computeScale(7000, 7000);
    expect(7000 * s * 7000 * s).toBeLessThanOrEqual(MAX_AREA * 1.0001);
  });

  it('rejects empty diagrams', () => {
    expect(() => computeScale(0, 100)).toThrow();
  });
});

describe('svgSize', () => {
  it('reads the viewBox', () => {
    expect(svgSize('<svg width="10" height="10" viewBox="154 74 832.5 312">')).toEqual({ w: 832.5, h: 312 });
  });

  it('reads negative origins', () => {
    expect(svgSize('<svg viewBox="-20 -5.5 300 200">')).toEqual({ w: 300, h: 200 });
  });

  it('falls back to width and height', () => {
    expect(svgSize('<svg xmlns="x" width="300" height="200">')).toEqual({ w: 300, h: 200 });
  });

  it('throws without size', () => {
    expect(() => svgSize('<svg>')).toThrow();
  });
});
