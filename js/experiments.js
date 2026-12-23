/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Experiments module: Priority Aging, Round Robin Quantum Sweep, and Automated Self-Test.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

import { COURSE_INFO, OFFICIAL_DATASET } from './dataset.js';
import { isLegalTransition, PCB, PROCESS_STATES } from './pcb.js';
import { runAllAlgorithms, runSchedulingAlgorithm } from './scheduler.js';
import { fmtNum } from './metrics.js';

/**
 * Experiment 1: Priority Aging in Preemptive Priority Scheduling.
 * Every `agingInterval` (default 5) ticks spent waiting in the Ready Queue improves priority by 1.
 * Lower priority number = higher priority; never drops below 1.
 * Does NOT mutate the active dataset.
 */
export function runAgingExperiment(dataset, agingInterval = COURSE_INFO.agingThreshold) {
  const before = runSchedulingAlgorithm('priority-p', dataset, {
    aging: false,
    label: 'Priority-P (Before Aging)',
  });

  const after = runSchedulingAlgorithm('priority-p', dataset, {
    aging: true,
    agingInterval,
    label: `Priority-P (With Aging, every ${agingInterval} ticks)`,
  });

  const afterMap = new Map(after.metrics.rows.map((r) => [r.pid, r]));
  const agingMap = new Map(after.agingSummary.map((s) => [s.pid, s]));

  const comparison = before.metrics.rows.map((bRow) => {
    const aRow = afterMap.get(bRow.pid);
    const ag = agingMap.get(bRow.pid);
    return {
      pid: bRow.pid,
      arrival: bRow.arrival,
      burst: bRow.burst,
      originalPriority: bRow.priority,
      minEffectivePriority: ag ? ag.minEffectivePriority : bRow.priority,
      finalEffectivePriority: ag ? ag.finalEffectivePriority : bRow.priority,
      agingSteps: ag ? ag.agingSteps : 0,
      beforeWT: bRow.wt,
      afterWT: aRow ? aRow.wt : bRow.wt,
      deltaWT: (aRow ? aRow.wt : bRow.wt) - bRow.wt,
      beforeCT: bRow.ct,
      afterCT: aRow ? aRow.ct : bRow.ct,
    };
  });

  const maxBeforeWT = Math.max(...comparison.map((c) => c.beforeWT));
  const maxAfterWT = Math.max(...comparison.map((c) => c.afterWT));
  const avgWTDelta = after.metrics.summary.avgWT - before.metrics.summary.avgWT;
  const anyOrderChanged =
    JSON.stringify(before.gantt.map((s) => `${s.pid}:${s.start}-${s.end}`)) !==
    JSON.stringify(after.gantt.map((s) => `${s.pid}:${s.start}-${s.end}`));
  const totalAgingEvents = after.agingLog.length;

  let analysis = '';
  if (anyOrderChanged && maxAfterWT < maxBeforeWT) {
    analysis = `Priority Aging directly mitigated starvation on this workload: maximum waiting time decreased from ${maxBeforeWT} to ${maxAfterWT} time units, and average waiting time shifted by ${fmtNum(avgWTDelta)} after ${totalAgingEvents} priority promotion events.`;
  } else if (anyOrderChanged) {
    analysis = `Priority Aging altered the actual execution sequence after ${totalAgingEvents} priority promotions, moving average waiting time from ${fmtNum(before.metrics.summary.avgWT)} to ${fmtNum(after.metrics.summary.avgWT)}.`;
  } else {
    analysis = `The scheduler recorded ${totalAgingEvents} effective priority promotions while processes waited in the Ready Queue; however, the dispatch order remained unchanged on this specific dataset because high-priority processes (Priority = 1) finished before aging crossed the tie threshold. Under a continuous stream of high-priority arrivals, aging guarantees bounded waiting by promoting starving processes up to priority 1.`;
  }

  return {
    agingInterval,
    before,
    after,
    comparison,
    agingLog: after.agingLog,
    summary: {
      beforeAvgWT: before.metrics.summary.avgWT,
      afterAvgWT: after.metrics.summary.avgWT,
      avgWTDelta,
      maxBeforeWT,
      maxAfterWT,
      anyOrderChanged,
      totalAgingEvents,
    },
    analysis,
  };
}

/**
 * Experiment 2: Round Robin Quantum Sweep across q = 1..8.
 */
export function runQuantumSweep(dataset, quantums = [1, 2, 3, 4, 5, 6, 7, 8]) {
  const rows = quantums.map((q) => {
    const res = runSchedulingAlgorithm('rr', dataset, { quantum: q });
    const s = res.metrics.summary;
    return {
      quantum: q,
      isDefault: q === COURSE_INFO.defaultQuantum,
      avgWT: s.avgWT,
      avgTAT: s.avgTAT,
      avgRT: s.avgRT,
      contextSwitches: s.contextSwitches,
      cpuBusyPct: s.cpuBusyPct,
      throughput: s.throughput,
      totalTime: res.totalTime,
      ganttSegments: res.gantt.length,
    };
  });

  const bestWT = rows.reduce((best, r) => (r.avgWT < best.avgWT ? r : best), rows[0]);
  const bestRT = rows.reduce((best, r) => (r.avgRT < best.avgRT ? r : best), rows[0]);
  const lowestCS = rows.reduce(
    (best, r) => (r.contextSwitches < best.contextSwitches ? r : best),
    rows[0]
  );

  return {
    quantums,
    rows,
    bestWTQuantum: bestWT?.quantum ?? 4,
    bestRTQuantum: bestRT?.quantum ?? 1,
    lowestCSQuantum: lowestCS?.quantum ?? 8,
  };
}

