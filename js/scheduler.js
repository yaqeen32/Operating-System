/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Tick-based Single-Core CPU Scheduling Engine.
 * Each algorithm has its own dedicated exported JavaScript function so the
 * Algorithm Details view displays the ACTUAL live source code executed.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

import { comparePid, COURSE_INFO, validateDataset, validateQuantum } from './dataset.js';
import { createFreshPCBs, PROCESS_STATES } from './pcb.js';
import { calculateMetrics } from './metrics.js';

export const ALGORITHMS = Object.freeze([
  {
    id: 'fcfs',
    code: 'FCFS',
    name: 'First-Come, First-Served',
    type: 'Non-preemptive',
    fnName: 'scheduleFCFS',
    shortDesc: 'Runs ready processes strictly in arrival order until each finishes.',
    selectionRule: 'Lowest arrival time (ready_since, then arrival).',
    preemption: 'None — once dispatched, the process holds the CPU until completion.',
    tieBreaking: 'Lowest numeric PID order (e.g., P3 before P4).',
  },
  {
    id: 'sjf',
    code: 'SJF',
    name: 'Shortest Job First',
    type: 'Non-preemptive',
    fnName: 'scheduleSJF',
    shortDesc: 'Picks the ready process with the smallest total CPU burst time.',
    selectionRule: 'Minimum burst time (BT) among processes currently in Ready state.',
    preemption: 'None — running process completes its full CPU burst.',
    tieBreaking: 'Earliest Ready entry time, then earliest arrival, then PID.',
  },
  {
    id: 'srtf',
    code: 'SRTF',
    name: 'Shortest Remaining Time First',
    type: 'Preemptive',
    fnName: 'scheduleSRTF',
    shortDesc: 'Preemptive SJF that always executes the process with least remaining time.',
    selectionRule: 'Minimum remaining burst time checked at every 1 ms tick.',
    preemption: 'Preempts only if a Ready process has strictly less remaining time.',
    tieBreaking: 'Keeps running process on ties; otherwise ready_since, arrival, then PID.',
  },
  {
    id: 'priority',
    code: 'Priority',
    name: 'Priority Scheduling',
    type: 'Non-preemptive',
    fnName: 'schedulePriority',
    shortDesc: 'Selects the ready process with the highest importance (lowest priority number).',
    selectionRule: 'Lowest numeric priority value (1 is highest priority).',
    preemption: 'None — running process finishes before the next selection.',
    tieBreaking: 'Earliest Ready entry time, then earliest arrival, then PID.',
  },
  {
    id: 'priority-p',
    code: 'Priority-P',
    name: 'Preemptive Priority',
    type: 'Preemptive',
    fnName: 'schedulePriorityPreemptive',
    shortDesc: 'Interrupts the running process when a higher-priority process arrives.',
    selectionRule: 'Lowest numeric priority value checked at every 1 ms tick (supports optional Aging).',
    preemption: 'Preempts only when a Ready process has a strictly smaller priority number.',
    tieBreaking: 'Keeps running process on ties; otherwise ready_since, arrival, then PID.',
  },
  {
    id: 'rr',
    code: 'Round Robin',
    name: 'Round Robin',
    type: 'Preemptive',
    fnName: 'scheduleRoundRobin',
    shortDesc: 'Shares the CPU fairly using a fixed time quantum (q) in a FIFO queue.',
    selectionRule: 'Dequeues the front process from the circular FIFO Ready Queue.',
    preemption: 'Preempts when the running process consumes q time units without finishing.',
    tieBreaking: 'New arrivals at tick t enter the queue before the expired process is re-queued.',
  },
]);

export function getAlgorithmMeta(algorithmId) {
  return ALGORITHMS.find((a) => a.id === algorithmId) || ALGORITHMS[0];
}

/**
 * Merges consecutive per-tick timeline entries into compact Gantt segments.
 */
