/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * LocalStorage API persistence helper.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

const STORAGE_KEYS = Object.freeze({
  STATE: 'virtualos_phase1_state_v2',
  CHECKLIST: 'virtualos_phase1_checklist_v2',
});

/**
 * Safely reads and parses JSON state from LocalStorage.
 * @returns {object|null}
 */
export function loadSavedState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.STATE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Safely writes application state to LocalStorage.
 * @param {object} state
 * @returns {boolean}
 */
export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads persisted submission checklist completion flags.
 * @returns {Record<string, boolean>}
 */
export function loadChecklistState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.CHECKLIST);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Saves submission checklist completion flags.
 * @param {Record<string, boolean>} checklist
 * @returns {boolean}
 */
export function saveChecklistState(checklist) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.CHECKLIST, JSON.stringify(checklist));
    return true;
  } catch {
    return false;
  }
}
