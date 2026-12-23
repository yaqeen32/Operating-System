/**
 * VirtualOS — Phase 1: Process & CPU Command Center
 * HTML5 Canvas API Renderer for Gantt Charts, Algorithm Comparisons,
 * Quantum Sweep, and Priority Aging Visualizations.
 * Styled to match the classic Matplotlib Phase 1 reference Gantt chart.
 * Pure Vanilla JavaScript (ES6+) — English (LTR) only.
 */

import { getProcessColor, IDLE_COLOR } from './dataset.js';
import { fmtNum } from './metrics.js';

const FONT_MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
const FONT_SANS = '"Public Sans", "Segoe UI", Tahoma, sans-serif';
const FONT_DISPLAY = '"Plus Jakarta Sans", "Segoe UI", Tahoma, sans-serif';

/**
 * Draws subtle diagonal hatch lines for IDLE CPU segments.
 */
function drawIdleHatch(ctx, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = IDLE_COLOR;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = 'rgba(17, 24, 39, 0.16)';
  ctx.lineWidth = 1.2;
  const step = 8;
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a crisp, Matplotlib-style Gantt Chart onto an HTML5 <canvas>.
 * Matches the reference chart: centered title, black-bordered rectangular axes box,
 * solid contiguous colored process bars (#1f77b4, #ff7f0e, #2ca02c, #d62728, #9467bd),
 * bold centered white PID labels, and exact boundary ticks beneath the plot.
 *
 * Returns hit-test rectangles so the UI can inspect/hover segments cleanly.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} result - Output of runSchedulingAlgorithm()
 * @param {object} [options]
 * @param {number} [options.barHeight=78]
 * @param {number|null} [options.playheadTime=null]
 * @param {number|null} [options.selectedIndex=null]
 * @param {boolean} [options.compact=false]
 * @returns {Array<{index: number, x: number, y: number, w: number, h: number, seg: object}>}
 */
export function renderGanttChart(canvas, result, options = {}) {
  if (!canvas || !result) return [];
  const gantt = result.gantt || [];
  const totalTime = Math.max(1, result.totalTime || 1);

  const compact = Boolean(options.compact);
  const barHeight = options.barHeight ?? (compact ? 40 : 88);
  const axisPadX = compact ? 10 : 28;
  const axisPadY = compact ? 4 : 6;
  const padLeft = compact ? 18 : 30;
  const padRight = compact ? 18 : 30;
  const padTop = compact ? 28 : 42;
  const padBottom = compact ? 30 : 40;

  const parentWidth = canvas.parentElement ? canvas.parentElement.clientWidth - 4 : 780;
  const logicalWidth = Math.max(compact ? 520 : 680, parentWidth);
  const frameX = padLeft;
  const frameY = padTop;
  const frameW = logicalWidth - padLeft - padRight;
  const frameH = barHeight + axisPadY * 2;
  const chartX = frameX + axisPadX;
  const chartY = frameY + axisPadY;
  const chartW = Math.max(120, frameW - axisPadX * 2);
  const scale = chartW / totalTime;
  const logicalHeight = frameY + frameH + padBottom;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  canvas.style.width = `${logicalWidth}px`;
  canvas.style.height = `${logicalHeight}px`;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // Clean white background for crisp screen, print, and PNG export
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  // Centered Matplotlib-style chart title above plot box
  ctx.direction = 'ltr';
  ctx.fillStyle = '#0F172A';
  ctx.font = compact ? `600 12px ${FONT_DISPLAY}` : `600 15px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(result.label, frameX + frameW / 2, compact ? 14 : 20);

  // Hit-test regions for click/hover inspection
  const hitRegions = [];
  const boundarySet = new Set([0, totalTime]);

  for (let i = 0; i < gantt.length; i += 1) {
    const seg = gantt[i];
    const x = chartX + seg.start * scale;
    const w = (seg.end - seg.start) * scale;
    boundarySet.add(seg.start);
    boundarySet.add(seg.end);

    if (seg.isIdle) {
      drawIdleHatch(ctx, x, chartY, w, barHeight);
    } else {
      ctx.fillStyle = getProcessColor(seg.pid);
      ctx.fillRect(x, chartY, w, barHeight);
    }

    // Optional highlight ring for selected segment
    if (options.selectedIndex === i) {
      ctx.save();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1.25, chartY + 1.25, Math.max(0, w - 2.5), barHeight - 2.5);
      ctx.restore();
    }

    // Centered bold white PID label
    if (w >= 18) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = seg.isIdle ? '#334155' : '#FFFFFF';
      const label = seg.isIdle ? (w >= 34 ? 'IDLE' : '—') : seg.pid;
      ctx.font = compact
        ? `700 10.5px ${FONT_SANS}`
        : w >= 36
        ? `700 13px ${FONT_SANS}`
        : `700 10.5px ${FONT_SANS}`;
      ctx.fillText(label, x + w / 2, chartY + barHeight / 2);
    }

    hitRegions.push({ index: i, x, y: chartY, w, h: barHeight, seg });
  }

  // Optional playhead cursor synced to interactive simulation clock
  if (
    typeof options.playheadTime === 'number' &&
    options.playheadTime >= 0 &&
    options.playheadTime <= totalTime
  ) {
    const px = chartX + options.playheadTime * scale;
    ctx.save();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    ctx.moveTo(px, frameY);
    ctx.lineTo(px, frameY + frameH);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp rectangular Matplotlib plot frame
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = compact ? 1.1 : 1.4;
  ctx.strokeRect(frameX + 0.5, frameY + 0.5, frameW - 1, frameH - 1);

  // Downward tick marks and exact boundary timestamps beneath the axes frame
  const sortedBoundaries = Array.from(boundarySet).sort((a, b) => a - b);
  let lastLabelX = -100;
  const tickY = frameY + frameH;
  ctx.direction = 'ltr';
  ctx.font = compact ? `500 10.5px ${FONT_MONO}` : `500 12px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  for (let i = 0; i < sortedBoundaries.length; i += 1) {
    const t = sortedBoundaries[i];
    const tx = chartX + t * scale;
    const isStart = i === 0;
    const isEnd = i === sortedBoundaries.length - 1;

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, tickY);
    ctx.lineTo(tx, tickY + (compact ? 4 : 6));
    ctx.stroke();

    if (isStart || isEnd || tx - lastLabelX >= 22) {
      ctx.fillStyle = '#0F172A';
      ctx.fillText(String(t), tx, tickY + (compact ? 7 : 10));
      lastLabelX = tx;
    }
  }

  return hitRegions;
}

