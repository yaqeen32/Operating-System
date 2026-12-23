/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * Main application controller — pure Vanilla JavaScript (ES6+).
 * English (LTR) only. No frameworks, no build step required.
 */

import {
  cloneDataset,
  COURSE_INFO,
  DATASET_PRESETS,
  generateNextPid,
  getOfficialDatasetClone,
  getProcessColor,
  isOfficialDataset,
  validateDataset,
  validateQuantum,
} from './dataset.js';
import {
  LEGAL_TRANSITION_EDGES,
  LIFECYCLE_DEMO_STEPS,
  PCB,
  PROCESS_STATES,
} from './pcb.js';
import {
  ALGORITHMS,
  getAlgorithmMeta,
  getAlgorithmSource,
  getSharedEngineSource,
  runAllAlgorithms,
  runSchedulingAlgorithm,
} from './scheduler.js';
import { findBestComparisonMetrics, fmtNum } from './metrics.js';
import {
  buildLegendHTML,
  downloadCanvasAsPNG,
  renderAgingComparisonChart,
  renderAlgorithmComparisonChart,
  renderGanttChart,
  renderQuantumSweepChart,
} from './charts.js';
import { runAgingExperiment, runQuantumSweep, runSelfTest } from './experiments.js';
import {
  loadChecklistState,
  loadSavedState,
  saveChecklistState,
  saveState,
} from './storage.js';

const SUBMISSION_ITEMS = Object.freeze([
  { id: 'selftest', label: 'All automated self-tests pass with zero errors.' },
  { id: 'pcb-demo', label: 'State transitions demo and BLOCKED illegal transition verified (New → Running / Terminated → Running).' },
  { id: 'fcfs-gantt', label: 'FCFS metrics table and Canvas Gantt chart verified and exported (or printed).' },
  { id: 'all-compare', label: 'All six scheduling algorithms comparison table and stacked Gantt charts reviewed.' },
  { id: 'improvements', label: 'Priority Aging and Round Robin Quantum Sweep (q = 1..8) results analyzed.' },
  { id: 'recommendation', label: 'Written justification prepared choosing the best algorithm for interactive vs. batch workloads.' },
]);

const saved = loadSavedState();

const state = {
  view: 'algorithms',
  dataset:
    saved?.dataset && validateDataset(saved.dataset).valid
      ? cloneDataset(saved.dataset)
      : getOfficialDatasetClone(),
  quantum:
    saved?.quantum && validateQuantum(saved.quantum).valid
      ? Number(saved.quantum)
      : COURSE_INFO.defaultQuantum,
  selectedAlgoId: saved?.selectedAlgoId || 'fcfs',
  agingEnabled: false,
  agingInterval: COURSE_INFO.agingThreshold,
  compareMetric: 'avgWT',
  pcbAlgoId: 'fcfs',
  currentResult: null,
  ganttHitRegions: [],
  selectedSegmentIdx: null,
  showEngineCode: false,
  lifecyclePcb: null,
  lifecycleLines: [],
  lifecycleActiveState: PROCESS_STATES.NEW,
  checklist: loadChecklistState(),
  draftDataset: null,
};

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const container = $('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}

function persistState() {
  saveState({
    dataset: state.dataset,
    quantum: state.quantum,
    selectedAlgoId: state.selectedAlgoId,
  });
}

function activeDatasetLabel() {
  if (isOfficialDataset(state.dataset)) return 'Official Team Dataset';
  for (const preset of DATASET_PRESETS) {
    if (
      preset.processes.length === state.dataset.length &&
      preset.processes.every(
        (p, i) =>
          p.pid === state.dataset[i].pid &&
          Number(p.arrival) === Number(state.dataset[i].arrival) &&
          Number(p.burst) === Number(state.dataset[i].burst) &&
          Number(p.priority) === Number(state.dataset[i].priority)
      )
    ) {
      return preset.name;
    }
  }
  return 'Custom Dataset';
}

function formatGanttText(gantt) {
  return `|${gantt.map((s) => `${s.pid} ${s.start}-${s.end}`).join(' |')} |`;
}

function buildTerminalReport(result) {
  const rows = result.metrics.rows;
  const s = result.metrics.summary;
  const pad = (val, w) => String(val).padEnd(w, ' ');
  const lpad = (val, w) => String(val).padStart(w, ' ');

  const lines = [
    `== ${result.label} ==`,
    `${pad('PID', 5)} ${lpad('AT', 3)} ${lpad('BT', 3)} ${lpad('CT', 3)} ${lpad('TAT', 4)} ${lpad('WT', 3)} ${lpad('RT', 3)}`,
    ...rows.map(
      (r) =>
        `${pad(r.pid, 5)} ${lpad(r.arrival, 3)} ${lpad(r.burst, 3)} ${lpad(r.ct, 3)} ${lpad(r.tat, 4)} ${lpad(r.wt, 3)} ${lpad(r.rt, 3)}`
    ),
    `Avg TAT=${fmtNum(s.avgTAT)}  WT=${fmtNum(s.avgWT)}  RT=${fmtNum(s.avgRT)}`,
    `CPU busy ${fmtNum(s.cpuBusyPct, 1)}%, context switches ${s.contextSwitches}`,
    `Gantt: ${formatGanttText(result.gantt)}`,
  ];
  return lines.join('\n');
}

/* ================================================================
   VIEW SWITCHING
   ================================================================ */
function switchView(viewName) {
  state.view = viewName;

  document.querySelectorAll('.view').forEach((el) => {
    el.classList.toggle('active', el.id === `view-${viewName}`);
  });

  // Highlight matching top nav item (Algorithm Details keeps Algorithms active)
  const navTarget = viewName === 'details' ? 'algorithms' : viewName;
  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === navTarget);
  });

  window.scrollTo({ top: 0, behavior: 'auto' });

  if (viewName === 'algorithms') renderAlgorithmsLanding();
  else if (viewName === 'details') renderAlgorithmDetails();
  else if (viewName === 'dataset') renderDatasetEditor();
  else if (viewName === 'pcb') renderPcbView();
  else if (viewName === 'comparison') renderComparisonView();
  else if (viewName === 'report') renderReportView();
}

