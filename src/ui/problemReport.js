// "Report a problem…" (pilot, implementation plan phase 5): technical details a pilot user
// pastes into their feedback. No file name, no process content: names and notes may be
// confidential.

const MAX_ERRORS = 5;
const errors = [];

/** Keeps the last few unexpected errors of this page session. Call once at start-up. */
export function recordErrors(win = window) {
  const keep = (what) => {
    errors.push(`${new Date().toISOString().slice(11, 19)} ${String(what).slice(0, 300)}`);
    if (errors.length > MAX_ERRORS) errors.shift();
  };
  win.addEventListener('error', (e) => keep(e.message || e.error));
  win.addEventListener('unhandledrejection', (e) => keep(e.reason && (e.reason.stack || e.reason.message) || e.reason));
  return keep;
}

/** The report text. info: { version, buildDate, bpmnJs, mode, counts, dirty, lastEvent }. */
export function problemReport(info, nav = navigator, win = window) {
  const c = info.counts || {};
  const lines = [
    `Process Studio ${info.version} (built ${info.buildDate}, bpmn-js ${info.bpmnJs})`,
    `Browser: ${nav.userAgent}`,
    `Window: ${win.innerWidth} × ${win.innerHeight}, zoom ${Math.round((win.devicePixelRatio || 1) * 100)} %`,
    `File mode: ${info.mode === 'limited' ? 'limited (saving downloads a copy)' : 'single-file (open and save dialogs)'}`,
    `Opened from: ${win.location.protocol === 'file:' ? 'a file on disk' : win.location.protocol}`,
    `Diagram: ${c.pools ?? '?'} pools, ${c.lanes ?? '?'} lanes, ${c.steps ?? '?'} steps, ${c.levels ?? '?'} with a level`,
    `Unsaved changes: ${info.dirty ? 'yes' : 'no'}; last: ${info.lastEvent || '-'}`,
    `Errors this session: ${errors.length ? '' : 'none'}`,
    ...errors.map((e) => '  ' + e)
  ];
  return lines.join('\n');
}