function buildGanttSegments(ticks) {
  const segments = [];
  for (const tick of ticks) {
    const prev = segments[segments.length - 1];
    if (prev && prev.pid === tick.pid && prev.isIdle === tick.isIdle && prev.end === tick.time) {
      prev.end = tick.time + 1;
      prev.duration = prev.end - prev.start;
    } else {
      segments.push({
        pid: tick.pid,
        start: tick.time,
        end: tick.time + 1,
        duration: 1,
        isIdle: tick.isIdle,
      });
    }
  }
  return segments;
}

/**
 * Shared tick-by-tick simulator for policy-key algorithms (FCFS, SJF, SRTF, Priority, Priority-P).
 * Mirrors Step 4B of the Phase 1 template: each algorithm supplies only its ranking comparator.
 */
function simulateByPolicy(dataset, compareFn, config) {
  const validDs = validateDataset(dataset);
  if (!validDs.valid) {
    throw new Error(validDs.errors.join(' '));
  }

  const pcbs = createFreshPCBs(validDs.normalized);
  const totalProcesses = pcbs.length;
  const maxArrival = Math.max(...pcbs.map((p) => p.arrival));
  const totalBurst = pcbs.reduce((sum, p) => sum + p.burst, 0);
  const MAX_TICKS = Math.max(500, maxArrival + totalBurst + 100);

  const preemptive = Boolean(config.preemptive);
  const agingEnabled = Boolean(config.aging && config.id === 'priority-p');
  const agingInterval = Number(config.agingInterval ?? COURSE_INFO.agingThreshold);

  const ticks = [];
  const log = [];
  const agingLog = [];
  const executionOrder = [];
  const arrivedSet = new Set();
  const readyQueue = [];
  const agingHistory = {};

  pcbs.forEach((p) => {
    agingHistory[p.pid] = {
      pid: p.pid,
      originalPriority: p.originalPriority,
      finalEffectivePriority: p.priority,
      minEffectivePriority: p.priority,
      agingSteps: 0,
      totalReadyWait: 0,
    };
  });

  let current = null;
  let time = 0;
  let completed = 0;

  while (completed < totalProcesses && time < MAX_TICKS) {
    // 1. Admit arriving processes (New -> Ready)
    const arrivals = pcbs
      .filter((p) => !arrivedSet.has(p.pid) && p.arrival <= time)
      .sort((a, b) => (a.arrival !== b.arrival ? a.arrival - b.arrival : comparePid(a.pid, b.pid)));

    for (const p of arrivals) {
      arrivedSet.add(p.pid);
      p.move(PROCESS_STATES.READY, time, 'Process admitted into Ready Queue.');
      readyQueue.push(p);
      log.push({ time, type: 'ARRIVAL', pid: p.pid, reason: `${p.pid} arrived (BT=${p.burst}, PR=${p.priority}).` });
    }

    // 2. Select best candidate (keep running process on ties during preemption)
    if (readyQueue.length > 0 && (!current || preemptive)) {
      const candidates = [...readyQueue].sort(compareFn);
      const best = candidates[0];

      if (!current) {
        readyQueue.splice(readyQueue.indexOf(best), 1);
        current = best;
        current.move(PROCESS_STATES.RUNNING, time, `Dispatched by ${config.code}.`);
        executionOrder.push(current.pid);
        log.push({ time, type: 'DISPATCH', pid: current.pid, reason: `Selected ${current.pid} by ${config.code}.` });
      } else if (preemptive && compareFn(best, current) < 0) {
        const prev = current;
        prev.move(PROCESS_STATES.READY, time, `Preempted by ${best.pid}.`);
        readyQueue.push(prev);
        readyQueue.splice(readyQueue.indexOf(best), 1);
        current = best;
        current.move(PROCESS_STATES.RUNNING, time, `Preempted ${prev.pid}.`);
        executionOrder.push(current.pid);
        log.push({ time, type: 'PREEMPT', pid: current.pid, reason: `${current.pid} preempted ${prev.pid}.` });
      }
    }

    // 3. Execute 1 tick on CPU (or record IDLE)
    if (current) {
      current.executeTick(time);
      ticks.push({ time, pid: current.pid, isIdle: false });
    } else {
      ticks.push({ time, pid: 'IDLE', isIdle: true });
      if (!ticks[ticks.length - 2] || !ticks[ticks.length - 2].isIdle) {
        log.push({ time, type: 'IDLE', pid: 'IDLE', reason: 'CPU idle — Ready Queue is empty.' });
      }
    }

    // 4. Track Ready Queue waiting ticks (and optional Aging)
    for (const waiter of readyQueue) {
      waiter.wait_ticks += 1;
      agingHistory[waiter.pid].totalReadyWait += 1;
      if (agingEnabled && waiter.wait_ticks % agingInterval === 0 && waiter.priority > 1) {
        const before = waiter.priority;
        waiter.priority = Math.max(1, waiter.priority - 1);
        agingHistory[waiter.pid].agingSteps += 1;
        agingHistory[waiter.pid].finalEffectivePriority = waiter.priority;
        agingHistory[waiter.pid].minEffectivePriority = Math.min(agingHistory[waiter.pid].minEffectivePriority, waiter.priority);
        agingLog.push({
          time: time + 1,
          pid: waiter.pid,
          waitedTicks: waiter.wait_ticks,
          beforePriority: before,
          afterPriority: waiter.priority,
          originalPriority: waiter.originalPriority,
        });
        log.push({ time: time + 1, type: 'AGING', pid: waiter.pid, reason: `Priority improved ${before} -> ${waiter.priority} after ${waiter.wait_ticks} wait ticks.` });
      }
    }

    time += 1;

    // 5. Terminate process if remaining burst reaches 0
    if (current && current.remaining === 0) {
      current.move(PROCESS_STATES.TERMINATED, time, 'Process finished execution.');
      completed += 1;
      log.push({ time, type: 'COMPLETE', pid: current.pid, reason: `${current.pid} terminated (CT=${time}, TAT=${time - current.arrival}, WT=${time - current.arrival - current.burst}).` });
      current = null;
    }
  }

  const gantt = buildGanttSegments(ticks);
  const metrics = calculateMetrics(pcbs, gantt, time);

  return {
    algorithmId: config.id,
    code: config.code,
    label: config.label || (agingEnabled ? 'Priority-P (With Aging)' : config.code),
    name: config.name,
    type: config.type,
    quantum: null,
    agingEnabled,
    agingInterval: agingEnabled ? agingInterval : null,
    totalTime: time,
    pcbs: pcbs.map((p) => p.toSnapshot()),
    pcbHistories: pcbs.map((p) => ({ pid: p.pid, history: p.history })),
    gantt,
    ticks,
    executionOrder,
    log,
    agingLog,
    agingSummary: Object.values(agingHistory).sort((a, b) => comparePid(a.pid, b.pid)),
    metrics,
  };
}

