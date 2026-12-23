/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Process Control Block (PCB) module & legal state transition enforcement.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

import { parsePidNumber } from './dataset.js';

export const PROCESS_STATES = Object.freeze({
  NEW: 'New',
  READY: 'Ready',
  RUNNING: 'Running',
  WAITING: 'Waiting',
  TERMINATED: 'Terminated',
});

/**
 * Strictly enforced legal transition table.
 * Any transition not listed here MUST be rejected and logged as BLOCKED.
 */
export const LEGAL_TRANSITIONS = Object.freeze({
  [PROCESS_STATES.NEW]: Object.freeze([PROCESS_STATES.READY]),
  [PROCESS_STATES.READY]: Object.freeze([PROCESS_STATES.RUNNING]),
  [PROCESS_STATES.RUNNING]: Object.freeze([
    PROCESS_STATES.READY,
    PROCESS_STATES.WAITING,
    PROCESS_STATES.TERMINATED,
  ]),
  [PROCESS_STATES.WAITING]: Object.freeze([PROCESS_STATES.READY]),
  [PROCESS_STATES.TERMINATED]: Object.freeze([]),
});

/**
 * Legal transition edges for diagrams and reference tables.
 */
export const LEGAL_TRANSITION_EDGES = Object.freeze([
  {
    from: PROCESS_STATES.NEW,
    to: PROCESS_STATES.READY,
    trigger: 'Admit',
    reason: 'Process is admitted by the job scheduler into the Ready Queue.',
  },
  {
    from: PROCESS_STATES.READY,
    to: PROCESS_STATES.RUNNING,
    trigger: 'Dispatch',
    reason: 'CPU scheduler selects the process and dispatches it to the processor.',
  },
  {
    from: PROCESS_STATES.RUNNING,
    to: PROCESS_STATES.READY,
    trigger: 'Preempt / Quantum',
    reason: 'Time quantum expired or a higher-priority/shorter process preempted the CPU.',
  },
  {
    from: PROCESS_STATES.RUNNING,
    to: PROCESS_STATES.WAITING,
    trigger: 'I/O Wait',
    reason: 'Process requested I/O or is waiting for an external event to complete.',
  },
  {
    from: PROCESS_STATES.RUNNING,
    to: PROCESS_STATES.TERMINATED,
    trigger: 'Exit',
    reason: 'Process finished executing all required CPU burst units (remaining = 0).',
  },
  {
    from: PROCESS_STATES.WAITING,
    to: PROCESS_STATES.READY,
    trigger: 'I/O Complete',
    reason: 'Requested I/O or event completed; process returns to the Ready Queue.',
  },
]);

/**
 * Checks whether transitioning from `fromState` to `toState` is legal.
 * @param {string} fromState
 * @param {string} toState
 * @returns {boolean}
 */
export function isLegalTransition(fromState, toState) {
  const allowed = LEGAL_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}

/**
 * Process Control Block (PCB) class.
 * Each simulation run creates brand-new, independent PCB instances.
 */
export class PCB {
  /**
   * @param {{pid: string, arrival: number, burst: number, priority: number}} spec
   */
  constructor(spec) {
    if (!spec || !spec.pid) {
      throw new Error('Cannot create a PCB without a valid Process ID (PID).');
    }
    this.pid = String(spec.pid).trim().toUpperCase();
    const numericId = Number.isFinite(parsePidNumber(this.pid))
      ? parsePidNumber(this.pid)
      : 1;

    this.state = PROCESS_STATES.NEW;
    this.pc = 0; // Program Counter (increments per executed CPU unit)
    this.sp = 0x7ff0 - numericId * 0x100; // Simulated stack pointer
    this.memoryBase = 0x2000 + numericId * 0x400; // Simulated memory base address
    this.memoryLimit = Number(spec.burst) * 256; // Simulated segment size in bytes
    this.regs = { AX: 0, BX: Number(spec.burst) }; // Simulated CPU registers

    this.priority = Number(spec.priority);
    this.originalPriority = Number(spec.priority);
    this.arrival = Number(spec.arrival);
    this.burst = Number(spec.burst);
    this.remaining = Number(spec.burst);
    this.cpu_time = 0;
    this.start = null;
    this.finish = null;
    this.ready_since = null;
    this.wait_ticks = 0; // Accumulated Ready Queue waiting ticks (used for aging)
    this.history = [];
    this.blockedEvents = [];
  }

