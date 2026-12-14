// UI preferences in localStorage (panel open, last tab). Documents never go here.

const KEY = 'process-studio-ui-v1';

export function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function savePrefs(changes) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...changes }));
  } catch {
    // Storage may be blocked by policy: the app works without it.
  }
}