/**
 * Built-in verification suite validating scheduling invariants, PCB rules,
 * IDLE CPU handling, fresh PCB isolation, and metric formulas.
 */
export function runSelfTest() {
  const checks = [];
  const assert = (name, condition, detail = '') => {
    checks.push({ name, passed: Boolean(condition), detail });
  };

  // 1. Official dataset values
  assert(
    'Official Team Dataset integrity (5 processes, total BT = 34)',
    OFFICIAL_DATASET.length === 5 &&
      OFFICIAL_DATASET.reduce((s, p) => s + p.burst, 0) === 34,
    'P1(0,10,10), P2(2,2,1), P3(3,7,6), P4(3,11,5), P5(6,4,1)'
  );

  // 2. Legal & illegal PCB transitions
  const testPcb = new PCB({ pid: 'T1', arrival: 0, burst: 2, priority: 1 });
  const r1 = testPcb.move(PROCESS_STATES.READY, 0);
  const r2 = testPcb.move(PROCESS_STATES.RUNNING, 0);
  const r3 = testPcb.move(PROCESS_STATES.TERMINATED, 2);
  const bad = testPcb.move(PROCESS_STATES.RUNNING, 3);
  assert(
    'PCB enforces legal lifecycle & blocks Terminated → Running',
    r1.ok && r2.ok && r3.ok && bad.blocked && testPcb.state === PROCESS_STATES.TERMINATED,
    bad.message
  );

  assert(
    'Transition table rejects direct New → Running jump',
    !isLegalTransition(PROCESS_STATES.NEW, PROCESS_STATES.RUNNING),
    'New → Running properly rejected'
  );

  // 3. All 6 algorithms mathematically consistent on Official Dataset
  const allResults = runAllAlgorithms(OFFICIAL_DATASET, 4);
  for (const res of Object.values(allResults)) {
    const rowsOk = res.metrics.rows.every(
      (r) =>
        r.tat === r.ct - r.arrival &&
        r.wt === r.tat - r.burst &&
        r.rt === r.start - r.arrival &&
        r.wt >= 0 &&
        r.rt >= 0
    );
    const busyOk = res.metrics.summary.cpuBusyTime === 34;
    const ganttOk =
      res.gantt.reduce((s, seg) => s + (seg.end - seg.start), 0) === res.totalTime;
    assert(
      `Algorithm ${res.label} metrics & Gantt invariants`,
      rowsOk && busyOk && ganttOk,
      `AvgWT=${fmtNum(res.metrics.summary.avgWT)}, AvgTAT=${fmtNum(res.metrics.summary.avgTAT)}, CS=${res.metrics.summary.contextSwitches}`
    );
  }

  // 4. Verify FCFS tie-breaker (P3 and P4 both AT=3 -> P3 first)
  const fcfsOrder = allResults.fcfs.executionOrder.join(',');
  assert(
    'FCFS deterministic tie-breaking (P3 before P4 at AT=3)',
    fcfsOrder === 'P1,P2,P3,P4,P5',
    `Order: ${fcfsOrder}`
  );

  // 5. Idle time handling test on gapped dataset
  const gappedDataset = [
    { pid: 'P1', arrival: 2, burst: 3, priority: 1 },
    { pid: 'P2', arrival: 8, burst: 2, priority: 2 },
  ];
  const idleTest = runSchedulingAlgorithm('fcfs', gappedDataset);
  assert(
    'CPU IDLE handling & Context Switch excludes IDLE',
    idleTest.metrics.summary.idleTime === 5 &&
      idleTest.totalTime === 10 &&
      idleTest.metrics.summary.contextSwitches === 1 &&
      idleTest.gantt.some((seg) => seg.isIdle),
    `IdleTime=${idleTest.metrics.summary.idleTime}, CS=${idleTest.metrics.summary.contextSwitches}`
  );

  // 6. Aging & Quantum Sweep test
  const agingRes = runAgingExperiment(OFFICIAL_DATASET, 5);
  const sweepRes = runQuantumSweep(OFFICIAL_DATASET);
  assert(
    'Aging experiment preserves original priorities',
    agingRes.comparison.every(
      (c) => c.originalPriority === OFFICIAL_DATASET.find((p) => p.pid === c.pid).priority
    ),
    `Aging events logged: ${agingRes.agingLog.length}`
  );
  assert(
    'Quantum Sweep covers q = 1..8',
    sweepRes.rows.length === 8 &&
      sweepRes.rows.some((r) => r.quantum === 4 && r.isDefault),
    `Best WT: q=${sweepRes.bestWTQuantum}, Best RT: q=${sweepRes.bestRTQuantum}`
  );

  // 7. Fresh PCB isolation (re-running produces identical results)
  const secondRun = runSchedulingAlgorithm('rr', OFFICIAL_DATASET, { quantum: 4 });
  assert(
    'Fresh PCB isolation across repeated simulations',
    secondRun.metrics.summary.avgWT === allResults.rr.metrics.summary.avgWT &&
      secondRun.executionOrder.join(',') === allResults.rr.executionOrder.join(','),
    `Repeated RR q=4 AvgWT=${fmtNum(secondRun.metrics.summary.avgWT)}`
  );

  return {
    passedCount: checks.filter((c) => c.passed).length,
    totalCount: checks.length,
    allPassed: checks.every((c) => c.passed),
    checks,
  };
}
