# VirtualOS — Phase 1

## Project Description

VirtualOS — Phase 1 is an English-only, Left-to-Right (LTR) static web application simulating a single-core CPU scheduler and Process Control Block (PCB) five-state lifecycle. It displays each algorithm's actual runtime JavaScript implementation alongside its execution Gantt chart, process metrics, side-by-side comparison, Priority Aging experiment, and Round Robin quantum sweep.

- **Course:** Operating Systems (1501430)
- **University:** Zarqa University

## Technologies Used

- **HTML5** — Semantic structure and application views (`lang="en" dir="ltr"`).
- **CSS3** — Minimal academic white-and-blue layout, responsive design, and print styles.
- **Vanilla JavaScript (ES6+)** — Native ES modules for CPU scheduling, PCB enforcement, calculations, experiments, validation, and DOM updates.
- **HTML5 Canvas API** — Gantt charts, five-state diagram, algorithm comparison bars, aging bars, and quantum sweep line plots.
- **LocalStorage API** — Client-side persistence for active datasets, Round Robin quantum, and submission checklist progress.

No TypeScript, React, Angular, Vue, Python, PHP, Java, ASP.NET, Node.js backend, or frontend build/transpilation step is required to run the application.

## Project Features

- Clean **Algorithms** landing view presenting all six CPU scheduling algorithms as clickable cards.
- Dedicated **Algorithm Details** view showing overview rules, actual JavaScript implementation (via `Function.prototype.toString()`), Canvas Gantt chart, and metrics table.
- **Processes Dataset** editor with presets (Official Team Dataset, Phase 1 Template Example Ch4, and CPU Idle Gap Test), validation, and LocalStorage persistence.
- **PCB & States** view with a five-state Canvas diagram, lifecycle transition demo, `BLOCKED` illegal-transition verification, and PCB snapshot inspector.
- **Comparison** view with all six algorithms side-by-side, stacked Gantt charts, Priority Aging experiment, and Round Robin Quantum Sweep (`q = 1..8`).
- **Report** view with printable summary, CSV/JSON exports, automated self-test suite, and persisted Phase 1 submission checklist.

## Six CPU Scheduling Algorithms

| Algorithm | Type | Selection Rule |
| --- | --- | --- |
| **FCFS** | Non-preemptive | Earliest Ready queue entry / arrival time (PID breaks ties). |
| **SJF** | Non-preemptive | Smallest total CPU burst time (`BT`). |
| **SRTF** | Preemptive | Smallest remaining burst time checked at every 1 ms tick. |
| **Priority** | Non-preemptive | Lowest numeric priority value (`1` is highest). |
| **Priority-P** | Preemptive | Lowest numeric priority value checked at every 1 ms tick (optional Aging). |
| **Round Robin** | Preemptive | Circular FIFO queue with configurable time quantum (`q`, default `4`). |

## Official Team Dataset

| PID | Arrival Time (AT) | Burst Time (BT) | Priority (1 = highest) |
| --- | ---: | ---: | ---: |
| P1 | 0 | 10 | 10 |
| P2 | 2 | 2 | 1 |
| P3 | 3 | 7 | 6 |
| P4 | 3 | 11 | 5 |
| P5 | 6 | 4 | 1 |

Default Round Robin quantum: `q = 4` · Default Aging interval: `5` waiting ticks.

## Project Folder Structure

```text
operating-system/
├── index.html
├── styles.css
├── README.md
├── .gitignore
├── assets/
│   └── zarqa-logo.png
└── js/
    ├── dataset.js
    ├── pcb.js
    ├── scheduler.js
    ├── metrics.js
    ├── charts.js
    ├── experiments.js
    ├── storage.js
    └── app.js
```

## How to Run the Application Using VS Code Live Server

1. Open the `operating-system` project folder in **Visual Studio Code**.
2. Install the **Live Server** extension if it is not already installed.
3. Right-click `index.html` and select **Open with Live Server**.
4. The application opens in your browser with no compilation or installation step required.

## Overview of the PCB and Scheduling Engine

- **`js/pcb.js`** defines the `PCB` class (`pid`, `state`, `pc`, `sp`, `memoryBase`, `memoryLimit`, `regs: { AX, BX }`, `arrival`, `burst`, `remaining`, `priority`, `start`, `finish`, `ready_since`, `wait_ticks`, and `history`) and enforces the legal five-state transition table (`New`, `Ready`, `Running`, `Waiting`, `Terminated`). Any illegal transition (such as `New -> Running` or `Terminated -> Running`) is rejected and recorded as `BLOCKED`.
- **`js/scheduler.js`** implements tick-based single-core simulation. Each run constructs fresh PCB instances. `scheduleFCFS`, `scheduleSJF`, `scheduleSRTF`, `schedulePriority`, and `schedulePriorityPreemptive` share `simulateByPolicy()`, while `scheduleRoundRobin()` manages a FIFO Ready Queue where new arrivals at tick `t` join before an expired process is re-queued. `getAlgorithmSource()` returns the live executed function source via `toString()`.

## Performance Metrics

Calculated dynamically in `js/metrics.js`:

- `TAT = CT - AT` (Turnaround Time)
- `WT = TAT - BT` (Waiting Time)
- `RT = First CPU Start Time - AT` (Response Time)
- `NTAT = TAT / BT` (Normalized Turnaround Time)
- `Avg WT`, `Avg TAT`, `Avg RT` (Arithmetic means across all processes)
- `CPU Utilization % = (CPU Busy Time / Total Elapsed Time) * 100`
- `Throughput = Completed Processes / Total Elapsed Time`
- **Context Switches:** Counts transitions strictly from one executed process to a different executed process (excludes initial dispatch and transitions involving `IDLE`).

## Gantt Chart Implementation

Gantt charts are drawn dynamically with the **HTML5 Canvas API** in `js/charts.js` (`renderGanttChart`). Each contiguous execution block renders with a deterministic process color (`P1: #1f77b4`, `P2: #ff7f0e`, `P3: #2ca02c`, `P4: #d62728`, `P5: #9467bd`, `IDLE: #cccccc` with diagonal hatching), bold centered labels, a crisp rectangular plot border, exact boundary tick marks beneath the timeline, interactive segment click inspection, and PNG download via `canvas.toDataURL('image/png')`.