  /**
   * Attempts a validated state transition.
   * Rejects illegal transitions without altering state and records a BLOCKED event.
   *
   * @param {string} newState
   * @param {number} [time=0]
   * @param {string} [note='']
   */
  move(newState, time = 0, note = '') {
    const prevState = this.state;
    const valid = isLegalTransition(prevState, newState);

    if (!valid) {
      const message = `BLOCKED: ${this.pid} cannot transition from ${prevState} to ${newState}`;
      const record = {
        time,
        pid: this.pid,
        from: prevState,
        to: newState,
        status: 'BLOCKED',
        ok: false,
        blocked: true,
        message,
        note: note || 'Illegal transition rejected according to the five-state transition table.',
      };
      this.history.push(record);
      this.blockedEvents.push(record);
      return record;
    }

    this.state = newState;
    if (newState === PROCESS_STATES.READY) {
      this.ready_since = time;
    }
    if (newState === PROCESS_STATES.RUNNING && this.start === null) {
      this.start = time;
    }
    if (newState === PROCESS_STATES.TERMINATED) {
      this.finish = time;
      this.remaining = 0;
    }

    const message = `${this.pid}: ${prevState} → ${newState}`;
    const record = {
      time,
      pid: this.pid,
      from: prevState,
      to: newState,
      status: 'LEGAL',
      ok: true,
      blocked: false,
      message,
      note: note || 'Valid state transition.',
    };
    this.history.push(record);
    return record;
  }

  /**
   * Advances execution by exactly 1 CPU time unit.
   * Allowed only when the process is in Running state with remaining time > 0.
   * @param {number} time
   */
  executeTick(time) {
    if (this.state !== PROCESS_STATES.RUNNING) {
      throw new Error(`BLOCKED: Cannot execute process ${this.pid} while in state "${this.state}".`);
    }
    if (this.remaining <= 0) {
      throw new Error(`Cannot execute process ${this.pid} because remaining burst time is zero.`);
    }
    if (this.start === null) {
      this.start = time;
    }
    this.remaining -= 1;
    this.cpu_time += 1;
    this.pc += 1;
    this.sp -= 8;
    this.regs.AX += 1;
    this.regs.BX = this.remaining;
  }

  /**
   * Returns a plain-object snapshot for tables, PCB inspection, and JSON export.
   */
  toSnapshot() {
    return {
      pid: this.pid,
      state: this.state,
      pc: this.pc,
      pcHex: `0x${(0x1000 + this.pc * 4).toString(16).toUpperCase()}`,
      spHex: `0x${Math.max(0, this.sp).toString(16).toUpperCase()}`,
      memoryBaseHex: `0x${this.memoryBase.toString(16).toUpperCase()}`,
      memoryLimit: this.memoryLimit,
      regs: { AX: this.regs.AX, BX: this.regs.BX },
      priority: this.priority,
      originalPriority: this.originalPriority,
      arrival: this.arrival,
      burst: this.burst,
      remaining: this.remaining,
      cpu_time: this.cpu_time,
      start: this.start,
      finish: this.finish,
      ready_since: this.ready_since,
      wait_ticks: this.wait_ticks,
      historyCount: this.history.length,
    };
  }
}

/**
 * Factory creating completely fresh PCB instances for each simulation run.
 * @param {Array<{pid: string, arrival: number, burst: number, priority: number}>} dataset
 * @returns {PCB[]}
 */
export function createFreshPCBs(dataset) {
  return dataset.map((item) => new PCB(item));
}

/**
 * Interactive lifecycle demonstration script:
 * New → Ready → Running → Waiting → Ready → Running → Terminated
 * followed by an illegal attempt: Terminated → Running (must be BLOCKED).
 */
export const LIFECYCLE_DEMO_STEPS = Object.freeze([
  { to: PROCESS_STATES.READY, time: 0, note: 'Process arrives and is admitted to the Ready Queue.' },
  { to: PROCESS_STATES.RUNNING, time: 1, note: 'Scheduler dispatches the process to the CPU.' },
  { to: PROCESS_STATES.WAITING, time: 3, note: 'Process issues an I/O request and waits (demo step).' },
  { to: PROCESS_STATES.READY, time: 6, note: 'I/O operation completes; process re-enters Ready Queue.' },
  { to: PROCESS_STATES.RUNNING, time: 7, note: 'Process is re-dispatched to resume CPU execution.' },
  { to: PROCESS_STATES.TERMINATED, time: 10, note: 'All instructions finished; process terminates normally.' },
  { to: PROCESS_STATES.RUNNING, time: 11, note: 'Illegal transition test: attempting to dispatch a terminated process.' },
]);
