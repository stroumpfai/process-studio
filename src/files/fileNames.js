// File-name helpers (design.md §9.2).

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A process name made safe as a Windows file name, without extension. */
export function sanitizeBaseName(name) {
  let base = String(name ?? '')
    .replace(FORBIDDEN, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (!base || RESERVED.test(base)) base = base ? base + '-process' : 'New process';
  return base.slice(0, 120);
}

/** The base name of a file name: "Invoice approval.bpmn" -> "Invoice approval". */
export function baseNameOf(fileName) {
  return String(fileName ?? '').replace(/\.(bpmn|xml)$/i, '');
}

export const bpmnFileName = (name) => sanitizeBaseName(name) + '.bpmn';
export const pngFileName = (name) => sanitizeBaseName(name) + '.png';
