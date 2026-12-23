/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Dataset module: Official Team Dataset, presets, validation, and process color mapping.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

export const COURSE_INFO = Object.freeze({
  university: 'Zarqa University',
  course: 'Operating Systems',
  courseCode: '1501430',
  instructor: 'Dr. Anas Al-Oraiqat',
  projectTitle: 'VirtualOS — Phase 1: Process & CPU Command Center',
  defaultQuantum: 4,
  cpuCores: 1,
  agingThreshold: 5,
});

/**
 * Official approved team dataset (default).
 * Lower Priority number = Higher scheduling priority (minimum 1).
 */
export const OFFICIAL_DATASET = Object.freeze([
  Object.freeze({ pid: 'P1', arrival: 0, burst: 10, priority: 10 }),
  Object.freeze({ pid: 'P2', arrival: 2, burst: 2, priority: 1 }),
  Object.freeze({ pid: 'P3', arrival: 3, burst: 7, priority: 6 }),
  Object.freeze({ pid: 'P4', arrival: 3, burst: 11, priority: 5 }),
  Object.freeze({ pid: 'P5', arrival: 6, burst: 4, priority: 1 }),
]);

/**
 * Academic dataset presets for testing and verification against the Phase 1 template.
 */
export const DATASET_PRESETS = Object.freeze([
  {
    id: 'official',
    name: 'Official Team Dataset',
    description: 'Approved 5-process team workload: P1(0,10,10) to P5(6,4,1).',
    defaultQuantum: 4,
    processes: OFFICIAL_DATASET,
  },
  {
    id: 'lecture-ch4',
    name: 'Phase 1 Template Example (Ch4)',
    description: 'Exact 5-process example from the instructor Phase 1 template (P1 0–3, P2 3–10, P4 10–13, P3 13–15, P5 15–19).',
    defaultQuantum: 2,
    processes: Object.freeze([
      Object.freeze({ pid: 'P1', arrival: 0, burst: 3, priority: 5 }),
      Object.freeze({ pid: 'P2', arrival: 1, burst: 7, priority: 3 }),
      Object.freeze({ pid: 'P3', arrival: 4, burst: 2, priority: 4 }),
      Object.freeze({ pid: 'P4', arrival: 2, burst: 3, priority: 3 }),
      Object.freeze({ pid: 'P5', arrival: 6, burst: 4, priority: 1 }),
    ]),
  },
  {
    id: 'gapped',
    name: 'CPU Idle Gap Test',
    description: 'Verifies IDLE time handling and context switch exclusion rules.',
    defaultQuantum: 3,
    processes: Object.freeze([
      Object.freeze({ pid: 'P1', arrival: 2, burst: 3, priority: 1 }),
      Object.freeze({ pid: 'P2', arrival: 8, burst: 2, priority: 2 }),
      Object.freeze({ pid: 'P3', arrival: 12, burst: 4, priority: 1 }),
    ]),
  },
]);

/**
 * Consistent categorical palette matching the Phase 1 template Gantt chart.
 */
const FIXED_PROCESS_COLORS = Object.freeze({
  P1: '#1f77b4', // Blue
  P2: '#ff7f0e', // Orange
  P3: '#2ca02c', // Green
  P4: '#d62728', // Red
  P5: '#9467bd', // Purple
  P6: '#8c564b', // Brown
  P7: '#e377c2', // Pink
  P8: '#17becf', // Cyan
  P9: '#bcbd22', // Olive
  P10: '#7f7f7f', // Gray
});

const FALLBACK_COLORS = [
  '#1f77b4',
  '#ff7f0e',
  '#2ca02c',
  '#d62728',
  '#9467bd',
  '#8c564b',
  '#e377c2',
  '#17becf',
  '#bcbd22',
  '#7f7f7f',
];

export const IDLE_COLOR = '#cccccc';

/**
 * Returns a deterministic hex color for a given PID.
 * @param {string} pid
 * @returns {string}
 */
export function getProcessColor(pid) {
  if (!pid || pid === 'IDLE') return IDLE_COLOR;
  const key = String(pid).trim().toUpperCase();
  if (FIXED_PROCESS_COLORS[key]) {
    return FIXED_PROCESS_COLORS[key];
  }
  const num = parsePidNumber(key);
  if (Number.isFinite(num) && num > 0) {
    return FALLBACK_COLORS[(num - 1) % FALLBACK_COLORS.length];
  }
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) % FALLBACK_COLORS.length;
  }
  return FALLBACK_COLORS[Math.abs(hash)];
}

/**
 * Extracts the numeric suffix from a PID (e.g., "P12" -> 12) for deterministic sorting.
 * @param {string} pid
 * @returns {number}
 */
