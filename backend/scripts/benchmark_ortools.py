"""Bonus: benchmark against an off-the-shelf solver (Google OR-Tools CP-SAT).

The same problem is given to CP-SAT as an exact constraint model:
  * one boolean per (event, legal (slot, room)) pair, exactly one chosen per event
  * at most one class per (teacher, slot), (room, slot) and (section, slot)   -> hard constraints
  * objective = the LINEAR part of our soft cost: teacher and student preferences, theory in the
    last slot, and "same course twice on one day". The remaining soft terms (gaps, >3 in a row,
    room/building changes, daily balance) are non-linear in this encoding and are left out, as
    is common when using MIP/CP solvers for timetabling.
Every solution is then scored with OUR cost function (cost.evaluate), so the numbers are directly
comparable with Greedy, GA and SA.

This solver is a benchmark only. It is not part of the app's search and not "our" algorithm.

Usage (from backend/):  python scripts/benchmark_ortools.py [--seconds 30]
Output: ../experiments/results/benchmark_ortools.csv and fig_benchmark.png
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from ortools.sat.python import cp_model  # noqa: E402

from timetable import config  # noqa: E402
from timetable.cost import evaluate, preference_hits  # noqa: E402
from timetable.loader import load_dataset  # noqa: E402
from timetable.model import LECTURE, Timetable  # noqa: E402
from timetable.problem import Problem  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "experiments" / "results"
DATASETS = ["scale_50", "base", "scale_150"]
SCALE = 10  # CP-SAT needs integer coefficients; weights are multiples of 0.5 at most


def solve_cpsat(problem: Problem, seconds: float, workers: int = 8) -> tuple[Timetable, str, float]:
    t0 = time.perf_counter()
    m = cp_model.CpModel()
    grid, S = problem.grid, problem.grid.slots_per_day
    w = config.SOFT_WEIGHTS
    x: dict[tuple[int, int], cp_model.IntVar] = {}
    cover: dict[tuple, list] = defaultdict(list)
    objective = []
    on_day: dict[tuple[str, int], list] = defaultdict(list)

    for e in problem.events:
        dom = problem.domains[e.index]
        if not dom:
            continue
        vars_e = []
        for k, (g, r) in enumerate(dom):
            v = m.NewBoolVar(f"x{e.index}_{k}")
            x[(e.index, k)] = v
            vars_e.append(v)
            day, slot = divmod(g, S)
            last = slot + e.length - 1
            for c in range(g, g + e.length):
                cover[("t", e.teacher_id, c)].append(v)
                cover[("r", r, c)].append(v)
                for s in e.section_ids:
                    cover[("s", s, c)].append(v)
            cost = w["teacher_preference"] * preference_hits(problem.teachers[e.teacher_id].preferences, grid, day, slot, last)
            cost += w["student_preference"] * sum(
                preference_hits(problem.sections[s].preferences, grid, day, slot, last) for s in e.section_ids
            )
            if e.kind == LECTURE and last == S - 1:
                cost += w["theory_last_slot"]
            if cost:
                objective.append(int(round(cost * SCALE)) * v)
            on_day[(e.offering_id, day)].append(v)
        m.AddExactlyOne(vars_e)

    for vs in cover.values():
        if len(vs) > 1:
            m.Add(sum(vs) <= 1)

    # course_same_day: penalty max(0, sessions_on_day - 1) per offering and day
    for (off, day), vs in on_day.items():
        if len(vs) > 1:
            extra = m.NewIntVar(0, len(vs), f"extra_{off}_{day}")
            m.Add(extra >= sum(vs) - 1)
            objective.append(int(round(w["course_same_day"] * SCALE)) * extra)

    m.Minimize(sum(objective))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = seconds
    solver.parameters.num_search_workers = workers
    solver.parameters.random_seed = 0
    status = solver.Solve(m)

    tt = Timetable.empty(len(problem.events))
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for (i, k), v in x.items():
            if solver.Value(v):
                tt.assign(i, *problem.domains[i][k])
    return tt, solver.StatusName(status), time.perf_counter() - t0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=30.0)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)

    ours: dict[tuple[str, str], dict] = {}
    comparison = OUT / "comparison.csv"
    if comparison.exists():
        with comparison.open() as f:
            for row in csv.DictReader(f):
                ours[(row["dataset"], row["algorithm"])] = row

    rows = []
    for ds in DATASETS:
        problem = load_dataset(ROOT / "backend" / "data" / ds)[0]
        tt, status, runtime = solve_cpsat(problem, args.seconds)
        rep = evaluate(problem, tt)
        print(f"{ds:10s} CP-SAT {status:9s} hard={rep.hard_violations} soft={rep.soft_penalty:.0f} time={runtime:.1f}s")
        rows.append([ds, len(problem.events), "or-tools cp-sat", status, rep.hard_violations, rep.soft_penalty, round(runtime, 2)])
        for alg in ("greedy", "ga", "sa"):
            r = ours.get((ds, alg))
            if r:
                rows.append([ds, len(problem.events), alg, "mean of seeds", r["hard_mean"], r["soft_mean"], r["runtime_mean_s"]])

    with (OUT / "benchmark_ortools.csv").open("w", newline="") as f:
        wr = csv.writer(f)
        wr.writerow(["dataset", "sessions", "solver", "status", "hard_violations", "soft_penalty", "runtime_s"])
        wr.writerows(rows)
    print("wrote", (OUT / "benchmark_ortools.csv").relative_to(ROOT))

    names = ["greedy", "ga", "sa", "or-tools cp-sat"]
    colors = {"greedy": "#94a3b8", "ga": "#0891b2", "sa": "#4f46e5", "or-tools cp-sat": "#d97706"}
    fig, ax = plt.subplots(figsize=(8, 4))
    width = 0.2
    for k, n in enumerate(names):
        vals = [float(next((r[5] for r in rows if r[0] == ds and r[2] == n), 0)) for ds in DATASETS]
        ax.bar([i + (k - 1.5) * width for i in range(len(DATASETS))], vals, width, color=colors[n], label=n)
    ax.set_xticks(range(len(DATASETS)), ["50%", "100%", "150%"])
    ax.set(title=f"Soft penalty: our solvers vs OR-Tools CP-SAT ({args.seconds:.0f} s limit)", ylabel="soft penalty (lower is better)")
    ax.grid(axis="y", alpha=0.3)
    ax.legend()
    fig.tight_layout()
    fig.savefig(OUT / "fig_benchmark.png", dpi=160)


if __name__ == "__main__":
    main()
