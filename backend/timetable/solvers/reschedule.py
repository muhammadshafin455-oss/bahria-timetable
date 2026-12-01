"""Re-scheduling: repair an existing timetable after a disruption with minimal changes.

Steps
  1. Apply the disruption (teacher becomes unavailable, or a room closes) to a copy of the
     problem and rebuild the legal domains.
  2. Find the affected events: those whose current (slot, room) is no longer legal.
  3. Take them out and re-insert them greedily at clash-free legal positions. Nothing else moves.
  4. Polish with Simulated Annealing restricted to the affected events and their "neighbours"
     (events sharing a teacher or section with them). The objective gets an extra
     `move_penalty` per event that ends up away from its original position, so SA only moves an
     unaffected class if that clearly improves the timetable (minimal perturbation).

  5. Escalation: if clashes remain, run the same penalised SA once more with every class movable.
     The move penalty still keeps the number of changed classes small.

Everything outside the neighbourhood stays exactly where it was (unless escalation was needed), so the published timetable
changes as little as possible instead of being rebuilt from scratch.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Optional

from ..model import Timetable
from ..problem import Problem
from . import greedy, sa
from .base import SolverResult

MOVE_PENALTY = 20.0  # cost of moving one unaffected class; above most single soft gains
POLISH_SECONDS = 3.0


@dataclass
class Disruption:
    teacher_id: Optional[str] = None
    # (day, slot) cells the teacher can no longer teach; empty with a teacher_id = whole week.
    teacher_cells: list[tuple[int, int]] = field(default_factory=list)
    room_id: Optional[str] = None  # room closed for the week


def apply_disruption(problem: Problem, d: Disruption) -> Problem:
    """Return a copy of the problem with the disruption applied (event indices stay stable)."""
    p = copy.deepcopy(problem)
    if d.teacher_id:
        cells = d.teacher_cells or [(day, s) for day in range(p.grid.n_days) for s in range(p.grid.slots_per_day)]
        p.teachers[d.teacher_id].unavailable.update(cells)
    if d.room_id:
        for room in p.rooms:
            if room.id == d.room_id:
                room.closed = True
    p.rebuild_domains()
    return p


def affected_events(problem: Problem, tt: Timetable) -> list[int]:
    """Events whose current placement is no longer legal, plus placeable unassigned ones."""
    out = []
    for i, dom in enumerate(problem.domains):
        placed = (int(tt.start[i]), int(tt.room[i]))
        if placed[0] < 0:
            if dom:
                out.append(i)
        elif placed not in set(dom):
            out.append(i)
    return out


def reschedule(
    problem: Problem,
    tt: Timetable,
    d: Disruption,
    seed: int = 0,
    move_penalty: float = MOVE_PENALTY,
    polish_seconds: float = POLISH_SECONDS,
) -> tuple[Problem, SolverResult, list[int]]:
    new_problem = apply_disruption(problem, d)
    affected = affected_events(new_problem, tt)
    work = tt.copy()
    for i in affected:
        work.unassign(i)
    placed = greedy.solve(new_problem, seed=seed, timetable=work, events=affected)
    if not affected:
        placed.algorithm = "reschedule"
        return new_problem, placed, affected

    teachers = {new_problem.events[i].teacher_id for i in affected}
    sections = {s for i in affected for s in new_problem.events[i].section_ids}
    movable = [
        e.index
        for e in new_problem.events
        if e.index in set(affected) or e.teacher_id in teachers or sections & set(e.section_ids)
    ]
    result = sa.solve(
        new_problem,
        seed=seed,
        initial=placed.timetable,
        movable=movable,
        original=tt,
        move_penalty=move_penalty,
        max_seconds=polish_seconds,
        max_reheats=0,
    )
    if result.report.hard_violations:
        # Escalation: the neighbourhood was too small (e.g. a big room closed and the remaining big
        # rooms are used by other sections). Let every class move, still paying move_penalty
        # per displaced class, so only the classes that really have to move will move.
        result = sa.solve(
            new_problem,
            seed=seed,
            initial=result.timetable,
            original=tt,
            move_penalty=move_penalty,
            max_seconds=polish_seconds * 2,
            max_reheats=0,
        )
    result.algorithm = "reschedule"
    result.runtime_s += placed.runtime_s
    return new_problem, result, affected


def changed_events(before: Timetable, after: Timetable) -> int:
    return int(((before.start != after.start) | (before.room != after.room)).sum())
