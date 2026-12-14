import { describe, it, expect } from 'vitest';
import { sanitizeBaseName, baseNameOf, bpmnFileName, pngFileName } from '../../src/files/fileNames.js';

describe('file names', () => {
  it('keeps ordinary names', () => {
    expect(sanitizeBaseName('Invoice approval')).toBe('Invoice approval');
    expect(sanitizeBaseName('Rechnungsprüfung – Schritt 2')).toBe('Rechnungsprüfung – Schritt 2');
  });

  it('replaces characters Windows forbids', () => {
    expect(sanitizeBaseName('A/B: "test" <1>|?*')).toBe('A-B- -test- -1----');
  });

  it('trims spaces and trailing dots', () => {
    expect(sanitizeBaseName('  Order   intake.. ')).toBe('Order intake');
  });

  it('handles empty and reserved names', () => {
    expect(sanitizeBaseName('')).toBe('New process');
    expect(sanitizeBaseName('   ')).toBe('New process');
    expect(sanitizeBaseName(null)).toBe('New process');
    expect(sanitizeBaseName('CON')).toBe('CON-process');
    expect(sanitizeBaseName('lpt1')).toBe('lpt1-process');
  });

  it('limits the length', () => {
    expect(sanitizeBaseName('x'.repeat(300))).toHaveLength(120);
  });

  it('strips .bpmn and .xml', () => {
    expect(baseNameOf('Invoice.bpmn')).toBe('Invoice');
    expect(baseNameOf('Invoice.BPMN')).toBe('Invoice');
    expect(baseNameOf('Invoice.xml')).toBe('Invoice');
    expect(baseNameOf('Invoice.v2')).toBe('Invoice.v2');
  });

  it('adds extensions', () => {
    expect(bpmnFileName('Invoice approval')).toBe('Invoice approval.bpmn');
    expect(pngFileName('a/b')).toBe('a-b.png');
  });
});
