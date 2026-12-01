"""Genetic Algorithm (GA).

Chromosome  a Timetable: gene i = (start slot, room) of event i. Genes only take legal domain
            values, so room type, capacity, blocked slots and teacher availability always hold.
            A 3-hour lab is ONE gene covering 3 consecutive slots, so labs can never be split.
            (A binary encoding was rejected: most bit strings would decode to illegal timetables.)
Population  `greedy_share` of the individuals come from the greedy constructor with different
            seeds (good starting points). The rest are random-from-domain and then repaired
            (diversity).
Fitness     cost.evaluate(...).total, minimised. HARD_WEIGHT = 1000 makes every feasible
            timetable fitter than every infeasible one.
Selection   tournament of size k: pick k random individuals, the fittest becomes a parent.
            k controls selection pressure.
Crossover   "section" (default): for every section, the child inherits ALL of that section's
            events from parent A or from parent B. A section's day is a building block (its gaps
            and compactness depend on all of its classes together), so crossover keeps it whole.
            "uniform": each gene from a random parent, kept for the ablation study.
            One-point crossover is not offered: neighbouring genes are unrelated events, so a cut
            point has no meaning.
Mutation    each gene mutates with probability `mutation_rate`: either a new random domain value
            (move) or a time swap with another event of the same length.
Repair      `repair=True` (default) re-places clashing events at clash-free positions after
            crossover and mutation (see common.repair). `repair=False` is the "penalty only"
            strategy: infeasible children survive and the hard penalty selects against them.
            Comparing the two answers the brief's "repair, penalty or rejection" question.
Elitism     the best `elitism` individuals are copied unchanged, so the best cost never rises.
Stopping    `generations`, or `stall_generations` without improvement, or `max_seconds`.
"""
from __future__ import annotations

import random
import time

import numpy as np

from ..cost import evaluate
from ..model import Timetable
from ..problem import Problem
from . import greedy
from .base import SolverResult
from .common import DomainIndex, random_timetable, repair

DEFAULT_PARAMS = {
    "population": 30,
    "generations": 120,
    "crossover_rate": 0.9,
    "mutation_rate": 0.02,
    "tournament_k": 3,
    "elitism": 2,
    "greedy_share": 0.2,
    "crossover": "section",  # "section" | "uniform"
    "repair": True,
    "stall_generations": 40,
    "max_seconds": 120.0,  # safety cap only; normal stop is by generations/stall
}


def solve(problem: Problem, seed: int = 0, **params) -> SolverResult:
    t_start = time.perf_counter()
    P = {**DEFAULT_PARAMS, **{k: v for k, v in params.items() if k in DEFAULT_PARAMS and v is not None}}
    pop_size = max(4, int(P["population"]))
    elitism = min(int(P["elitism"]), pop_size - 1)
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    idx = DomainIndex(problem)
    n = len(problem.events)

    # Crossover groups: every event belongs to its first section (shared electives follow it).
    section_ids = {s: k for k, s in enumerate(problem.sections)}
    group = np.array([section_ids[e.section_ids[0]] for e in problem.events], dtype=np.int32)
    n_groups = len(section_ids)

    def fitness(tt: Timetable) -> float:
        return evaluate(problem, tt).total

    # ---- initial population
    population: list[Timetable] = []
    for _ in range(max(1, round(pop_size * P["greedy_share"]))):
        population.append(greedy.solve(problem, seed=rng.randrange(1 << 30)).timetable)
    while len(population) < pop_size:
        tt = random_timetable(problem, rng, idx)
        if P["repair"]:
            repair(problem, tt, rng)
        population.append(tt)
    scores = [fitness(t) for t in population]

    def tournament() -> int:
        contenders = rng.sample(range(pop_size), min(int(P["tournament_k"]), pop_size))
        return min(contenders, key=scores.__getitem__)

    def crossover(a: Timetable, b: Timetable) -> Timetable:
        if P["crossover"] == "uniform":
            take_b = nrng.random(n) < 0.5
        else:
            take_b = (nrng.random(n_groups) < 0.5)[group]
        return Timetable(np.where(take_b, b.start, a.start).astype(np.int32), np.where(take_b, b.room, a.room).astype(np.int32))

    def mutate(tt: Timetable) -> None:
        k = int(nrng.binomial(len(idx.placeable), P["mutation_rate"]))
        for i in rng.sample(idx.placeable, k):
            if rng.random() < 0.5:
                tt.assign(i, *rng.choice(idx.lists[i]))  # move to a random legal value
                continue
            j = rng.choice(idx.by_length[problem.events[i].length])  # swap times
            gi, ri, gj, rj = int(tt.start[i]), int(tt.room[i]), int(tt.start[j]), int(tt.room[j])
            if j != i and gi >= 0 and gj >= 0 and (gj, ri) in idx.sets[i] and (gi, rj) in idx.sets[j]:
                tt.assign(i, gj, ri)
                tt.assign(j, gi, rj)

    best_i = min(range(pop_size), key=scores.__getitem__)
    best, best_tt = scores[best_i], population[best_i].copy()
    history = [best]
    stall = 0

    for _ in range(int(P["generations"])):
        ranked = sorted(range(pop_size), key=scores.__getitem__)
        next_pop = [population[i].copy() for i in ranked[:elitism]]
        next_scores = [scores[i] for i in ranked[:elitism]]
        while len(next_pop) < pop_size:
            a, b = tournament(), tournament()
            child = crossover(population[a], population[b]) if rng.random() < P["crossover_rate"] else population[a].copy()
            mutate(child)
            if P["repair"]:
                repair(problem, child, rng)
            next_pop.append(child)
            next_scores.append(fitness(child))
        population, scores = next_pop, next_scores

        gen_best = min(range(pop_size), key=scores.__getitem__)
        if scores[gen_best] < best - 1e-9:
            best, best_tt, stall = scores[gen_best], population[gen_best].copy(), 0
        else:
            stall += 1
        history.append(round(best, 3))
        if stall >= P["stall_generations"] or time.perf_counter() - t_start > P["max_seconds"]:
            break

    report = evaluate(problem, best_tt)
    return SolverResult("ga", best_tt, report, time.perf_counter() - t_start, history)
