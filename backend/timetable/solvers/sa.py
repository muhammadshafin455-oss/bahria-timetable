"""Simulated Annealing (SA).

State       one complete timetable (start slot + room for every event).
Start       the greedy timetable, so SA begins feasible or nearly so and spends its time on
            soft-constraint quality.
Neighbours  three move types, all producing legal domain values only:
              * move       one event to another (slot, room) in its domain. The destination is
                           sampled until a clash-free one is found (a blind random destination
                           clashes ~92% of the time on the base dataset, measured, so SA would waste
                           almost every move). Half of the moves target an event that is currently
                           clashing, which removes hard violations fast.
              * swap       two events of equal length exchange time slots, usually two events of
                           the same section (which can never create a section clash).
              * room       an event keeps its time and changes room (reduces room changes).
Acceptance  Metropolis rule: always accept delta <= 0, otherwise accept with probability
            exp(-delta / T). Early on (T high) SA explores; later (T low) it only descends.
T0          set automatically: sample random moves and choose T0 so that a share `acceptance_start`
            (default 30%) of worsening soft-only moves is accepted at the start:
            T0 = -mean(delta+) / ln(acceptance_start).
Cooling     geometric, T <- alpha * T after every `iters_per_temp` moves.
Reheating   if the best cost has not improved for `reheat_after` temperature steps (or T reached
            `min_temp`), restart from the best timetable at T0 * reheat_factor, at most
            `max_reheats` times. This escapes local minima.
Speed       moves are scored with CostState delta evaluation (see incremental.py), not a full
            re-evaluation.
Re-schedule `movable`, `original` and `move_penalty` let re-scheduling run SA on a few events
            only, charging a penalty for every event moved away from its original position
            (minimal perturbation).

Stopping is by iteration budget (deterministic for a given seed). `max_seconds` is only a safety
cap.
"""
from __future__ import annotations

import math
import random
import time
from typing import Iterable, Optional

from ..cost import evaluate
from ..model import Timetable
from ..problem import Problem
from . import greedy
from .base import SolverResult
from .common import DomainIndex
from .incremental import CostState, Move

DEFAULT_PARAMS = {
    "alpha": 0.92,  # cooling rate
    "iters_per_temp": 300,  # moves per temperature step
    "acceptance_start": 0.3,  # share of worsening moves accepted at T0
    "min_temp": 0.05,
    "reheat_after": 20,  # cool temperature steps without improvement before reheating
    "stall_below": 0.1,  # stagnation is only counted once T < stall_below * T0
    "reheat_factor": 0.5,
    "max_reheats": 1,
    "p_move": 0.5,  # neighbourhood mix: move / swap / room-change (rest)
    "p_swap": 0.35,
    "target_conflicts": 0.5,  # share of moves aimed at clashing events
    "free_tries": 25,  # samples per move when looking for a clash-free destination
    "max_iterations": 150_000,
    "max_seconds": 60.0,
}


