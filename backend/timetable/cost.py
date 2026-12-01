"""Cost function: hard-constraint violations and weighted soft penalties.

total = HARD_WEIGHT * hard_violations + sum(weight_k * soft_k)

The per-constraint breakdown is kept so the report can do error analysis (Task 4).
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from typing import Optional

from . import config
from .model import LECTURE, Grid, Timetable
from .problem import Problem

HARD_KEYS = (
    "unassigned_hours",  # every course must get its weekly contact hours
    "teacher_clash",
    "room_clash",
    "section_clash",
    "room_capacity",
    "room_type",
    "teacher_unavailable",
    "blocked_slot",  # Friday prayer, CSP hours
    "lab_split",  # lab block crosses a day boundary
)
SOFT_KEYS = tuple(config.SOFT_WEIGHTS)


@dataclass
class CostReport:
    hard: dict[str, int]
    soft: dict[str, float]
    hard_violations: int
    soft_penalty: float
    total: float

    @property
    def feasible(self) -> bool:
        return self.hard_violations == 0

    def to_dict(self) -> dict:
        return {**asdict(self), "feasible": self.feasible}


def evaluate(
    problem: Problem,
    tt: Timetable,
    weights: Optional[dict[str, float]] = None,
    hard_weight: Optional[float] = None,
) -> CostReport:
    weights = weights or config.SOFT_WEIGHTS
    hard_weight = config.HARD_WEIGHT if hard_weight is None else hard_weight
    grid = problem.grid
    S = grid.slots_per_day
    hard: dict[str, int] = {k: 0 for k in HARD_KEYS}
    soft: dict[str, float] = {k: 0.0 for k in SOFT_KEYS}

    teacher_occ: Counter = Counter()
    room_occ: Counter = Counter()
    section_occ: Counter = Counter()
    section_day: dict = defaultdict(set)  # (section, day) -> occupied slots
    teacher_day: dict = defaultdict(set)  # (teacher, day) -> occupied slots
    section_rooms: dict = defaultdict(set)  # (section, day) -> rooms used
    offering_days: dict = defaultdict(list)

    for e in problem.events:
        g0, r = int(tt.start[e.index]), int(tt.room[e.index])
        if g0 < 0 or r < 0:
            hard["unassigned_hours"] += e.length
            continue
        day, slot = divmod(g0, S)
        last = slot + e.length - 1
        if last >= S:
            hard["lab_split"] += 1
        room = problem.rooms[r]
        if room.kind != e.kind:
            hard["room_type"] += 1
        if room.capacity < e.size:
            hard["room_capacity"] += 1
        teacher = problem.teachers[e.teacher_id]

        for g in range(g0, g0 + e.length):
            d, s = divmod(g, S)
            if (d, s) in grid.blocked:
                hard["blocked_slot"] += 1
            if (d, s) in teacher.unavailable:
                hard["teacher_unavailable"] += 1
            teacher_occ[(e.teacher_id, g)] += 1
            room_occ[(r, g)] += 1
            teacher_day[(e.teacher_id, d)].add(s)
            for sec in e.section_ids:
                section_occ[(sec, g)] += 1
                section_day[(sec, d)].add(s)
                section_rooms[(sec, d)].add(r)

        soft["teacher_preference"] += preference_hits(teacher.preferences, grid, day, slot, last)
        if e.kind == LECTURE and last == S - 1:
            soft["theory_last_slot"] += 1
        for sec in e.section_ids:
            soft["student_preference"] += preference_hits(problem.sections[sec].preferences, grid, day, slot, last)
        offering_days[e.offering_id].append(day)

    hard["teacher_clash"] = _excess(teacher_occ)
    hard["room_clash"] = _excess(room_occ)
    hard["section_clash"] = _excess(section_occ)

    for (sec, d), slots in section_day.items():
        soft["section_gaps"] += _gaps(slots, d, grid)
        soft["consecutive_overload"] += _overload(slots)
        soft["room_changes"] += len(section_rooms[(sec, d)]) - 1
        soft["building_changes"] += len({problem.rooms[r].building for r in section_rooms[(sec, d)]}) - 1
    for slots in teacher_day.values():
        soft["consecutive_overload"] += _overload(slots)
    for days in offering_days.values():
        soft["course_same_day"] += len(days) - len(set(days))

    daily_load: dict = defaultdict(lambda: [0] * grid.n_days)
    for (t, d), slots in teacher_day.items():
        daily_load[t][d] = len(slots)
    for per_day in daily_load.values():
        fair = math.ceil(sum(per_day) / grid.n_days)
        soft["teacher_daily_imbalance"] += max(per_day) - fair

    hard_total = sum(hard.values())
    soft_total = sum(weights.get(k, 0.0) * v for k, v in soft.items())
    return CostReport(hard, soft, hard_total, round(soft_total, 3), round(hard_weight * hard_total + soft_total, 3))


def preference_hits(prefs: set[str], grid: Grid, day: int, slot: int, last: int) -> int:
    """How many of the given time preferences a class at (day, slot..last) breaks."""
    if not prefs:
        return 0
    hits = ("no_early" in prefs and slot == 0) + ("no_late" in prefs and last >= grid.slots_per_day - 1)
    if day < grid.n_days and f"day_off:{grid.days[day]}" in prefs:
        hits += 1
    return hits


def _excess(counter: Counter) -> int:
    return sum(c - 1 for c in counter.values() if c > 1)


def _gaps(slots: set[int], day: int, grid: Grid) -> int:
    """Idle slots between a section's first and last class of the day (blocked cells don't count)."""
    lo, hi = min(slots), max(slots)
    return sum(1 for s in range(lo, hi + 1) if s not in slots and (day, s) not in grid.blocked)


def _overload(slots: set[int]) -> int:
    """Slots beyond MAX_CONSECUTIVE in each run of back-to-back classes."""
    penalty, run, prev = 0, 0, None
    for s in sorted(slots):
        run = run + 1 if prev is not None and s == prev + 1 else 1
        if run > config.MAX_CONSECUTIVE:
            penalty += 1
        prev = s
    return penalty
