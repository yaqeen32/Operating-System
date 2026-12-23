/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Performance Metrics & Verification module.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

import { comparePid } from './dataset.js';

/**
 * Context Switch Convention:
 * - Count transitions strictly from one executed process to a DIFFERENT executed process.
 * - Do NOT count the initial CPU dispatch.
 * - Do NOT count transitions between a process and IDLE.
 *
 * @param {Array<{pid: string, isIdle: boolean}>} ganttSegments
 * @returns {number}
 */
export function countContextSwitches(ganttSegments) {
  let switches = 0;
  let lastProcessPid = null;

  for (const seg of ganttSegments) {
    if (seg.isIdle || seg.pid === 'IDLE') {
      continue;
    }
    if (lastProcessPid !== null && seg.pid !== lastProcessPid) {
      switches += 1;
    }
    lastProcessPid = seg.pid;
  }
  return switches;
}

/**
 * Calculates per-process and aggregate scheduling metrics from final PCB objects and Gantt timeline.
 *
 * Formulas:
 *   CT = Completion (Finish) Time
 *   TAT = CT - AT
 *   WT = TAT - BT
 *   RT = First CPU Start Time - AT
 *   NTAT = TAT / BT
 *   Avg WT = sum(WT) / N
 *   Avg TAT = sum(TAT) / N
 *   Avg RT = sum(RT) / N
 *   CPU Utilization % = (CPU Busy Time / Total Elapsed Time) * 100
 *   Throughput = Completed Processes / Total Elapsed Time
 *
 * @param {Array<object>} pcbs
 * @param {Array<{pid: string, start: number, end: number, duration: number, isIdle: boolean}>} gantt
 * @param {number} totalElapsedTime
 */
export function calculateMetrics(pcbs, gantt, totalElapsedTime) {
  const ordered = [...pcbs].sort((a, b) => comparePid(a.pid, b.pid));
  const n = ordered.length;

  const rows = ordered.map((p) => {
    const ct = p.finish;
    const tat = ct - p.arrival;
    const wt = tat - p.burst;
    const rt = p.start - p.arrival;
    const ntat = p.burst > 0 ? tat / p.burst : 1;
    return {
      pid: p.pid,
      arrival: p.arrival,
      burst: p.burst,
      priority: p.originalPriority ?? p.priority,
      effectivePriority: p.priority,
      start: p.start,
      ct,
      tat,
      wt,
      rt,
      ntat,
      waitTicks: p.wait_ticks ?? 0,
    };
  });

  const sumWT = rows.reduce((s, r) => s + r.wt, 0);
  const sumTAT = rows.reduce((s, r) => s + r.tat, 0);
  const sumRT = rows.reduce((s, r) => s + r.rt, 0);

  const cpuBusyTime = gantt
    .filter((seg) => !seg.isIdle)
    .reduce((s, seg) => s + (seg.end - seg.start), 0);
  const idleTime = Math.max(0, totalElapsedTime - cpuBusyTime);

  const contextSwitches = countContextSwitches(gantt);
  const safeTotal = totalElapsedTime > 0 ? totalElapsedTime : 1;

  return {
    rows,
    summary: {
      processCount: n,
      sumWT,
      sumTAT,
      sumRT,
      avgWT: n > 0 ? sumWT / n : 0,
      avgTAT: n > 0 ? sumTAT / n : 0,
      avgRT: n > 0 ? sumRT / n : 0,
      maxWT: n > 0 ? Math.max(...rows.map((r) => r.wt)) : 0,
      cpuBusyTime,
      idleTime,
      totalElapsedTime,
      cpuBusyPct: (cpuBusyTime / safeTotal) * 100,
      throughput: n / safeTotal,
      contextSwitches,
    },
  };
}

/**
 * Formats a floating number to fixed decimal places cleanly.
 * @param {number} value
 * @param {number} [decimals=2]
 * @returns {string}
 */
export function fmtNum(value, decimals = 2) {
  if (!Number.isFinite(value)) return '0.00';
  return Number(value).toFixed(decimals);
}

/**
 * Finds the best (lowest) Avg WT, Avg RT, and Avg TAT across comparison results.
 * @param {Array<object>} resultList
 */
export function findBestComparisonMetrics(resultList) {
  if (!resultList.length) {
    return { minAvgWT: 0, minAvgRT: 0, minAvgTAT: 0 };
  }
  const minAvgWT = Math.min(...resultList.map((r) => r.metrics.summary.avgWT));
  const minAvgRT = Math.min(...resultList.map((r) => r.metrics.summary.avgRT));
  const minAvgTAT = Math.min(...resultList.map((r) => r.metrics.summary.avgTAT));
  return { minAvgWT, minAvgRT, minAvgTAT };
}
