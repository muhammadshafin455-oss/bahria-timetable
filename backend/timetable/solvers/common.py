"""Building blocks shared by the Genetic Algorithm, Simulated Annealing and re-scheduling.

Everything here works on *domain values* only: every (start slot, room) a solver ever writes
comes from problem.domains[i]. That guarantees the static hard constraints (room type,
capacity, blocked slots, teacher availability, labs inside one day) by construction, so the
metaheuristics only have to remove clashes and reduce soft penalties.
"""
from __future__ import annotations

import random
from collections import Counter, defaultdict
from typing import Iterable, Optional

from ..model import Timetable
from ..problem import Problem
from .base import Occupancy


class DomainIndex:
    """Fast look-ups over problem.domains, built once per solver run."""

    def __init__(self, problem: Problem) -> None:
        self.lists = problem.domains
        self.sets = [set(d) for d in problem.domains]  # O(1) "is this value legal?" checks
        self.placeable = [i for i, d in enumerate(problem.domains) if d]
        by_length: dict[int, list[int]] = defaultdict(list)
        for i in self.placeable:
            by_length[problem.events[i].length].append(i)
        self.by_length = dict(by_length)
        # rooms_at[i][g] = legal rooms for event i if it starts at slot g (for room-only moves).
        self.rooms_at: list[dict[int, list[int]]] = []
        for dom in problem.domains:
            m: dict[int, list[int]] = defaultdict(list)
            for g, r in dom:
                m[g].append(r)
            self.rooms_at.append(dict(m))


def random_timetable(problem: Problem, rng: random.Random, index: DomainIndex) -> Timetable:
    """Every event gets a uniformly random legal (slot, room). Usually full of clashes."""
    tt = Timetable.empty(len(problem.events))
    for i in index.placeable:
        tt.assign(i, *rng.choice(index.lists[i]))
    return tt


def conflicting_events(problem: Problem, tt: Timetable) -> list[int]:
    """Events involved in a teacher/room/section clash, plus placeable events left unassigned."""
    t_occ: Counter = Counter()
    r_occ: Counter = Counter()
    s_occ: Counter = Counter()
    for e in problem.events:
        g = int(tt.start[e.index])
        if g < 0:
            continue
        r = int(tt.room[e.index])
        for x in range(g, g + e.length):
            t_occ[(e.teacher_id, x)] += 1
            r_occ[(r, x)] += 1
            for s in e.section_ids:
                s_occ[(s, x)] += 1
    out = []
    for e in problem.events:
        g = int(tt.start[e.index])
        if g < 0:
            if problem.domains[e.index]:
                out.append(e.index)
            continue
        r = int(tt.room[e.index])
        if any(
            t_occ[(e.teacher_id, x)] > 1 or r_occ[(r, x)] > 1 or any(s_occ[(s, x)] > 1 for s in e.section_ids)
            for x in range(g, g + e.length)
        ):
            out.append(e.index)
    return out


def repair(
    problem: Problem,
    tt: Timetable,
    rng: random.Random,
    movable: Optional[Iterable[int]] = None,
    passes: int = 3,
) -> Timetable:
    """Greedy clash repair, applied in place (and returned).

    1. Walk the events in random order. An event that does not clash with anything kept so far
       stays exactly where it is. This preserves as much of the parent's structure as possible.
    2. Events that clash (or are unassigned) are taken out, then re-inserted most-constrained
       first at the best clash-free legal position, using the same scoring as the greedy
       constructor (spread a course over the week, keep a section's day compact).
    3. If an event has no clash-free position left it goes back to where it was (still
       clashing). The penalty in the cost function then pushes the search away from it.

    `movable` restricts which events repair may move (used by re-scheduling). Others stay put.
    If clashes remain, the whole procedure is repeated (up to `passes` times) with a new random
    order: a different "keep" order often frees exactly the slot a stuck event needed.
    """
    allowed = None if movable is None else set(movable)
    for _ in range(passes):
        if _repair_pass(problem, tt, rng, allowed) == 0:
            break
    return tt


def _repair_pass(problem: Problem, tt: Timetable, rng: random.Random, allowed: Optional[set]) -> int:
    """One repair sweep. Returns how many events are still clashing or unplaced afterwards."""
    occ = Occupancy(problem)
    order = list(range(len(problem.events)))
    rng.shuffle(order)
    pending: list[int] = []
    for i in order:
        e = problem.events[i]
        g, r = int(tt.start[i]), int(tt.room[i])
        if g < 0:
            if problem.domains[i] and (allowed is None or i in allowed):
                pending.append(i)
            continue
        if occ.is_free(e, g, r) or (allowed is not None and i not in allowed):
            occ.place(e, g, r)
        else:
            pending.append(i)

    pending.sort(key=lambda i: (len(problem.domains[i]), -problem.events[i].length))
    stuck = 0
    for i in pending:
        e = problem.events[i]
        best, best_score = None, float("inf")
        for g, r in problem.domains[i]:
            if occ.is_free(e, g, r):
                score = occ.placement_score(e, g) + rng.random()
                if score < best_score:
                    best, best_score = (g, r), score
        if best is not None:
            tt.assign(i, *best)
            occ.place(e, *best)
        else:
            stuck += 1
            if tt.start[i] >= 0:
                occ.place(e, int(tt.start[i]), int(tt.room[i]))
    return stuck
