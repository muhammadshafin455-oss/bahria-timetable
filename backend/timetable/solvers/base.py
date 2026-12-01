"""Shared solver types and a clash-tracking helper."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from ..cost import CostReport
from ..model import Event, Timetable
from ..problem import Problem


@dataclass
class SolverResult:
    algorithm: str
    timetable: Timetable
    report: CostReport
    runtime_s: float
    history: list[float] = field(default_factory=list)  # best cost per iteration/generation


class Occupancy:
    """Tracks which (teacher, slot), (room, slot) and (section, slot) cells are taken.

    Lets constructive/repair steps test a placement in O(length) instead of re-running the
    full cost function. SA can reuse the same idea for delta evaluation.
    """

    def __init__(self, problem: Problem) -> None:
        self.p = problem
        self.S = problem.grid.slots_per_day
        self.teacher: set = set()
        self.room: set = set()
        self.section: set = set()
        self.offering_days: Counter = Counter()

    @classmethod
    def from_timetable(cls, problem: Problem, tt: Timetable) -> "Occupancy":
        occ = cls(problem)
        for e in problem.events:
            if tt.start[e.index] >= 0:
                occ.place(e, int(tt.start[e.index]), int(tt.room[e.index]))
        return occ

    def is_free(self, e: Event, g: int, r: int) -> bool:
        for x in range(g, g + e.length):
            if (e.teacher_id, x) in self.teacher or (r, x) in self.room:
                return False
            if any((s, x) in self.section for s in e.section_ids):
                return False
        return True

    def place(self, e: Event, g: int, r: int) -> None:
        for x in range(g, g + e.length):
            self.teacher.add((e.teacher_id, x))
            self.room.add((r, x))
            self.section.update((s, x) for s in e.section_ids)
        self.offering_days[(e.offering_id, g // self.S)] += 1

    def remove(self, e: Event, g: int, r: int) -> None:
        for x in range(g, g + e.length):
            self.teacher.discard((e.teacher_id, x))
            self.room.discard((r, x))
            for s in e.section_ids:
                self.section.discard((s, x))
        self.offering_days[(e.offering_id, g // self.S)] -= 1

    def placement_score(self, e: Event, g: int) -> float:
        """Cheap heuristic for constructive placement (lower is better)."""
        score = 10.0 * self.offering_days[(e.offering_id, g // self.S)]  # spread sessions over days
        first, last = g % self.S == 0, (g + e.length) % self.S == 0
        touches = any(
            (not first and (s, g - 1) in self.section) or (not last and (s, g + e.length) in self.section)
            for s in e.section_ids
        )
        return score - (2.0 if touches else 0.0)  # keep section days compact
