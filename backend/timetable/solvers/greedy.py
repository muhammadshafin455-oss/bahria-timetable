"""Greedy constructive baseline (most-constrained-event first).

Used three ways: as a baseline in the experiments, as the starting point for SA, and to seed
part of the GA's initial population.
"""
from __future__ import annotations

import random
import time
from typing import Iterable, Optional

from ..cost import evaluate
from ..model import Timetable
from ..problem import Problem
from .base import Occupancy, SolverResult


def solve(
    problem: Problem,
    seed: int = 0,
    timetable: Optional[Timetable] = None,
    events: Optional[Iterable[int]] = None,
    **_params,
) -> SolverResult:
    """Place `events` (default: every unassigned event) into `timetable` (default: empty).

    Already-assigned events are left where they are, which is what re-scheduling needs.
    """
    t0 = time.perf_counter()
    rng = random.Random(seed)
    tt = timetable.copy() if timetable is not None else Timetable.empty(len(problem.events))
    occ = Occupancy.from_timetable(problem, tt)
    todo = list(events) if events is not None else [e.index for e in problem.events if tt.start[e.index] < 0]
    # MRV ordering: smallest domain first, longer (lab) blocks before single lectures.
    todo.sort(key=lambda i: (len(problem.domains[i]), -problem.events[i].length, rng.random()))

    for i in todo:
        e = problem.events[i]
        best, best_score = None, float("inf")
        for g, r in problem.domains[i]:
            if not occ.is_free(e, g, r):
                continue
            score = occ.placement_score(e, g) + rng.random()  # random tie-break -> seed matters
            if score < best_score:
                best, best_score = (g, r), score
        if best is not None:
            tt.assign(i, *best)
            occ.place(e, *best)

    report = evaluate(problem, tt)
    return SolverResult("greedy", tt, report, time.perf_counter() - t0, [report.total])