/**
 * 1. FCFS — First-Come, First-Served (Non-preemptive)
 * Selects the process with the earliest Ready entry time (ties broken by PID).
 */
export function scheduleFCFS(dataset, options = {}) {
  const compare = (a, b) => {
    const rsA = a.ready_since ?? a.arrival;
    const rsB = b.ready_since ?? b.arrival;
    if (rsA !== rsB) return rsA - rsB;
    return comparePid(a.pid, b.pid);
  };
  return simulateByPolicy(dataset, compare, {
    id: 'fcfs',
    code: 'FCFS',
    name: 'First-Come, First-Served',
    type: 'Non-preemptive',
    preemptive: false,
    label: options.label,
  });
}

/**
 * 2. SJF — Shortest Job First (Non-preemptive)
 * Selects the ready process with the smallest total CPU burst time (BT).
 */
export function scheduleSJF(dataset, options = {}) {
  const compare = (a, b) => {
    if (a.burst !== b.burst) return a.burst - b.burst;
    const rsA = a.ready_since ?? a.arrival;
    const rsB = b.ready_since ?? b.arrival;
    if (rsA !== rsB) return rsA - rsB;
    return comparePid(a.pid, b.pid);
  };
  return simulateByPolicy(dataset, compare, {
    id: 'sjf',
    code: 'SJF',
    name: 'Shortest Job First',
    type: 'Non-preemptive',
    preemptive: false,
    label: options.label,
  });
}

