import { describe, it, expect } from 'vitest';
import { DirtyTracker, getStackPosition } from '../../src/files/dirtyTracker.js';

// A minimal model of diagram-js's command stack position.
function simulate() {
  const t = new DirtyTracker();
  let pos = -1;
  let top = -1;
  return {
    t,
    clean: () => t.markClean(pos),
    exec: () => { pos += 1; top = pos; t.update(pos, 'execute'); },
    undo: () => { if (pos >= 0) { pos -= 1; t.update(pos, 'undo'); } },
    redo: () => { if (pos < top) { pos += 1; t.update(pos, 'redo'); } }
  };
}

describe('DirtyTracker', () => {
  it('is clean after open and dirty after a change', () => {
    const s = simulate();
    s.clean();
    expect(s.t.dirty).toBe(false);
    s.exec();
    expect(s.t.dirty).toBe(true);
  });

  it('is clean again after undo back to the saved state', () => {
    const s = simulate();
    s.clean();
    s.exec();
    s.exec();
    s.undo();
    s.undo();
    expect(s.t.dirty).toBe(false);
    s.redo();
    expect(s.t.dirty).toBe(true);
  });

  it('is clean after save, dirty after undo past it, clean after redo', () => {
    const s = simulate();
    s.clean();
    s.exec();
    s.clean();
    s.undo();
    expect(s.t.dirty).toBe(true);
    s.redo();
    expect(s.t.dirty).toBe(false);
  });

  it('stays dirty when a new command replaces the saved state', () => {
    const s = simulate();
    s.clean();
    s.exec();
    s.exec();
    s.clean(); // saved at position 1
    s.undo(); // position 0
    s.exec(); // new position 1, but not the saved state
    expect(s.t.dirty).toBe(true);
    s.undo();
    s.redo();
    expect(s.t.dirty).toBe(true);
  });

  it('reads the stack position and fails loudly if it changes', () => {
    expect(getStackPosition({ _stackIdx: 3 })).toBe(3);
    expect(() => getStackPosition({})).toThrow(/internals changed/);
  });
});