/**
 * Generates HTML legend items using the exact Matplotlib process colors + IDLE swatch.
 * @param {Array<{pid: string}>} processes
 * @param {boolean} [includeIdle=true]
 * @returns {string}
 */
export function buildLegendHTML(processes, includeIdle = true) {
  const items = processes.map(
    (p) => `
      <span class="legend-item">
        <span class="legend-swatch" style="background:${getProcessColor(p.pid)}"></span>
        <span class="mono">${p.pid}</span>
      </span>`
  );
  if (includeIdle) {
    items.push(`
      <span class="legend-item">
        <span class="legend-swatch legend-swatch-idle"></span>
        <span class="mono">IDLE</span>
      </span>`);
  }
  return items.join('');
}

/**
 * Renders a horizontal bar chart comparing all 6 scheduling algorithms on a chosen metric.
 * @param {HTMLCanvasElement} canvas
 * @param {Array<object>} resultList
 * @param {'avgWT'|'avgTAT'|'avgRT'|'cpuBusyPct'} metricKey
 */
export function renderAlgorithmComparisonChart(canvas, resultList, metricKey = 'avgWT') {
  if (!canvas || !Array.isArray(resultList) || resultList.length === 0) return;

  const metaMap = {
    avgWT: { title: 'Average Waiting Time Comparison (lower is better)', unit: 'ms', higherBetter: false },
    avgTAT: { title: 'Average Turnaround Time Comparison (lower is better)', unit: 'ms', higherBetter: false },
    avgRT: { title: 'Average Response Time Comparison (lower is better)', unit: 'ms', higherBetter: false },
    cpuBusyPct: { title: 'CPU Utilization Comparison (higher is better)', unit: '%', higherBetter: true },
  };
  const meta = metaMap[metricKey] || metaMap.avgWT;

  const parentWidth = canvas.parentElement ? canvas.parentElement.clientWidth - 4 : 760;
  const logicalWidth = Math.max(560, parentWidth);
  const rowH = 34;
  const padLeft = 148;
  const padRight = 96;
  const padTop = 44;
  const padBottom = 26;
  const plotW = Math.max(160, logicalWidth - padLeft - padRight);
  const logicalHeight = padTop + resultList.length * rowH + padBottom;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  canvas.style.width = `${logicalWidth}px`;
  canvas.style.height = `${logicalHeight}px`;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  // Title
  ctx.direction = 'ltr';
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 13px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.title, 18, 20);

  const values = resultList.map((r) => r.metrics.summary[metricKey]);
  const maxVal = Math.max(1, ...values);
  const bestVal = meta.higherBetter ? Math.max(...values) : Math.min(...values);

  resultList.forEach((res, i) => {
    const val = res.metrics.summary[metricKey];
    const isBest = Math.abs(val - bestVal) < 0.0001;
    const y = padTop + i * rowH;
    const barW = Math.max(2, (val / maxVal) * plotW);

    // Label
    ctx.fillStyle = isBest ? '#0F172A' : '#475569';
    ctx.font = isBest ? `600 12px ${FONT_SANS}` : `500 12px ${FONT_SANS}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(res.label, padLeft - 14, y + rowH / 2);

    // Track
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(padLeft, y + 7, plotW, rowH - 14);

    // Bar
    ctx.fillStyle = isBest ? '#1f77b4' : '#94a3b8';
    ctx.fillRect(padLeft, y + 7, barW, rowH - 14);

    // Value label
    ctx.fillStyle = isBest ? '#1f77b4' : '#0F172A';
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    const text =
      metricKey === 'cpuBusyPct'
        ? `${fmtNum(val, 1)}%${isBest ? ' (Best)' : ''}`
        : `${fmtNum(val, 2)}${isBest ? ' (Best)' : ''}`;
    ctx.fillText(text, padLeft + plotW + 10, y + rowH / 2);
  });
}

/**
 * Draws the Round Robin Quantum Sweep line chart (Avg WT & Avg RT vs q = 1..8).
 * Highlights the official default quantum (q = 4).
 */
export function renderQuantumSweepChart(canvas, rows, defaultQ = 4) {
  if (!canvas || !Array.isArray(rows) || rows.length === 0) return;

  const logicalWidth = Math.max(580, (canvas.parentElement?.clientWidth || 720) - 4);
  const logicalHeight = 290;
  const padLeft = 52;
  const padRight = 28;
  const padTop = 44;
  const padBottom = 46;
  const plotW = logicalWidth - padLeft - padRight;
  const plotH = logicalHeight - padTop - padBottom;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  canvas.style.width = `${logicalWidth}px`;
  canvas.style.height = `${logicalHeight}px`;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  const maxVal = Math.max(1, ...rows.map((r) => Math.max(r.avgWT, r.avgRT)));
  const yMax = Math.ceil((maxVal * 1.18) / 2) * 2;
  const xFor = (i) =>
    padLeft + (rows.length === 1 ? plotW / 2 : (i / (rows.length - 1)) * plotW);
  const yFor = (val) => padTop + plotH - (val / yMax) * plotH;

  ctx.direction = 'ltr';
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 13px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Quantum Sweep — Avg WT vs Avg RT (q = 1..8)', padLeft, 18);

  // Legend
  ctx.fillStyle = '#1f77b4';
  ctx.fillRect(logicalWidth - padRight - 185, 16, 14, 4);
  ctx.fillStyle = '#334155';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText('Avg WT', logicalWidth - padRight - 165, 18);

  ctx.fillStyle = '#2ca02c';
  ctx.fillRect(logicalWidth - padRight - 96, 16, 14, 4);
  ctx.fillStyle = '#334155';
  ctx.fillText('Avg RT', logicalWidth - padRight - 76, 18);

  // Grid & Y labels
  const steps = 5;
  ctx.font = `400 11px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  for (let i = 0; i <= steps; i += 1) {
    const val = (yMax / steps) * i;
    const y = yFor(val);
    ctx.strokeStyle = i === 0 ? '#64748B' : '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.fillText(val.toFixed(1), padLeft - 8, y);
  }

  // Highlight default q = 4
  const defaultIdx = rows.findIndex((r) => r.quantum === defaultQ);
  if (defaultIdx >= 0) {
    const dx = xFor(defaultIdx);
    ctx.save();
    ctx.fillStyle = 'rgba(31, 119, 180, 0.08)';
    ctx.fillRect(dx - 20, padTop, 40, plotH);
    ctx.strokeStyle = 'rgba(31, 119, 180, 0.45)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(dx, padTop);
    ctx.lineTo(dx, padTop + plotH);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#1f77b4';
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`default q=${defaultQ}`, dx, padTop - 8);
  }

  const drawSeries = (key, color, labelOffsetY) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = xFor(i);
      const y = yFor(r[key]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    rows.forEach((r, i) => {
      const x = xFor(i);
      const y = yFor(r[key]);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = `600 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(fmtNum(r[key], 1), x, y + labelOffsetY);
    });
  };

  drawSeries('avgWT', '#1f77b4', -11);
  drawSeries('avgRT', '#2ca02c', 15);

  ctx.fillStyle = '#0F172A';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  rows.forEach((r, i) => {
    ctx.fillText(`q=${r.quantum}`, xFor(i), padTop + plotH + 10);
  });

  ctx.fillStyle = '#64748B';
  ctx.font = `400 10px ${FONT_MONO}`;
  ctx.fillText('Time Quantum (q)', padLeft + plotW / 2, padTop + plotH + 28);
}

/**
 * Draws a grouped bar chart comparing Waiting Time (WT) Before vs After Priority Aging.
 */
export function renderAgingComparisonChart(canvas, beforeResult, afterResult) {
  if (!canvas || !beforeResult || !afterResult) return;

  const beforeRows = beforeResult.metrics.rows;
  const afterMap = new Map(afterResult.metrics.rows.map((r) => [r.pid, r]));

  const logicalWidth = Math.max(540, (canvas.parentElement?.clientWidth || 680) - 4);
  const logicalHeight = 260;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 44;
  const padBottom = 42;
  const plotW = logicalWidth - padLeft - padRight;
  const plotH = logicalHeight - padTop - padBottom;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  canvas.style.width = `${logicalWidth}px`;
  canvas.style.height = `${logicalHeight}px`;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);

  const maxWT = Math.max(
    4,
    ...beforeRows.map((r) => Math.max(r.wt, afterMap.get(r.pid)?.wt ?? 0))
  );
  const yMax = Math.ceil((maxWT * 1.2) / 2) * 2;
  const yFor = (val) => padTop + plotH - (val / yMax) * plotH;

  ctx.direction = 'ltr';
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 13px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Waiting Time — Before vs After Priority Aging', padLeft, 18);

  // Legend
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(logicalWidth - padRight - 190, 13, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText('Before', logicalWidth - padRight - 174, 18);

  ctx.fillStyle = '#2ca02c';
  ctx.fillRect(logicalWidth - padRight - 108, 13, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('After Aging', logicalWidth - padRight - 92, 18);

  // Grid
  const steps = 4;
  ctx.font = `400 11px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  for (let i = 0; i <= steps; i += 1) {
    const val = (yMax / steps) * i;
    const y = yFor(val);
    ctx.strokeStyle = i === 0 ? '#64748B' : '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.fillText(val.toFixed(0), padLeft - 8, y);
  }

  const groupW = plotW / beforeRows.length;
  const barW = Math.min(28, Math.max(12, groupW * 0.28));
  const gap = 6;

  beforeRows.forEach((bRow, i) => {
    const aRow = afterMap.get(bRow.pid);
    const centerX = padLeft + i * groupW + groupW / 2;

    const drawBar = (x, val, color) => {
      const top = yFor(val);
      const h = padTop + plotH - top;
      ctx.fillStyle = color;
      ctx.fillRect(x, top, barW, h);
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(val), x + barW / 2, top - 3);
    };

    drawBar(centerX - barW - gap / 2, bRow.wt, '#94a3b8');
    drawBar(centerX + gap / 2, aRow ? aRow.wt : 0, '#2ca02c');

    ctx.fillStyle = '#0F172A';
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(bRow.pid, centerX, padTop + plotH + 10);
  });
}

/**
 * Triggers a PNG download of any rendered HTML5 <canvas>.
 * @param {HTMLCanvasElement} canvas
 * @param {string} filename
 */
export function downloadCanvasAsPNG(canvas, filename = 'gantt-chart.png') {
  if (!canvas) return;
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
