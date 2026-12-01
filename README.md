# AI Timetable — CCP Assignment 3

Automated university timetabling with a Genetic Algorithm and Simulated Annealing.

- **Backend:** Python, FastAPI. Core search (GA, SA) is hand-written. NumPy is used for the solution arrays.
- **Frontend:** TypeScript, React, Vite, Tailwind CSS.

## Run it

```bash
# Backend (terminal 1)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python scripts/generate_dataset.py --out data/base            # 100% dataset
python scripts/generate_dataset.py --out data/scale_50 --scale 0.5
python scripts/generate_dataset.py --out data/scale_150 --scale 1.5
uvicorn timetable.api:app --reload                             # http://127.0.0.1:8000/docs
pytest                                                         # tests (12)
python scripts/run_experiments.py                              # reproduce all report tables + figures (~8 min)
python scripts/benchmark_ortools.py                            # bonus: compare against Google OR-Tools CP-SAT

# Frontend (terminal 2)
cd frontend
npm install
npm run dev                                                    # http://localhost:5173
```

## Deploy (public web link)

The repository is ready for [Render](https://render.com) (free tier):

1. Sign in to Render with GitHub.
2. **New + → Blueprint** → choose this repository → **Apply**. Render reads `render.yaml` and builds the `Dockerfile`.
3. After the build (~5 min) the app is live at `https://timetable-scheduler-<id>.onrender.com`. One URL serves the UI and the API.

Free instances sleep when idle, so the first visit takes about a minute to wake up. Run the heavy experiments locally.
Any Docker host works too: `docker build -t timetable . && docker run -p 8000:8000 timetable`.

## Layout

```
backend/
  timetable/
    config.py        slot grid, blocked cells (Friday prayer, CSP), objective weights  <- confirm with Mr. Haroon
    model.py         Teacher, Room, Section, Course, Offering, Event, Grid, Timetable
    problem.py       expands offerings into events, builds each event's static domain, search-space size
    loader.py        CSV loader + validation of messy data (returns warnings instead of crashing)
    cost.py          hard-constraint counts + weighted soft penalties (per-constraint breakdown)
    analysis.py      per-session violation flags, "why unplaced" explanations, fairness, utilisation
    experiment.py    parallel multi-seed runner + mean/std summaries
    solvers/
      greedy.py      most-constrained-first constructive baseline
      ga.py          Genetic Algorithm: section-based crossover, mutation, repair, elitism
      sa.py          Simulated Annealing: clash-aware moves, auto T0, geometric cooling, reheating
      incremental.py delta cost evaluation for SA (verified equal to the full cost in tests)
      common.py      domain index, random timetables, clash repair
      reschedule.py  minimal-perturbation repair: greedy re-insert + penalised SA on the neighbourhood
    api.py           REST API used by the UI
  scripts/generate_dataset.py   realistic, deliberately messy synthetic data at any scale
  scripts/run_experiments.py    all Task 4 experiments → experiments/results/*.csv + fig_*.png
  scripts/benchmark_ortools.py  bonus benchmark against Google OR-Tools CP-SAT
  data/README.md                dataset description (columns, construction, injected data problems)
  tests/
experiments/results/            generated tables and figures for the report
frontend/src/
  App.tsx          sidebar shell + page routing (#dashboard, #timetable, …)
  store.tsx        app state, API actions, toasts
  pages/           Dashboard, Data, Timetable, Analysis, Experiments, Settings (weights), Guide
  components/      TimetableGrid, Charts (recharts), Toasts, ui primitives
```

## UI features

| Page | What it does | Assignment task |
|---|---|---|
| Dashboard | Problem overview, workflow steps, search-space size, current timetable health | Task 1 |
| Dataset | Load sample or drag-and-drop CSVs, validation report, browsable data tables | Task 3 (loader) |
| Timetable | Generate (Greedy/GA/SA + seed), grid per section/teacher/room, click a class for details, clash and soft-violation highlighting, CSV export, print to PDF | Task 3 (GUI) |
| Timetable → Re-schedule | Teacher away or room closed → minimal repair; moved sessions shown in violet with old → new times | Task 3 (re-scheduling) |
| Timetable → Could not be placed | Explains why each unplaced session failed | Bonus (explanation) |
| Analysis | Convergence, soft-penalty breakdown, hard checklist, usage heatmap, teacher fairness, room utilisation, student compactness | Tasks 4–5 |
| Experiments | Algorithms × datasets × N seeds (in parallel) → mean ± std table, quality and scalability charts, error analysis, CSV export | Task 4 |
| Experiments → Parameter study | Vary one GA/SA parameter over a list of values → quality vs runtime table and chart | Task 4 (sensitivity / ablation) |
| Timetable → parameters | Edit every GA/SA parameter before generating | Task 2 |
| Objective weights | Weight sliders with stakeholder labels, Student-first / Teacher-first presets, re-score the current timetable | Tasks 2, 5 |
| User guide | How to run and demo, plus a map from requirements to features | — |

## Modelling summary

- **Event:** one weekly session of an offering (course × section(s) × teacher).
  - An n-credit lecture becomes n one-slot events.
  - A lab becomes one event that takes 3 consecutive slots.
- **Solution:** for each event, `start[i]` (global slot = day × slots_per_day + slot) and `room[i]`. This is also the GA chromosome.
- **Domains:** each event can only take a (slot, room) pair that already satisfies room type, capacity, blocked cells, teacher availability and the day boundary. Those hard constraints therefore hold by construction, and the search only has to remove clashes and reduce soft penalties.
- **Cost:** `1000 × hard_violations + Σ wᵢ × softᵢ`. The weights are in `config.py`, and each one is commented with the trade-off it encodes.

## Algorithms

**Genetic Algorithm** ([ga.py](backend/timetable/solvers/ga.py))
- **Chromosome:** one gene per session, holding its (slot, room), always a legal domain value.
- **Initial population:** 20% greedy, the rest random and then repaired.
- **Selection:** tournament.
- **Crossover:** section-based (a section's whole week comes from one parent). Uniform crossover is available for the ablation.
- **Mutation:** move or time-swap.
- **Repair:** greedy clash repair. Can be turned off to compare against penalty-only.
- **Elitism:** yes.
- **Stop:** generation limit or stagnation.

**Simulated Annealing** ([sa.py](backend/timetable/solvers/sa.py))
- **Start:** the greedy timetable.
- **Moves:**
  - clash-aware relocation, half of them aimed at clashing sessions
  - same-section time swaps
  - room changes
- **Acceptance:** Metropolis rule.
- **Initial temperature:** T0 chosen automatically from sampled moves.
- **Cooling:** geometric, with reheating from the best solution.
- **Speed:** [incremental.py](backend/timetable/solvers/incremental.py) scores a move in ~100 µs instead of a 1.5 ms full evaluation.
- **Design note:** a blind random relocation caused a clash 92% of the time (measured), which is why the moves look for clash-free destinations.

**Re-scheduling** ([reschedule.py](backend/timetable/solvers/reschedule.py))
1. Find the classes the disruption makes illegal.
2. Re-insert them greedily.
3. Run SA on just those classes and their teacher/section neighbours, with a penalty of 20 per class moved from its original slot.
4. If clashes remain, widen the search to all classes. The penalty still applies.

## Still to do (team)

1. Confirm the slot grid and extra rules with Mr. Haroon. Update `config.py`.
2. Run `python scripts/run_experiments.py` on the final dataset and use `experiments/results/` in the report.
3. Write the report and record the demo. Cite all coding help, including the AI assistance used to write the solvers (brief §8). Every member should read `ga.py`, `sa.py` and `incremental.py` before the viva.