/* ================================================================
   1. ALGORITHMS LANDING PAGE (Default View — Six Simple Cards)
   ================================================================ */
function renderAlgorithmsLanding() {
  const note = $('landingDatasetNote');
  if (note) {
    const totalBt = state.dataset.reduce((sum, p) => sum + Number(p.burst), 0);
    note.textContent = `${activeDatasetLabel()} · ${state.dataset.length} processes · Total BT = ${totalBt}`;
  }

  const grid = $('algorithmCardsGrid');
  if (!grid) return;

  grid.innerHTML = ALGORITHMS.map((algo) => {
    const typeLabel = algo.id === 'rr' ? `Preemptive (q=${state.quantum})` : algo.type;
    const isPreemptive = algo.type === 'Preemptive';
    return `
      <button type="button" class="algo-card" data-algo-id="${escapeHtml(algo.id)}">
        <div>
          <div class="algo-card-top">
            <div>
              <div class="algo-card-title">${escapeHtml(algo.code)}</div>
              <div class="algo-card-subtitle">${escapeHtml(algo.name)}</div>
            </div>
            <span class="type-tag ${isPreemptive ? 'preemptive' : ''}">${escapeHtml(typeLabel)}</span>
          </div>
          <p class="algo-card-desc">${escapeHtml(algo.shortDesc)}</p>
        </div>
        <span class="algo-card-action">View Details &rarr;</span>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('.algo-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.selectedAlgoId = card.dataset.algoId;
      state.agingEnabled = false;
      state.selectedSegmentIdx = null;
      state.showEngineCode = false;
      persistState();
      switchView('details');
    });
  });
}

/* ================================================================
   2. ALGORITHM DETAILS VIEW
   ================================================================ */
function executeSelectedAlgorithm() {
  const algo = getAlgorithmMeta(state.selectedAlgoId);
  const options = {};
  if (algo.id === 'rr') {
    options.quantum = state.quantum;
  }
  if (algo.id === 'priority-p') {
    options.aging = state.agingEnabled;
    options.agingInterval = state.agingInterval;
  }
  state.currentResult = runSchedulingAlgorithm(algo.id, state.dataset, options);
  return state.currentResult;
}

function renderAlgorithmDetails() {
  const algo = getAlgorithmMeta(state.selectedAlgoId);
  const result = executeSelectedAlgorithm();

  // Toolbar controls visibility
  const qWrap = $('detailsQuantumWrap');
  const qInput = $('detailsQuantumInput');
  qWrap.hidden = algo.id !== 'rr';
  qInput.value = String(state.quantum);

  const agingWrap = $('detailsAgingWrap');
  const agingToggle = $('detailsAgingToggle');
  agingWrap.hidden = algo.id !== 'priority-p';
  agingToggle.checked = state.agingEnabled;

  // A. Overview
  $('detailsTitle').textContent = algo.id === 'rr' ? `${algo.code} (q=${state.quantum})` : algo.code;
  $('detailsFullName').textContent = algo.name;
  const tag = $('detailsTypeTag');
  tag.textContent = algo.id === 'rr' ? `Preemptive (q=${state.quantum})` : algo.type;
  tag.classList.toggle('preemptive', algo.type === 'Preemptive');

  $('detailsShortDesc').textContent = algo.shortDesc;
  $('detailsSelectionRule').textContent = algo.selectionRule;
  $('detailsPreemption').textContent = algo.preemption;
  $('detailsTieBreaking').textContent = algo.tieBreaking;

  // B. Actual JavaScript Implementation (live fn.toString())
  const src = getAlgorithmSource(algo.id);
  $('codePanelTitle').textContent = `js/scheduler.js — ${src.fnName}()`;
  $('algorithmCodeBlock').querySelector('code').textContent = src.code;

  const toggleBtn = $('toggleEngineCodeBtn');
  const drawer = $('engineCodeDrawer');
  const usesSharedEngine = algo.id !== 'rr';
  toggleBtn.hidden = !usesSharedEngine;
  if (usesSharedEngine) {
    const engineSrc = getSharedEngineSource();
    $('engineCodeBlock').querySelector('code').textContent = engineSrc.code;
    drawer.hidden = !state.showEngineCode;
    toggleBtn.textContent = state.showEngineCode
      ? 'Hide simulateByPolicy()'
      : 'Show simulateByPolicy()';
  } else {
    drawer.hidden = true;
  }

  // C. Execution Gantt Chart (directly below code panel)
  const canvas = $('detailsGanttCanvas');
  state.ganttHitRegions = renderGanttChart(canvas, result, {
    selectedIndex: state.selectedSegmentIdx,
  });
  $('detailsGanttLegend').innerHTML = buildLegendHTML(
    state.dataset,
    result.gantt.some((s) => s.isIdle)
  );
  updateSegmentReadout();

  // D. Process Metrics Table
  const tbody = $('detailsMetricsBody');
  tbody.innerHTML = result.metrics.rows
    .map(
      (r) => `
      <tr>
        <td class="mono"><span class="color-dot" style="background:${getProcessColor(r.pid)};margin-right:8px;"></span>${escapeHtml(r.pid)}</td>
        <td class="mono">${r.arrival}</td>
        <td class="mono">${r.burst}</td>
        <td class="mono">${r.priority}</td>
        <td class="mono">${r.ct}</td>
        <td class="mono">${r.tat}</td>
        <td class="mono">${r.wt}</td>
        <td class="mono">${r.rt}</td>
      </tr>`
    )
    .join('');

  const s = result.metrics.summary;
  $('detailsMetricsSummary').innerHTML = `
    <div class="summary-item"><span>Avg WT</span><strong>${fmtNum(s.avgWT)}</strong></div>
    <div class="summary-item"><span>Avg TAT</span><strong>${fmtNum(s.avgTAT)}</strong></div>
    <div class="summary-item"><span>Avg RT</span><strong>${fmtNum(s.avgRT)}</strong></div>
    <div class="summary-item"><span>CPU Busy</span><strong>${fmtNum(s.cpuBusyPct, 1)}%</strong></div>
    <div class="summary-item"><span>Context Switches</span><strong>${s.contextSwitches}</strong></div>
  `;

  $('detailsTerminalOutput').textContent = buildTerminalReport(result);
}

function updateSegmentReadout() {
  const el = $('ganttSegmentReadout');
  if (!el) return;
  if (
    state.selectedSegmentIdx === null ||
    !state.currentResult ||
    !state.currentResult.gantt[state.selectedSegmentIdx]
  ) {
    el.textContent = 'Click any Gantt segment to inspect its start, end, and duration.';
    return;
  }
  const seg = state.currentResult.gantt[state.selectedSegmentIdx];
  el.textContent = `${seg.pid}: start=${seg.start}, end=${seg.end}, duration=${seg.duration} ms`;
}

/* ================================================================
   3. PROCESSES DATASET VIEW
   ================================================================ */
function renderDatasetEditor() {
  if (!state.draftDataset) {
    state.draftDataset = cloneDataset(state.dataset);
  }

  const presetSelect = $('presetSelect');
  presetSelect.innerHTML = DATASET_PRESETS.map(
    (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`
  ).join('');

  $('datasetQuantumInput').value = String(state.quantum);
  renderDatasetRows();
}

function renderDatasetRows() {
  const tbody = $('datasetTableBody');
  tbody.innerHTML = state.draftDataset
    .map(
      (p, idx) => `
      <tr>
        <td><span class="color-dot" style="background:${getProcessColor(p.pid)}"></span></td>
        <td><input type="text" class="mono ds-pid" data-idx="${idx}" value="${escapeHtml(p.pid)}" style="width:92px;" aria-label="Process ID row ${idx + 1}" /></td>
        <td><input type="number" class="ds-at" data-idx="${idx}" min="0" step="1" value="${escapeHtml(p.arrival)}" aria-label="Arrival time row ${idx + 1}" /></td>
        <td><input type="number" class="ds-bt" data-idx="${idx}" min="1" step="1" value="${escapeHtml(p.burst)}" aria-label="Burst time row ${idx + 1}" /></td>
        <td><input type="number" class="ds-pr" data-idx="${idx}" min="1" step="1" value="${escapeHtml(p.priority)}" aria-label="Priority row ${idx + 1}" /></td>
        <td><button type="button" class="btn btn-danger-outline btn-sm ds-remove" data-idx="${idx}">Remove</button></td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('input').forEach((input) => {
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.idx);
      const row = state.draftDataset[idx];
      if (!row) return;
      if (input.classList.contains('ds-pid')) row.pid = input.value.trim().toUpperCase();
      if (input.classList.contains('ds-at')) row.arrival = input.value === '' ? '' : Number(input.value);
      if (input.classList.contains('ds-bt')) row.burst = input.value === '' ? '' : Number(input.value);
      if (input.classList.contains('ds-pr')) row.priority = input.value === '' ? '' : Number(input.value);
    });
  });

  tbody.querySelectorAll('.ds-remove').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.draftDataset.length <= 1) {
        showToast('The dataset must contain at least one process.', 'error');
        return;
      }
      state.draftDataset.splice(Number(btn.dataset.idx), 1);
      renderDatasetRows();
    });
  });
}

function showDatasetErrors(errors) {
  const box = $('datasetValidationBox');
  if (!errors.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  box.innerHTML = `<ul>${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`;
}

/* ================================================================
   4. PCB & STATE MACHINE VIEW
   ================================================================ */
function drawFiveStateDiagram(canvas, activeState = PROCESS_STATES.NEW) {
  if (!canvas) return;
  const parentW = canvas.parentElement ? canvas.parentElement.clientWidth - 4 : 780;
  const logicalW = Math.max(660, parentW);
  const logicalH = 290;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  canvas.style.width = `${logicalW}px`;
  canvas.style.height = `${logicalH}px`;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalW, logicalH);

  const boxW = Math.min(138, (logicalW - 140) / 4);
  const boxH = 54;
  const gap = (logicalW - 48 - boxW * 4) / 3;
  const startX = 24;
  const topY = 92;
  const waitY = 204;

  const nodes = {
    [PROCESS_STATES.NEW]: { x: startX, y: topY, fill: '#475569' },
    [PROCESS_STATES.READY]: { x: startX + (boxW + gap), y: topY, fill: '#1e6b8a' },
    [PROCESS_STATES.RUNNING]: { x: startX + (boxW + gap) * 2, y: topY, fill: '#1f77b4' },
    [PROCESS_STATES.TERMINATED]: { x: startX + (boxW + gap) * 3, y: topY, fill: '#475569' },
    [PROCESS_STATES.WAITING]: { x: startX + (boxW + gap) * 2, y: waitY, fill: '#1e40af' },
  };

  const arrowHead = (x1, y1, x2, y2) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = 8;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - len * Math.cos(angle - Math.PI / 6), y2 - len * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - len * Math.cos(angle + Math.PI / 6), y2 - len * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  };

  const drawArrow = (points, label, labelPos) => {
    ctx.strokeStyle = '#475569';
    ctx.fillStyle = '#475569';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.stroke();

    const pPrev = points[points.length - 2];
    const pLast = points[points.length - 1];
    arrowHead(pPrev[0], pPrev[1], pLast[0], pLast[1]);

    ctx.font = 'italic 500 11.5px "Public Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, labelPos[0], labelPos[1]);
  };

  const midY = topY + boxH / 2;
  // New -> Ready
  drawArrow(
    [
      [nodes.New.x + boxW, midY],
      [nodes.Ready.x, midY],
    ],
    'admitted',
    [(nodes.New.x + boxW + nodes.Ready.x) / 2, midY - 14]
  );
  // Ready -> Running
  drawArrow(
    [
      [nodes.Ready.x + boxW, midY],
      [nodes.Running.x, midY],
    ],
    'scheduler picks',
    [(nodes.Ready.x + boxW + nodes.Running.x) / 2, midY - 14]
  );
  // Running -> Terminated
  drawArrow(
    [
      [nodes.Running.x + boxW, midY],
      [nodes.Terminated.x, midY],
    ],
    'finished',
    [(nodes.Running.x + boxW + nodes.Terminated.x) / 2, midY - 14]
  );
  // Running -> Ready (preempted arc)
  const arcY = 44;
  drawArrow(
    [
      [nodes.Running.x + boxW / 2, topY],
      [nodes.Running.x + boxW / 2, arcY],
      [nodes.Ready.x + boxW / 2, arcY],
      [nodes.Ready.x + boxW / 2, topY],
    ],
    'time is up (preempted)',
    [(nodes.Ready.x + nodes.Running.x + boxW) / 2, arcY - 14]
  );
  // Running -> Waiting
  drawArrow(
    [
      [nodes.Running.x + boxW / 2, topY + boxH],
      [nodes.Waiting.x + boxW / 2, waitY],
    ],
    'I/O request',
    [nodes.Running.x + boxW / 2 + 46, (topY + boxH + waitY) / 2]
  );
  // Waiting -> Ready
  drawArrow(
    [
      [nodes.Waiting.x, waitY + boxH / 2],
      [nodes.Ready.x + boxW / 2, waitY + boxH / 2],
      [nodes.Ready.x + boxW / 2, topY + boxH],
    ],
    'I/O done',
    [nodes.Ready.x + boxW / 2 + 40, (topY + boxH + waitY + boxH / 2) / 2]
  );

  // State boxes
  Object.entries(nodes).forEach(([label, n]) => {
    const isActive = label === activeState;
    ctx.fillStyle = n.fill;
    ctx.beginPath();
    ctx.roundRect(n.x, n.y, boxW, boxH, 8);
    ctx.fill();

    if (isActive) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, n.x + boxW / 2, n.y + boxH / 2);
  });
}

function renderPcbTerminal() {
  const el = $('pcbTerminalOutput');
  if (!el) return;
  if (!state.lifecycleLines.length) {
    el.textContent = 'Click "Run Lifecycle Demo" to walk P1 through all 5 states and test a BLOCKED illegal move.';
    return;
  }
  el.innerHTML = state.lifecycleLines
    .map((line) =>
      line.startsWith('BLOCKED:')
        ? `<span class="term-blocked">${escapeHtml(line)}</span>`
        : escapeHtml(line)
    )
    .join('\n');
}

function renderPcbView() {
  const select = $('pcbAlgoSelect');
  select.innerHTML = ALGORITHMS.map(
    (a) =>
      `<option value="${escapeHtml(a.id)}" ${a.id === state.pcbAlgoId ? 'selected' : ''}>${escapeHtml(a.code)}</option>`
  ).join('');

  drawFiveStateDiagram($('stateDiagramCanvas'), state.lifecycleActiveState);
  renderPcbTerminal();

  $('legalTransitionsBody').innerHTML = LEGAL_TRANSITION_EDGES.map(
    (e) => `
      <tr>
        <td class="mono">${escapeHtml(e.from)}</td>
        <td class="mono">${escapeHtml(e.to)}</td>
        <td>${escapeHtml(e.trigger)}</td>
      </tr>`
  ).join('');

  const res = runSchedulingAlgorithm(state.pcbAlgoId, state.dataset, { quantum: state.quantum });
  $('pcbSnapshotNote').textContent = `Final PCB values after running ${res.label}`;

  $('pcbInspectorBody').innerHTML = res.pcbs
    .map(
      (p) => `
      <tr>
        <td class="mono"><span class="color-dot" style="background:${getProcessColor(p.pid)};margin-right:8px;"></span>${escapeHtml(p.pid)}</td>
        <td class="mono">${escapeHtml(p.state)}</td>
        <td class="mono">${escapeHtml(p.pcHex)} (${p.pc})</td>
        <td class="mono">${escapeHtml(p.spHex)}</td>
        <td class="mono">${escapeHtml(p.memoryBaseHex)}</td>
        <td class="mono">${p.memoryLimit}</td>
        <td class="mono">AX=${p.regs.AX}, BX=${p.regs.BX}</td>
        <td class="mono">${p.arrival} / ${p.burst}</td>
        <td class="mono">${p.originalPriority}${p.priority !== p.originalPriority ? ` → ${p.priority}` : ''}</td>
        <td class="mono">${p.start ?? '-'} / ${p.finish ?? '-'}</td>
        <td class="mono">${p.wait_ticks}</td>
      </tr>`
    )
    .join('');
}

function resetLifecycleDemo() {
  state.lifecyclePcb = new PCB(state.dataset[0]);
  state.lifecycleLines = [];
  state.lifecycleActiveState = PROCESS_STATES.NEW;
  drawFiveStateDiagram($('stateDiagramCanvas'), state.lifecycleActiveState);
  renderPcbTerminal();
}

function runFullLifecycleDemo() {
  const pcb = new PCB(state.dataset[0]);
  const lines = [];
  for (const step of LIFECYCLE_DEMO_STEPS) {
    const prev = pcb.state;
    const rec = pcb.move(step.to, step.time, step.note);
    if (rec.blocked) {
      lines.push(`BLOCKED: ${pcb.pid} ${prev}->${step.to}`);
    } else {
      lines.push(`t=${step.time}: ${prev.padEnd(10, ' ')} -> ${step.to}`);
    }
  }
  lines.push(`<PCB ${pcb.pid} ${pcb.state}>`);
  state.lifecyclePcb = pcb;
  state.lifecycleLines = lines;
  state.lifecycleActiveState = pcb.state;
  drawFiveStateDiagram($('stateDiagramCanvas'), state.lifecycleActiveState);
  renderPcbTerminal();
}

function runIllegalTransitionTest() {
  const freshNew = new PCB(state.dataset[0]);
  const r1 = freshNew.move(PROCESS_STATES.RUNNING, 0);

  const terminated = new PCB(state.dataset[0]);
  terminated.move(PROCESS_STATES.READY, 0);
  terminated.move(PROCESS_STATES.RUNNING, 0);
  terminated.move(PROCESS_STATES.TERMINATED, terminated.burst);
  const r2 = terminated.move(PROCESS_STATES.RUNNING, terminated.burst + 1);

  state.lifecycleLines = [
    `BLOCKED: ${freshNew.pid} New->Running (${r1.blocked ? 'rejected as expected' : 'error'})`,
    `BLOCKED: ${terminated.pid} Terminated->Running (${r2.blocked ? 'rejected as expected' : 'error'})`,
    `<PCB ${terminated.pid} ${terminated.state}>`,
  ];
  state.lifecycleActiveState = PROCESS_STATES.TERMINATED;
  drawFiveStateDiagram($('stateDiagramCanvas'), state.lifecycleActiveState);
  renderPcbTerminal();
  showToast('Illegal transitions successfully blocked by PCB.move().', 'success');
}

/* ================================================================
   5. COMPARISON VIEW (Table + Bar Chart + All-6 Gantt + Experiments)
   ================================================================ */
function renderComparisonView() {
  $('compareQuantumInput').value = String(state.quantum);
  $('agingIntervalInput').value = String(state.agingInterval);

  const resultsObj = runAllAlgorithms(state.dataset, state.quantum);
  const resultList = ALGORITHMS.map((a) => resultsObj[a.id]);
  const best = findBestComparisonMetrics(resultList);

  const bestAlgo = resultList.reduce((acc, cur) =>
    cur.metrics.summary.avgWT < acc.metrics.summary.avgWT ? cur : acc
  );

  // Comparison Table
  $('comparisonTableBody').innerHTML = resultList
    .map((r) => {
      const s = r.metrics.summary;
      const isBestWT = Math.abs(s.avgWT - best.minAvgWT) < 0.0001;
      return `
        <tr class="${isBestWT ? 'best-row' : ''}">
          <td>${escapeHtml(r.label)}</td>
          <td>${escapeHtml(r.type)}</td>
          <td class="mono">${fmtNum(s.avgWT)}${isBestWT ? ' ★' : ''}</td>
          <td class="mono">${fmtNum(s.avgTAT)}</td>
          <td class="mono">${fmtNum(s.avgRT)}</td>
          <td class="mono">${fmtNum(s.cpuBusyPct, 1)}%</td>
          <td class="mono">${s.contextSwitches}</td>
          <td><button type="button" class="btn btn-secondary btn-sm cmp-open-btn" data-algo-id="${escapeHtml(r.algorithmId)}">Details</button></td>
        </tr>`;
    })
    .join('');

  $('comparisonTableBody')
    .querySelectorAll('.cmp-open-btn')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedAlgoId = btn.dataset.algoId;
        state.selectedSegmentIdx = null;
        switchView('details');
      });
    });

  // Terminal-style comparison summary (mirrors PDF Slide 16)
  const termLines = [
    `${'Algorithm'.padEnd(18, ' ')} ${'WT'.padStart(6)} ${'TAT'.padStart(6)} ${'RT'.padStart(6)} ${'Switches'.padStart(9)}`,
    ...resultList.map((r) => {
      const s = r.metrics.summary;
      return `${r.label.padEnd(18, ' ')} ${fmtNum(s.avgWT).padStart(6)} ${fmtNum(s.avgTAT).padStart(6)} ${fmtNum(s.avgRT).padStart(6)} ${String(s.contextSwitches).padStart(9)}`;
    }),
  ];
  $('comparisonTerminalSummary').innerHTML =
    escapeHtml(termLines.join('\n')) +
    `\n<span class="term-best">Lowest average waiting time: ${escapeHtml(bestAlgo.label)} (${fmtNum(bestAlgo.metrics.summary.avgWT)})</span>`;

  // Bar comparison chart
  renderAlgorithmComparisonChart($('comparisonBarCanvas'), resultList, state.compareMetric);

  // Stacked all-6 Gantt charts
  const hasAnyIdle = resultList.some((r) => r.gantt.some((seg) => seg.isIdle));
  $('comparisonLegend').innerHTML = buildLegendHTML(state.dataset, hasAnyIdle);

  const stackContainer = $('stackedGanttContainer');
  stackContainer.innerHTML = resultList
    .map(
      (r) => `
      <div class="stacked-gantt-item">
        <canvas id="stack-gantt-${escapeHtml(r.algorithmId)}" aria-label="${escapeHtml(r.label)} Gantt Chart"></canvas>
      </div>`
    )
    .join('');

  resultList.forEach((r) => {
    renderGanttChart($(`stack-gantt-${r.algorithmId}`), r, { compact: true, barHeight: 42 });
  });

  // Improvement 1: Aging experiment
  const agingRes = runAgingExperiment(state.dataset, state.agingInterval);
  renderAgingComparisonChart($('agingComparisonCanvas'), agingRes.before, agingRes.after);
  $('agingAnalysisText').textContent = agingRes.analysis;
  $('agingTableBody').innerHTML = agingRes.comparison
    .map(
      (c) => `
      <tr>
        <td class="mono">${escapeHtml(c.pid)}</td>
        <td class="mono">${c.originalPriority}</td>
        <td class="mono">${c.minEffectivePriority}</td>
        <td class="mono">${c.agingSteps}</td>
        <td class="mono">${c.beforeWT}</td>
        <td class="mono">${c.afterWT}</td>
        <td class="mono">${c.deltaWT > 0 ? `+${c.deltaWT}` : c.deltaWT}</td>
      </tr>`
    )
    .join('');

  // Improvement 2: Round Robin Quantum Sweep (q = 1..8)
  const sweepRes = runQuantumSweep(state.dataset);
  renderQuantumSweepChart($('quantumSweepCanvas'), sweepRes.rows, state.quantum);
  $('sweepHighlights').textContent = `Best Avg WT: q=${sweepRes.bestWTQuantum} · Best Avg RT: q=${sweepRes.bestRTQuantum} · Lowest Switches: q=${sweepRes.lowestCSQuantum}`;
  $('sweepTableBody').innerHTML = sweepRes.rows
    .map(
      (r) => `
      <tr class="${r.quantum === state.quantum ? 'best-row' : ''}">
        <td class="mono">q = ${r.quantum}${r.isDefault ? ' (default)' : ''}</td>
        <td class="mono">${fmtNum(r.avgWT)}</td>
        <td class="mono">${fmtNum(r.avgTAT)}</td>
        <td class="mono">${fmtNum(r.avgRT)}</td>
        <td class="mono">${r.contextSwitches}</td>
        <td class="mono">${fmtNum(r.cpuBusyPct, 1)}%</td>
        <td class="mono">${r.ganttSegments}</td>
      </tr>`
    )
    .join('');
}

/* ================================================================
   6. REPORT, SELF-TEST & SUBMISSION CHECKLIST
   ================================================================ */
function renderReportView() {
  const resultsObj = runAllAlgorithms(state.dataset, state.quantum);
  const resultList = ALGORITHMS.map((a) => resultsObj[a.id]);
  const totalBt = state.dataset.reduce((s, p) => s + Number(p.burst), 0);

  $('reportHeaderMeta').innerHTML = `
    <div><strong>Course:</strong> ${escapeHtml(COURSE_INFO.course)} (${escapeHtml(COURSE_INFO.courseCode)})</div>
    <div><strong>Dataset:</strong> ${escapeHtml(activeDatasetLabel())} (${state.dataset.length} processes, Total BT = ${totalBt})</div>
    <div><strong>RR Quantum:</strong> q = ${state.quantum}</div>
  `;

  $('reportSummaryBody').innerHTML = resultList
    .map((r) => {
      const s = r.metrics.summary;
      return `
        <tr>
          <td>${escapeHtml(r.label)}</td>
          <td>${escapeHtml(r.type)}</td>
          <td class="mono">${fmtNum(s.avgWT)}</td>
          <td class="mono">${fmtNum(s.avgTAT)}</td>
          <td class="mono">${fmtNum(s.avgRT)}</td>
          <td class="mono">${fmtNum(s.cpuBusyPct, 1)}%</td>
          <td class="mono">${s.contextSwitches}</td>
        </tr>`;
    })
    .join('');

  renderSelfTestResults();
  renderSubmissionChecklist();
}

function renderSelfTestResults() {
  const test = runSelfTest();
  const bar = $('selfTestStatusBar');
  bar.className = `selftest-status-bar ${test.allPassed ? 'pass' : 'fail'}`;
  bar.textContent = test.allPassed
    ? `All ${test.passedCount}/${test.totalCount} automated verification checks passed.`
    : `${test.passedCount}/${test.totalCount} checks passed — review failed items below.`;

  $('selfTestBody').innerHTML = test.checks
    .map(
      (c) => `
      <tr>
        <td class="${c.passed ? 'status-text-pass' : 'status-text-fail'}">${c.passed ? 'PASS' : 'FAIL'}</td>
        <td>${escapeHtml(c.name)}</td>
        <td class="mono">${escapeHtml(c.detail)}</td>
      </tr>`
    )
    .join('');
}

function renderSubmissionChecklist() {
  const list = $('submissionChecklist');
  const completed = SUBMISSION_ITEMS.filter((item) => Boolean(state.checklist[item.id])).length;
  $('checklistProgress').textContent = `${completed} / ${SUBMISSION_ITEMS.length} completed`;

  list.innerHTML = SUBMISSION_ITEMS.map((item) => {
    const checked = Boolean(state.checklist[item.id]);
    return `
      <li>
        <label class="checklist-item ${checked ? 'checked' : ''}">
          <input type="checkbox" data-check-id="${escapeHtml(item.id)}" ${checked ? 'checked' : ''} />
          <span>${escapeHtml(item.label)}</span>
        </label>
      </li>`;
  }).join('');

  list.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.checklist[cb.dataset.checkId] = cb.checked;
      saveChecklistState(state.checklist);
      renderSubmissionChecklist();
    });
  });
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const resultsObj = runAllAlgorithms(state.dataset, state.quantum);
  const header = ['Algorithm', 'Type', 'Avg WT', 'Avg TAT', 'Avg RT', 'CPU Busy %', 'Context Switches'];
  const rows = ALGORITHMS.map((a) => {
    const r = resultsObj[a.id];
    const s = r.metrics.summary;
    return [
      `"${r.label}"`,
      r.type,
      fmtNum(s.avgWT),
      fmtNum(s.avgTAT),
      fmtNum(s.avgRT),
      fmtNum(s.cpuBusyPct, 1),
      s.contextSwitches,
    ].join(',');
  });
  triggerDownload([header.join(','), ...rows].join('\n'), 'virtualos-phase1-comparison.csv', 'text/csv;charset=utf-8');
  showToast('Exported CSV summary.', 'success');
}

function exportJson() {
  const resultsObj = runAllAlgorithms(state.dataset, state.quantum);
  const payload = {
    course: COURSE_INFO,
    datasetName: activeDatasetLabel(),
    quantum: state.quantum,
    dataset: state.dataset,
    results: resultsObj,
    selfTest: runSelfTest(),
  };
  triggerDownload(JSON.stringify(payload, null, 2), 'virtualos-phase1-report.json', 'application/json');
  showToast('Exported JSON report.', 'success');
}

/* ================================================================
   EVENT BINDINGS
   ================================================================ */
function bindEvents() {
  // Brand & Top Nav
  $('brandHomeBtn').addEventListener('click', () => switchView('algorithms'));
  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Details view controls
  $('backToAlgorithmsBtn').addEventListener('click', () => switchView('algorithms'));
  $('runAlgorithmBtn').addEventListener('click', () => {
    if (state.selectedAlgoId === 'rr') {
      const check = validateQuantum($('detailsQuantumInput').value);
      if (!check.valid) {
        showToast(check.error, 'error');
        return;
      }
      state.quantum = check.value;
      persistState();
    }
    state.selectedSegmentIdx = null;
    renderAlgorithmDetails();
    showToast(`Executed ${getAlgorithmMeta(state.selectedAlgoId).code}.`, 'success');
  });

  $('resetAlgorithmBtn').addEventListener('click', () => {
    state.agingEnabled = false;
    state.selectedSegmentIdx = null;
    if (state.selectedAlgoId === 'rr') {
      state.quantum = COURSE_INFO.defaultQuantum;
      persistState();
    }
    renderAlgorithmDetails();
    showToast('Reset algorithm options and re-ran.');
  });

  $('detailsQuantumInput').addEventListener('change', (e) => {
    const check = validateQuantum(e.target.value);
    if (!check.valid) {
      showToast(check.error, 'error');
      e.target.value = String(state.quantum);
      return;
    }
    state.quantum = check.value;
    persistState();
    renderAlgorithmDetails();
  });

  $('detailsAgingToggle').addEventListener('change', (e) => {
    state.agingEnabled = e.target.checked;
    renderAlgorithmDetails();
  });

  $('toggleEngineCodeBtn').addEventListener('click', () => {
    state.showEngineCode = !state.showEngineCode;
    renderAlgorithmDetails();
  });

  $('copyCodeBtn').addEventListener('click', async () => {
    const src = getAlgorithmSource(state.selectedAlgoId);
    try {
      await navigator.clipboard.writeText(src.code);
      showToast(`Copied ${src.fnName}() to clipboard.`, 'success');
    } catch {
      showToast('Clipboard copy blocked by browser.', 'error');
    }
  });

  $('downloadGanttBtn').addEventListener('click', () => {
    const algo = getAlgorithmMeta(state.selectedAlgoId);
    downloadCanvasAsPNG($('detailsGanttCanvas'), `gantt-${algo.id}.png`);
  });

  $('detailsGanttCanvas').addEventListener('click', (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = state.ganttHitRegions.find(
      (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
    );
    state.selectedSegmentIdx = hit ? hit.index : null;
    if (state.currentResult) {
      state.ganttHitRegions = renderGanttChart($('detailsGanttCanvas'), state.currentResult, {
        selectedIndex: state.selectedSegmentIdx,
      });
    }
    updateSegmentReadout();
  });

  // Dataset view
  $('loadPresetBtn').addEventListener('click', () => {
    const preset = DATASET_PRESETS.find((p) => p.id === $('presetSelect').value);
    if (!preset) return;
    state.draftDataset = cloneDataset(preset.processes);
    state.dataset = cloneDataset(preset.processes);
    state.quantum = preset.defaultQuantum;
    showDatasetErrors([]);
    persistState();
    renderDatasetEditor();
    showToast(`Loaded "${preset.name}" (q=${preset.defaultQuantum}).`, 'success');
  });

  $('addProcessBtn').addEventListener('click', () => {
    if (!state.draftDataset) state.draftDataset = cloneDataset(state.dataset);
    state.draftDataset.push({
      pid: generateNextPid(state.draftDataset),
      arrival: 0,
      burst: 4,
      priority: 3,
    });
    renderDatasetRows();
  });

  $('resetOfficialDatasetBtn').addEventListener('click', () => {
    state.draftDataset = getOfficialDatasetClone();
    state.dataset = getOfficialDatasetClone();
    state.quantum = COURSE_INFO.defaultQuantum;
    showDatasetErrors([]);
    persistState();
    renderDatasetEditor();
    showToast('Restored Official Team Dataset.', 'success');
  });

  $('saveDatasetBtn').addEventListener('click', () => {
    const dsCheck = validateDataset(state.draftDataset);
    const qCheck = validateQuantum($('datasetQuantumInput').value);
    const errs = [...dsCheck.errors];
    if (!qCheck.valid) errs.push(qCheck.error);
    if (errs.length) {
      showDatasetErrors(errs);
      showToast('Please fix validation errors before saving.', 'error');
      return;
    }
    showDatasetErrors([]);
    state.dataset = dsCheck.normalized;
    state.draftDataset = cloneDataset(dsCheck.normalized);
    state.quantum = qCheck.value;
    state.selectedSegmentIdx = null;
    persistState();
    renderDatasetEditor();
    showToast('Dataset saved to LocalStorage.', 'success');
  });

  // PCB & State Machine view
  $('pcbAlgoSelect').addEventListener('change', (e) => {
    state.pcbAlgoId = e.target.value;
    renderPcbView();
  });
  $('runLifecycleDemoBtn').addEventListener('click', runFullLifecycleDemo);
  $('testIllegalMoveBtn').addEventListener('click', runIllegalTransitionTest);
  $('resetLifecycleBtn').addEventListener('click', resetLifecycleDemo);

  // Comparison view
  $('compareQuantumInput').addEventListener('change', (e) => {
    const check = validateQuantum(e.target.value);
    if (!check.valid) {
      showToast(check.error, 'error');
      e.target.value = String(state.quantum);
      return;
    }
    state.quantum = check.value;
    persistState();
    renderComparisonView();
  });

  $('compareMetricSelect').addEventListener('change', (e) => {
    state.compareMetric = e.target.value;
    renderComparisonView();
  });

  $('agingIntervalInput').addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (!Number.isInteger(val) || val < 1 || val > 20) {
      showToast('Aging interval must be an integer between 1 and 20.', 'error');
      e.target.value = String(state.agingInterval);
      return;
    }
    state.agingInterval = val;
    renderComparisonView();
  });

  // Report view
  $('exportCsvBtn').addEventListener('click', exportCsv);
  $('exportJsonBtn').addEventListener('click', exportJson);
  $('printReportBtn').addEventListener('click', () => window.print());
  $('runSelfTestBtn').addEventListener('click', () => {
    renderSelfTestResults();
    showToast('Self-test suite re-run complete.', 'success');
  });

  // Responsive canvas redraw
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.view === 'details') renderAlgorithmDetails();
      else if (state.view === 'pcb') drawFiveStateDiagram($('stateDiagramCanvas'), state.lifecycleActiveState);
      else if (state.view === 'comparison') renderComparisonView();
    }, 120);
  });
}

function init() {
  bindEvents();
  switchView('algorithms');
}

document.addEventListener('DOMContentLoaded', init);
