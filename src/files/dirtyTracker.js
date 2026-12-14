// Unsaved-changes tracking (design.md §9.3).
// diagram-js keeps the command stack position only internally (_stackIdx). This is the one
// place that reads it, so a bpmn-js upgrade that changes it breaks one function and its test.

export function getStackPosition(commandStack) {
  const idx = commandStack && commandStack._stackIdx;
  if (typeof idx !== 'number') {
    throw new Error('Process Studio: cannot read the command stack position (bpmn-js internals changed)');
  }
  return idx;
}

const UNREACHABLE = Number.NaN;

export class DirtyTracker {
  constructor() {
    this.savedPosition = -1;
    this.position = -1;
  }

  /** The document was opened or saved at this position. */
  markClean(position) {
    this.savedPosition = position;
    this.position = position;
  }

  /**
   * The command stack moved. `trigger` is diagram-js's 'execute' | 'undo' | 'redo' | 'clear'.
   * A new command after undoing past the saved state drops the saved state from the stack,
   * so the same position no longer means "as saved".
   */
  update(position, trigger) {
    if (trigger === 'execute' && position <= this.savedPosition) {
      this.savedPosition = UNREACHABLE;
    }
    this.position = position;
  }

  get dirty() {
    return this.position !== this.savedPosition;
  }
}