/**
 * 3. SRTF — Shortest Remaining Time First (Preemptive SJF)
 * Preempts the running process if a ready process has strictly less remaining time.
 */
export function scheduleSRTF(dataset, options = {}) {
  const compare = (a, b) => {
    if (a.remaining !== b.remaining) return a.remaining - b.remaining;
    const rsA = a.ready_since ?? a.arrival;
    const rsB = b.ready_since ?? b.arrival;
    if (rsA !== rsB) return rsA - rsB;
    return comparePid(a.pid, b.pid);
  };
  return simulateByPolicy(dataset, compare, {
    id: 'srtf',
    code: 'SRTF',
    name: 'Shortest Remaining Time First',
    type: 'Preemptive',
    preemptive: true,
    label: options.label,
  });
}

/**
 * 4. Priority — Non-preemptive Priority Scheduling
 * Lower numeric value means higher priority (minimum 1).
 */
export function schedulePriority(dataset, options = {}) {
  const compare = (a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const rsA = a.ready_since ?? a.arrival;
    const rsB = b.ready_since ?? b.arrival;
    if (rsA !== rsB) return rsA - rsB;
    return comparePid(a.pid, b.pid);
  };
  return simulateByPolicy(dataset, compare, {
    id: 'priority',
    code: 'Priority',
    name: 'Priority Scheduling',
    type: 'Non-preemptive',
    preemptive: false,
    label: options.label,
  });
}

/**
 * 5. Priority-P — Preemptive Priority Scheduling (with optional Aging)
 * Preempts if a ready process holds a strictly smaller priority number.
 */
export function schedulePriorityPreemptive(dataset, options = {}) {
  const compare = (a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const rsA = a.ready_since ?? a.arrival;
    const rsB = b.ready_since ?? b.arrival;
    if (rsA !== rsB) return rsA - rsB;
    return comparePid(a.pid, b.pid);
  };
  return simulateByPolicy(dataset, compare, {
    id: 'priority-p',
    code: 'Priority-P',
    name: 'Preemptive Priority',
    type: 'Preemptive',
    preemptive: true,
    aging: Boolean(options.aging),
    agingInterval: options.agingInterval ?? COURSE_INFO.agingThreshold,
    label: options.label,
  });
}

/**
 * 6. Round Robin — Preemptive FIFO Queue with Time Quantum (q)
 * Newly arriving processes at tick t join the queue before the expired process is re-queued.
 */