def solve(
    problem: Problem,
    seed: int = 0,
    initial: Optional[Timetable] = None,
    movable: Optional[Iterable[int]] = None,
    original: Optional[Timetable] = None,
    move_penalty: float = 0.0,
    **params,
) -> SolverResult:
    t_start = time.perf_counter()
    P = {**DEFAULT_PARAMS, **{k: v for k, v in params.items() if k in DEFAULT_PARAMS and v is not None}}
    rng = random.Random(seed)
    idx = DomainIndex(problem)

    start_tt = initial.copy() if initial is not None else greedy.solve(problem, seed=seed).timetable
    state = CostState(problem, start_tt)
    pool = [i for i in (movable if movable is not None else idx.placeable) if problem.domains[i]]
    if not pool:
        report = evaluate(problem, state.tt)
        return SolverResult("sa", state.tt, report, time.perf_counter() - t_start, [report.total])
    pool_set = set(pool)
    by_length: dict[int, list[int]] = {}
    for i in pool:
        by_length.setdefault(problem.events[i].length, []).append(i)
    # Swap partners: events of the same length sharing a section. Swapping their time slots can
    # never create a section clash, unlike a swap with an arbitrary event.
    same_section: dict[int, list[int]] = {}
    for i in pool:
        e = problem.events[i]
        same_section[i] = [
            j for j in by_length[e.length] if j != i and set(problem.events[j].section_ids) & set(e.section_ids)
        ]

    # Minimal-perturbation term (re-scheduling only): +move_penalty per event not at its original place.
    def displaced(i: int, g: int, r: int) -> int:
        return int(original is not None and (g != original.start[i] or r != original.room[i]))

    def penalty_delta(moves: list[Move]) -> float:
        if original is None or not move_penalty:
            return 0.0
        return move_penalty * sum(displaced(i, g, r) - displaced(i, *state.position(i)) for i, g, r in moves)

    conflicts: list[int] = []

    def propose() -> Optional[list[Move]]:
        u = rng.random()
        if u < P["p_move"]:
            targets = [c for c in conflicts if c in pool_set]
            i = rng.choice(targets) if targets and rng.random() < P["target_conflicts"] else rng.choice(pool)
            # Clash-aware move: sample domain values and take the first clash-free one. A blind
            # random value clashes ~90% of the time and would just be rejected.
            dom = idx.lists[i]
            g, r = rng.choice(dom)
            for _ in range(P["free_tries"]):
                if state.is_free(i, g, r):
                    break
                g, r = rng.choice(dom)
            return None if (g, r) == state.position(i) else [(i, g, r)]
        if u < P["p_move"] + P["p_swap"]:
            i = rng.choice(pool)
            partners = same_section[i]
            j = rng.choice(partners) if partners and rng.random() < 0.8 else rng.choice(by_length[problem.events[i].length])
            (gi, ri), (gj, rj) = state.position(i), state.position(j)
            if i == j or gi < 0 or gj < 0 or gi == gj:
                return None
            if (gj, ri) in idx.sets[i] and (gi, rj) in idx.sets[j]:  # swap times, keep rooms
                return [(i, gj, ri), (j, gi, rj)]
            if (gj, rj) in idx.sets[i] and (gi, ri) in idx.sets[j]:  # swap whole positions
                return [(i, gj, rj), (j, gi, ri)]
            return None
        i = rng.choice(pool)
        g, r = state.position(i)
        if g < 0:
            return None
        r2 = rng.choice(idx.rooms_at[i][g])
        return None if r2 == r else [(i, g, r2)]

    # ---- automatic initial temperature
    conflicts = state.conflicting()
    worsening = []
    for _ in range(300):
        mv = propose()
        if mv is None:
            continue
        d = state.apply(mv) + penalty_delta(mv)
        state.undo()
        if 0 < d < state.hw / 2:  # soft-only worsening moves; hard ones should stay rejected
            worsening.append(d)
    t0 = -(sum(worsening) / len(worsening)) / math.log(P["acceptance_start"]) if worsening else 1.0

    displaced_now = sum(displaced(i, *state.position(i)) for i in pool) if original is not None else 0
    current = state.total + move_penalty * displaced_now
    best, best_tt = current, state.tt.copy()
    history = [best]
    T, iterations, stall, reheats = t0, 0, 0, 0

    while True:
        conflicts = state.conflicting()
        improved = False
        for _ in range(P["iters_per_temp"]):
            iterations += 1
            mv = propose()
            if mv is None:
                continue
            pd = penalty_delta(mv)
            d = state.apply(mv) + pd
            if d <= 0 or rng.random() < math.exp(-d / T):
                current += d
                if current < best - 1e-9:
                    best, best_tt, improved = current, state.tt.copy(), True
            else:
                state.undo()
        history.append(round(best, 3))
        # Stagnation only counts once the system has cooled. While T is high SA is meant to
        # wander above the best cost, so "no new best" there is expected, not a sign of being stuck.
        stall = 0 if improved or T > t0 * P["stall_below"] else stall + 1

        if iterations >= P["max_iterations"] or time.perf_counter() - t_start > P["max_seconds"]:
            break
        T *= P["alpha"]
        if T < P["min_temp"] or stall >= P["reheat_after"]:
            if reheats >= P["max_reheats"]:
                break
            reheats += 1
            stall = 0
            T = t0 * P["reheat_factor"]
            state = CostState(problem, best_tt)  # continue from the best solution found so far
            current = best

    report = evaluate(problem, best_tt)
    return SolverResult("sa", best_tt, report, time.perf_counter() - t_start, history)