export function parsePidNumber(pid) {
  const match = String(pid || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : Number.POSITIVE_INFINITY;
}

/**
 * Deterministic comparator for PID order (P1 < P2 < P10, then lexical fallback).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function comparePid(a, b) {
  const numA = parsePidNumber(a);
  const numB = parsePidNumber(b);
  if (numA !== numB) return numA - numB;
  return String(a).localeCompare(String(b), 'en');
}

/**
 * Returns a deep mutable clone of the Official Team Dataset.
 * @returns {Array<{pid: string, arrival: number, burst: number, priority: number}>}
 */
export function getOfficialDatasetClone() {
  return cloneDataset(OFFICIAL_DATASET);
}

/**
 * Returns a deep mutable clone of any dataset array.
 * @param {Array<{pid: string, arrival: number, burst: number, priority: number}>} dataset
 */
export function cloneDataset(dataset) {
  return (dataset || []).map((p) => ({
    pid: p.pid,
    arrival: Number(p.arrival),
    burst: Number(p.burst),
    priority: Number(p.priority),
  }));
}

/**
 * Generates the next available unique PID name (e.g., P6).
 * @param {Array<{pid: string}>} dataset
 * @returns {string}
 */
export function generateNextPid(dataset) {
  const existing = new Set((dataset || []).map((p) => String(p.pid).trim().toUpperCase()));
  let idx = 1;
  while (existing.has(`P${idx}`)) {
    idx += 1;
  }
  return `P${idx}`;
}

/**
 * Validates a single process entry.
 * @param {object} proc
 * @param {Array<object>} existingList
 * @param {number} [ignoreIndex=-1]
 * @returns {{valid: boolean, errors: string[], normalized: object|null}}
 */
export function validateProcess(proc, existingList = [], ignoreIndex = -1) {
  const errors = [];
  const pid = String(proc?.pid ?? '').trim().toUpperCase();
  const arrival = Number(proc?.arrival);
  const burst = Number(proc?.burst);
  const priority = Number(proc?.priority);

  if (!pid) {
    errors.push('Process ID (PID) is required and cannot be empty.');
  } else if (!/^[A-Z][A-Z0-9_-]*$/.test(pid)) {
    errors.push('Process ID (PID) must start with a letter and contain only letters, digits, hyphens, or underscores.');
  } else if (pid === 'IDLE') {
    errors.push('The identifier IDLE is reserved for CPU idle time.');
  } else {
    const duplicate = existingList.some(
      (item, idx) => idx !== ignoreIndex && String(item.pid).trim().toUpperCase() === pid
    );
    if (duplicate) {
      errors.push(`Process ID "${pid}" is duplicated. Each process must have a unique PID.`);
    }
  }

  if (
    proc?.arrival === '' ||
    proc?.arrival === null ||
    proc?.arrival === undefined ||
    !Number.isInteger(arrival) ||
    arrival < 0
  ) {
    errors.push('Arrival Time (AT) must be a non-negative integer (0 or greater).');
  }

  if (
    proc?.burst === '' ||
    proc?.burst === null ||
    proc?.burst === undefined ||
    !Number.isInteger(burst) ||
    burst < 1
  ) {
    errors.push('Burst Time (BT) must be a positive integer (1 or greater).');
  }

  if (
    proc?.priority === '' ||
    proc?.priority === null ||
    proc?.priority === undefined ||
    !Number.isInteger(priority) ||
    priority < 1
  ) {
    errors.push('Priority must be an integer greater than or equal to 1 (lower number = higher priority).');
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: { pid, arrival, burst, priority },
  };
}

/**
 * Validates an entire dataset array.
 * @param {Array<object>} dataset
 * @returns {{valid: boolean, errors: string[], normalized: Array<object>}}
 */
export function validateDataset(dataset) {
  const errors = [];
  if (!Array.isArray(dataset) || dataset.length === 0) {
    return {
      valid: false,
      errors: ['The dataset must contain at least one valid process.'],
      normalized: [],
    };
  }

  const normalized = [];
  dataset.forEach((proc, idx) => {
    const res = validateProcess(proc, dataset, idx);
    if (!res.valid) {
      res.errors.forEach((e) => errors.push(`Row ${idx + 1}: ${e}`));
    } else {
      normalized.push(res.normalized);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    normalized: errors.length === 0 ? normalized : [],
  };
}

/**
 * Validates a Round Robin time quantum value.
 * @param {number|string} value
 * @returns {{valid: boolean, value: number, error: string|null}}
 */
export function validateQuantum(value) {
  const q = Number(value);
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    !Number.isInteger(q) ||
    q < 1 ||
    q > 50
  ) {
    return {
      valid: false,
      value: COURSE_INFO.defaultQuantum,
      error: 'Time Quantum (q) must be an integer between 1 and 50.',
    };
  }
  return { valid: true, value: q, error: null };
}

/**
 * Checks whether the current dataset exactly matches the Official Team Dataset.
 * @param {Array<object>} dataset
 * @returns {boolean}
 */
export function isOfficialDataset(dataset) {
  if (!Array.isArray(dataset) || dataset.length !== OFFICIAL_DATASET.length) return false;
  return OFFICIAL_DATASET.every((orig, idx) => {
    const curr = dataset[idx];
    return (
      curr &&
      curr.pid === orig.pid &&
      Number(curr.arrival) === orig.arrival &&
      Number(curr.burst) === orig.burst &&
      Number(curr.priority) === orig.priority
    );
  });
}