export function scheduleRoundRobin(dataset, options = {}) {
  const validDs = validateDataset(dataset);
  if (!validDs.valid) {
    throw new Error(validDs.errors.join(' '));
  }

  const quantum = validateQuantum(options.quantum ?? COURSE_INFO.defaultQuantum).value;
  const pcbs = createFreshPCBs(validDs.normalized);
  const queue = [];
  const arrived = new Set();
  const ticks = [];
  const log = [];
  const executionOrder = [];
  let time = 0;
  let completed = 0;

  const admitArrivals = (t) => {
    const newcomers = pcbs
      .filter((p) => !arrived.has(p.pid) && p.arrival <= t)
      .sort((a, b) => (a.arrival !== b.arrival ? a.arrival - b.arrival : comparePid(a.pid, b.pid)));
    for (const p of newcomers) {
      arrived.add(p.pid);
      p.move(PROCESS_STATES.READY, t, 'Arrived into FIFO Ready Queue.');
      queue.push(p);
      log.push({ time: t, type: 'ARRIVAL', pid: p.pid, reason: `${p.pid} entered FIFO queue (BT=${p.burst}).` });
    }
  };

  while (completed < pcbs.length) {
    admitArrivals(time);
    if (queue.length === 0) {
      ticks.push({ time, pid: 'IDLE', isIdle: true });
      if (!ticks[ticks.length - 2] || !ticks[ticks.length - 2].isIdle) {
        log.push({ time, type: 'IDLE', pid: 'IDLE', reason: 'CPU idle — FIFO queue is empty.' });
      }
      time += 1;
      continue;
    }

    const current = queue.shift();
    current.move(PROCESS_STATES.RUNNING, time, `Dispatched from front of FIFO queue (q=${quantum}).`);
    executionOrder.push(current.pid);
    log.push({ time, type: 'DISPATCH', pid: current.pid, reason: `Dispatched ${current.pid} (q=${quantum}, rem=${current.remaining}).` });

    const slice = Math.min(quantum, current.remaining);
    for (let step = 0; step < slice; step += 1) {
      current.executeTick(time);
      ticks.push({ time, pid: current.pid, isIdle: false });
      for (const waiter of queue) waiter.wait_ticks += 1;
      time += 1;
      admitArrivals(time);
    }

    if (current.remaining === 0) {
      current.move(PROCESS_STATES.TERMINATED, time, 'Process finished execution.');
      completed += 1;
      log.push({ time, type: 'COMPLETE', pid: current.pid, reason: `${current.pid} terminated (CT=${time}).` });
    } else {
      current.move(PROCESS_STATES.READY, time, `Quantum q=${quantum} expired; re-queued.`);
      queue.push(current);
      log.push({ time, type: 'PREEMPT', pid: current.pid, reason: `Quantum expired for ${current.pid}; rem=${current.remaining}.` });
    }
  }

  const gantt = buildGanttSegments(ticks);
  const metrics = calculateMetrics(pcbs, gantt, time);

  return {
    algorithmId: 'rr',
    code: 'RR',
    label: options.label || `Round Robin (q=${quantum})`,
    name: 'Round Robin',
    type: 'Preemptive',
    quantum,
    agingEnabled: false,
    agingInterval: null,
    totalTime: time,
    pcbs: pcbs.map((p) => p.toSnapshot()),
    pcbHistories: pcbs.map((p) => ({ pid: p.pid, history: p.history })),
    gantt,
    ticks,
    executionOrder,
    log,
    agingLog: [],
    agingSummary: [],
    metrics,
  };
}

const ALGORITHM_FUNCTIONS = Object.freeze({
  fcfs: scheduleFCFS,
  sjf: scheduleSJF,
  srtf: scheduleSRTF,
  priority: schedulePriority,
  'priority-p': schedulePriorityPreemptive,
  rr: scheduleRoundRobin,
});

/**
 * Dispatches the chosen algorithm using its dedicated exported JavaScript function.
 */
export function runSchedulingAlgorithm(algorithmId, dataset, options = {}) {
  const fn = ALGORITHM_FUNCTIONS[algorithmId] || scheduleFCFS;
  return fn(dataset, options);
}

/**
 * Returns the ACTUAL live JavaScript source code of the selected algorithm function
 * directly from the runtime module (never a stale or duplicate copy).
 */
export function getAlgorithmSource(algorithmId) {
  const fn = ALGORITHM_FUNCTIONS[algorithmId] || scheduleFCFS;
  return {
    fnName: fn.name,
    code: fn.toString(),
  };
}

/**
 * Returns the ACTUAL live JavaScript source code of the shared policy simulation loop
 * used by FCFS, SJF, SRTF, Priority, and Priority-P.
 */
export function getSharedEngineSource() {
  return {
    fnName: simulateByPolicy.name,
    code: simulateByPolicy.toString(),
  };
}

/**
 * Runs all six mandatory scheduling algorithms on fresh PCB instances from the same dataset.
 */
export function runAllAlgorithms(dataset, quantum = COURSE_INFO.defaultQuantum) {
  const results = {};
  for (const algo of ALGORITHMS) {
    results[algo.id] = runSchedulingAlgorithm(algo.id, dataset, { quantum });
  }
  return results;
}
