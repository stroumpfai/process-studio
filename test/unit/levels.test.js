import { describe, it, expect } from 'vitest';
import { LEVELS, BANDS, bandOf, isValidLevel, annotationText } from '../../src/automation/levels.js';

describe('levels', () => {
  it('has ten levels in order', () => {
    expect(LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('puts every level in exactly one band', () => {
    for (let n = 1; n <= 10; n++) {
      expect(BANDS.filter((b) => b.levels.includes(n))).toHaveLength(1);
    }
  });

  it('uses the decided band colours', () => {
    expect(bandOf(1).fill).toBe('#4b5563');
    expect(bandOf(3).fill).toBe('#1d4ed8');
    expect(bandOf(5).fill).toBe('#fdba74');
    expect(bandOf(6).text).toBe('#111827');
    expect(bandOf(8).fill).toBe('#c2410c');
    expect(bandOf(10).fill).toBe('#7f1d1d');
  });

  it('validates levels', () => {
    expect(isValidLevel(1)).toBe(true);
    expect(isValidLevel(10)).toBe(true);
    for (const bad of [0, 11, 5.5, '5', null, undefined, NaN]) expect(isValidLevel(bad)).toBe(false);
  });

  it('builds the export annotation text', () => {
    expect(annotationText(7)).toBe('Automation L7: AI acts, then always informs');
  });
});
