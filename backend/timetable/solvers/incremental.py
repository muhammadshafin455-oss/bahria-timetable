"""Incremental (delta) cost evaluation for local search.

cost.evaluate() rebuilds every counter from scratch: about 1.5 ms on the base dataset.
Simulated Annealing makes 100,000+ moves, so that alone would take minutes.

Every term of the cost function is a sum of *local* pieces, each keyed by something small:

    hard clashes         per (teacher, slot), (room, slot), (section, slot)
    gaps / >3 in a row /
    room changes         per (section, day)
    >3 in a row          per (teacher, day)
    daily imbalance      per teacher
    course same day      per offering
    preferences, last
    slot, static hard    per event (teacher and student preferences)
    building changes     per (section, day)

A move touches only one or two events, so only the pieces keyed by *their* teacher, rooms,
sections, slots, days and offering can change. CostState keeps all counters up to date and
computes  delta = (those pieces after the move) - (those pieces before the move)  in
microseconds. tests/test_solvers.py checks that the running total always equals a full
evaluate(), so the speed-up does not cost correctness.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from typing import Optional

from .. import config
from ..cost import _gaps, _overload, preference_hits
from ..model import LECTURE, Timetable
from ..problem import Problem

Move = tuple[int, int, int]  # (event index, new start slot, new room); start -1 = unassign


def _bump(counter: Counter, key, sign: int) -> None:
    v = counter[key] + sign
    if v:
        counter[key] = v
    else:
        del counter[key]


class CostState:
    def __init__(
        self,
        problem: Problem,
        tt: Timetable,
        weights: Optional[dict[str, float]] = None,
        hard_weight: Optional[float] = None,
    ) -> None:
        self.p = problem
        self.tt = tt.copy()
        self.S = problem.grid.slots_per_day
        self.D = problem.grid.n_days
        self.w = dict(weights or config.SOFT_WEIGHTS)
        self.hw = config.HARD_WEIGHT if hard_weight is None else hard_weight

        self.t_occ: Counter = Counter()  # (teacher, slot) -> classes
        self.r_occ: Counter = Counter()  # (room, slot) -> classes
        self.s_occ: Counter = Counter()  # (section, slot) -> classes
        self.sec_slots: dict = defaultdict(Counter)  # (section, day) -> {slot: classes}
        self.sec_rooms: dict = defaultdict(Counter)  # (section, day) -> {room: cells}
        self.t_slots: dict = defaultdict(Counter)  # (teacher, day) -> {slot: classes}
        self.off_days: dict = defaultdict(Counter)  # offering -> {day: sessions}
        for e in problem.events:
            g = int(self.tt.start[e.index])
            if g >= 0:
                self._add(e.index, g, int(self.tt.room[e.index]), +1)
        self.total = self.full_cost()
        self._undo: list[Move] = []

    # ------------------------------------------------------------------ bookkeeping

    def _add(self, i: int, g: int, r: int, sign: int) -> None:
        e, S = self.p.events[i], self.S
        for x in range(g, g + e.length):
            d, s = divmod(x, S)
            _bump(self.t_occ, (e.teacher_id, x), sign)
            _bump(self.r_occ, (r, x), sign)
            _bump(self.t_slots[(e.teacher_id, d)], s, sign)
            for sec in e.section_ids:
                _bump(self.s_occ, (sec, x), sign)
                _bump(self.sec_slots[(sec, d)], s, sign)
                _bump(self.sec_rooms[(sec, d)], r, sign)
        _bump(self.off_days[e.offering_id], g // S, sign)

    # ------------------------------------------------------------------ local cost pieces

    def _event_cost(self, i: int, g: int, r: int) -> float:
        """Terms that depend on one event only: static hard checks, preferences, last slot."""
        e = self.p.events[i]
        if g < 0 or r < 0:
            return self.hw * e.length  # unassigned contact hours
        grid, S = self.p.grid, self.S
        day, slot = divmod(g, S)
        last = slot + e.length - 1
        room = self.p.rooms[r]
        teacher = self.p.teachers[e.teacher_id]
        hard = (last >= S) + (room.kind != e.kind) + (room.capacity < e.size)
        for x in range(g, g + e.length):
            cell = divmod(x, S)
            hard += (cell in grid.blocked) + (cell in teacher.unavailable)
        soft = self.w["teacher_preference"] * preference_hits(teacher.preferences, grid, day, slot, last)
        soft += self.w["student_preference"] * sum(
            preference_hits(self.p.sections[sec].preferences, grid, day, slot, last) for sec in e.section_ids
        )
        if e.kind == LECTURE and last == S - 1:
            soft += self.w["theory_last_slot"]
        return self.hw * hard + soft

    def _section_day(self, key) -> float:
        slots = self.sec_slots.get(key)
        if not slots:
            return 0.0
        occupied = set(slots)
        return (
            self.w["section_gaps"] * _gaps(occupied, key[1], self.p.grid)
            + self.w["consecutive_overload"] * _overload(occupied)
            + self.w["room_changes"] * (len(self.sec_rooms[key]) - 1)
            + self.w["building_changes"] * (len({self.p.rooms[r].building for r in self.sec_rooms[key]}) - 1)
        )

    def _teacher_day(self, key) -> float:
        slots = self.t_slots.get(key)
        return self.w["consecutive_overload"] * _overload(set(slots)) if slots else 0.0

    def _teacher(self, t: str) -> float:
        per_day = [len(self.t_slots.get((t, d), ())) for d in range(self.D)]
        return self.w["teacher_daily_imbalance"] * (max(per_day) - math.ceil(sum(per_day) / self.D))

    def _offering(self, o: str) -> float:
        days = self.off_days.get(o)
        return self.w["course_same_day"] * sum(v - 1 for v in days.values()) if days else 0.0

    def _clash(self, counter: Counter, key) -> float:
        c = counter.get(key, 0)
        return self.hw * (c - 1) if c > 1 else 0.0

    def full_cost(self) -> float:
        return (
            sum(self._event_cost(e.index, int(self.tt.start[e.index]), int(self.tt.room[e.index])) for e in self.p.events)
            + sum(self._clash(self.t_occ, k) for k in self.t_occ)
            + sum(self._clash(self.r_occ, k) for k in self.r_occ)
            + sum(self._clash(self.s_occ, k) for k in self.s_occ)
            + sum(self._section_day(k) for k in list(self.sec_slots))
            + sum(self._teacher_day(k) for k in list(self.t_slots))
            + sum(self._teacher(t) for t in self.p.teachers)
            + sum(self._offering(o) for o in list(self.off_days))
        )

    def _keys(self, positions: list[Move]):
        tk, rk, sk, sd, td, teachers, offerings = set(), set(), set(), set(), set(), set(), set()
        S = self.S
        for i, g, r in positions:
            e = self.p.events[i]
            teachers.add(e.teacher_id)
            offerings.add(e.offering_id)
            if g < 0:
                continue
            for x in range(g, g + e.length):
                d = x // S
                tk.add((e.teacher_id, x))
                rk.add((r, x))
                td.add((e.teacher_id, d))
                for sec in e.section_ids:
                    sk.add((sec, x))
                    sd.add((sec, d))
        return tk, rk, sk, sd, td, teachers, offerings

    def _local(self, keys) -> float:
        tk, rk, sk, sd, td, teachers, offerings = keys
        return (
            sum(self._clash(self.t_occ, k) for k in tk)
            + sum(self._clash(self.r_occ, k) for k in rk)
            + sum(self._clash(self.s_occ, k) for k in sk)
            + sum(self._section_day(k) for k in sd)
            + sum(self._teacher_day(k) for k in td)
            + sum(self._teacher(t) for t in teachers)
            + sum(self._offering(o) for o in offerings)
        )

    # ------------------------------------------------------------------ public API

    def position(self, i: int) -> tuple[int, int]:
        return int(self.tt.start[i]), int(self.tt.room[i])

    def apply(self, moves: list[Move]) -> float:
        """Apply the moves and return the change in total cost. undo() reverts the last apply."""
        olds = [(i, *self.position(i)) for i, _, _ in moves]
        keys = self._keys(olds + moves)
        before = self._local(keys) + sum(self._event_cost(*o) for o in olds)
        for i, g, r in olds:
            if g >= 0:
                self._add(i, g, r, -1)
        for i, g, r in moves:
            if g >= 0:
                self._add(i, g, r, +1)
            self.tt.start[i], self.tt.room[i] = g, r
        after = self._local(keys) + sum(self._event_cost(*m) for m in moves)
        delta = after - before
        self.total += delta
        self._undo = olds
        return delta

    def undo(self) -> None:
        self.apply(self._undo)

    def is_free(self, i: int, g: int, r: int) -> bool:
        """Would event i at (g, r) be clash-free? Its own current cells don't count against it."""
        e = self.p.events[i]
        g0, r0 = self.position(i)
        own = range(g0, g0 + e.length) if g0 >= 0 else range(0)
        for x in range(g, g + e.length):
            mine = 1 if x in own else 0
            if self.t_occ.get((e.teacher_id, x), 0) - mine > 0:
                return False
            if self.r_occ.get((r, x), 0) - (mine if r == r0 else 0) > 0:
                return False
            if any(self.s_occ.get((s, x), 0) - mine > 0 for s in e.section_ids):
                return False
        return True

    def conflicting(self) -> list[int]:
        """Events currently in a clash, plus placeable events that are unassigned."""
        out = []
        for e in self.p.events:
            g, r = self.position(e.index)
            if g < 0:
                if self.p.domains[e.index]:
                    out.append(e.index)
                continue
            for x in range(g, g + e.length):
                if (
                    self.t_occ[(e.teacher_id, x)] > 1
                    or self.r_occ[(r, x)] > 1
                    or any(self.s_occ[(s, x)] > 1 for s in e.section_ids)
                ):
                    out.append(e.index)
                    break
        return out
