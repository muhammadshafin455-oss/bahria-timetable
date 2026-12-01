"""Experiment runner (Task 4): many solver runs in parallel worker processes.

Used by the /api/compare and /api/sweep endpoints and by scripts/run_experiments.py.
Each run happens in its own process, so 10 seeds take roughly the time of one on a multi-core
machine. Runtimes are measured inside each worker, so they are per-run times, not wall time.
"""
from __future__ import annotations

import os
import statistics
from concurrent.futures import ProcessPoolExecutor
from typing import Any, Optional

from . import config
from .problem import Problem
from .solvers import SOLVERS

_pool: Optional[ProcessPoolExecutor] = None


def _workers() -> int:
    # MAX_WORKERS caps parallelism on small cloud machines (e.g. 1 on a free 512 MB instance).
    env = os.environ.get("MAX_WORKERS")
    return max(1, int(env)) if env else max(1, (os.cpu_count() or 2) // 2)


def _executor() -> ProcessPoolExecutor:
    global _pool
    if _pool is None:
        # Half the logical cores: keeps per-run timings honest (no hyper-threading / efficiency-core
        # contention) while still running ~8 seeds at once on a typical laptop.
        _pool = ProcessPoolExecutor(max_workers=_workers())
    return _pool


def run_one(problem: Problem, algorithm: str, seed: int, params: dict, weights: dict, hard_weight: float) -> dict:
    # Worker processes don't share memory: pass the current objective weights explicitly.
    config.SOFT_WEIGHTS.clear()
    config.SOFT_WEIGHTS.update(weights)
    config.HARD_WEIGHT = hard_weight
    r = SOLVERS[algorithm](problem, seed=seed, **params)
    return {
        "seed": seed,
        "total": r.report.total,
        "hard_violations": r.report.hard_violations,
        "soft_penalty": r.report.soft_penalty,
        "feasible": r.report.feasible,
        "runtime": r.runtime_s,
        "hard": r.report.hard,
        "soft": r.report.soft,
        "history": r.history,
    }


def run_many(jobs: list[tuple[Problem, str, int, dict]]) -> list[dict]:
    """jobs = [(problem, algorithm, seed, params)] -> results in the same order."""
    weights, hw = dict(config.SOFT_WEIGHTS), config.HARD_WEIGHT
    if len(jobs) == 1 or _workers() == 1:
        return [run_one(p, a, s, prm, weights, hw) for p, a, s, prm in jobs]
    pool = _executor()
    futures = [pool.submit(run_one, p, a, s, prm, weights, hw) for p, a, s, prm in jobs]
    return [f.result() for f in futures]


def stats(values: list[float]) -> dict[str, float]:
    return {
        "mean": round(statistics.mean(values), 4),
        "std": round(statistics.stdev(values), 4) if len(values) > 1 else 0.0,
        "min": round(min(values), 4),
        "max": round(max(values), 4),
    }


def summarize(runs: list[dict]) -> dict[str, Any]:
    best = min(runs, key=lambda r: r["total"])
    violations: dict[str, float] = {}
    soft_counts: dict[str, float] = {}
    for r in runs:
        for k, v in r["hard"].items():
            violations[k] = violations.get(k, 0) + v / len(runs)
        for k, v in r["soft"].items():
            soft_counts[k] = soft_counts.get(k, 0) + v / len(runs)
    return {
        "runs": len(runs),
        "hard": stats([r["hard_violations"] for r in runs]),
        "soft": stats([r["soft_penalty"] for r in runs]),
        "total": stats([r["total"] for r in runs]),
        "runtime": stats([r["runtime"] for r in runs]),
        "feasible_rate": sum(r["feasible"] for r in runs) / len(runs),
        "best_history": best["history"],
        "violations": {k: round(v, 2) for k, v in violations.items()},
        "soft_violations": {k: round(v, 2) for k, v in soft_counts.items()},
    }
