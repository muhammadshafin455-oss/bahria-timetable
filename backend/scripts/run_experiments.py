"""Reproduce every experiment in the report (Task 4) and save tables + figures.

Usage (from backend/):
    python scripts/run_experiments.py              # full run, 10 seeds (several minutes)
    python scripts/run_experiments.py --seeds 3    # quick check

Outputs go to ../experiments/results/:
    comparison.csv            algorithm x dataset size, mean/std of hard, soft, runtime, feasibility
    error_analysis.csv        average hard violations per type
    sweep_<alg>_<param>.csv   parameter studies
    fig_*.png                 convergence, quality, scalability, robustness, parameter plots
"""
from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from timetable import config  # noqa: E402
from timetable.experiment import run_many, summarize  # noqa: E402
from timetable.loader import load_dataset  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "backend" / "data"
OUT = ROOT / "experiments" / "results"
DATASETS = ["scale_50", "base", "scale_150"]
ALGORITHMS = ["greedy", "ga", "sa"]
COLORS = {"greedy": "#94a3b8", "ga": "#0891b2", "sa": "#4f46e5"}
NAMES = {"greedy": "Greedy", "ga": "GA", "sa": "SA"}
SWEEPS = [
    ("sa", "alpha", [0.85, 0.9, 0.92, 0.95]),
    ("sa", "iters_per_temp", [100, 200, 300, 500]),
    ("sa", "target_conflicts", [0.0, 0.5, 1.0]),
    ("ga", "mutation_rate", [0.005, 0.01, 0.02, 0.05]),
    ("ga", "population", [10, 20, 30, 50]),
    ("ga", "repair", [True, False]),
    ("ga", "crossover", ["section", "uniform"]),
]


def write_csv(path: Path, head: list[str], rows: list[list]) -> None:
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(head)
        w.writerows(rows)
    print("wrote", path.relative_to(ROOT))


def comparison(seeds: int) -> None:
    problems = {ds: load_dataset(DATA / ds)[0] for ds in DATASETS}
    jobs, keys = [], []
    for ds in DATASETS:
        for alg in ALGORITHMS:
            keys.append((ds, alg, len(jobs)))
            jobs.extend((problems[ds], alg, s, {}) for s in range(seeds))
    print(f"comparison: {len(jobs)} runs…")
    results = run_many(jobs)
    raw = {(ds, alg): results[i:i + seeds] for ds, alg, i in keys}
    summary = {k: summarize(v) for k, v in raw.items()}

    write_csv(
        OUT / "comparison.csv",
        ["dataset", "sessions", "algorithm", "runs", "hard_mean", "hard_std", "soft_mean", "soft_std", "runtime_mean_s", "runtime_std_s", "feasible_rate"],
        [[ds, len(problems[ds].events), alg, s["runs"], s["hard"]["mean"], s["hard"]["std"], s["soft"]["mean"], s["soft"]["std"],
          s["runtime"]["mean"], s["runtime"]["std"], s["feasible_rate"]] for (ds, alg), s in summary.items()],
    )
    hard_keys = sorted({k for s in summary.values() for k in s["violations"]})
    write_csv(OUT / "error_analysis.csv", ["dataset", "algorithm", *hard_keys],
              [[ds, alg, *[s["violations"].get(k, 0) for k in hard_keys]] for (ds, alg), s in summary.items()])

    # Error analysis, soft side: average violation COUNT per constraint, and its weighted share.
    soft_keys = list(config.SOFT_WEIGHTS)
    write_csv(OUT / "soft_analysis.csv", ["dataset", "algorithm", *soft_keys],
              [[ds, alg, *[s["soft_violations"].get(k, 0) for k in soft_keys]] for (ds, alg), s in summary.items()])
    fig, ax = plt.subplots(figsize=(9, 4.2))
    width = 0.27
    for k, alg in enumerate(ALGORITHMS):
        vals = [summary[("base", alg)]["soft_violations"].get(key, 0) * config.SOFT_WEIGHTS[key] for key in soft_keys]
        ax.barh([y + (k - 1) * width for y in range(len(soft_keys))], vals, width, color=COLORS[alg], label=NAMES[alg])
    ax.set_yticks(range(len(soft_keys)), [k.replace("_", " ") for k in soft_keys])
    ax.invert_yaxis()
    ax.set(title="Error analysis: weighted soft penalty by constraint (base, mean of seeds)", xlabel="penalty contribution")
    ax.grid(axis="x", alpha=0.3)
    ax.legend()
    fig.tight_layout()
    fig.savefig(OUT / "fig_soft_breakdown.png", dpi=160)

    # Convergence on the base dataset (best run of each metaheuristic)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    for ax, alg, xlabel in [(axes[0], "sa", "temperature step"), (axes[1], "ga", "generation")]:
        for r in raw[("base", alg)]:
            ax.plot(r["history"], color=COLORS[alg], alpha=0.25, lw=1)
        ax.plot(summary[("base", alg)]["best_history"], color=COLORS[alg], lw=2, label="best run")
        ax.set(title=f"{NAMES[alg]} convergence (base, {seeds} seeds)", xlabel=xlabel, ylabel="best total cost")
        ax.grid(alpha=0.3)
        ax.legend()
    fig.tight_layout()
    fig.savefig(OUT / "fig_convergence.png", dpi=160)

    # Quality (soft penalty) per dataset size, with std error bars
    fig, ax = plt.subplots(figsize=(7, 4))
    width = 0.27
    for k, alg in enumerate(ALGORITHMS):
        means = [summary[(ds, alg)]["soft"]["mean"] for ds in DATASETS]
        stds = [summary[(ds, alg)]["soft"]["std"] for ds in DATASETS]
        ax.bar([x + (k - 1) * width for x in range(len(DATASETS))], means, width, yerr=stds, capsize=3, color=COLORS[alg], label=NAMES[alg])
    ax.set_xticks(range(len(DATASETS)), ["50%", "100%", "150%"])
    ax.set(title="Soft penalty by problem size (mean ± std)", xlabel="problem size", ylabel="soft penalty (lower is better)")
    ax.grid(axis="y", alpha=0.3)
    ax.legend()
    fig.tight_layout()
    fig.savefig(OUT / "fig_quality.png", dpi=160)

    # Scalability: runtime vs number of sessions
    fig, ax = plt.subplots(figsize=(7, 4))
    sizes = [len(problems[ds].events) for ds in DATASETS]
    for alg in ALGORITHMS:
        ax.errorbar(sizes, [summary[(ds, alg)]["runtime"]["mean"] for ds in DATASETS],
                    yerr=[summary[(ds, alg)]["runtime"]["std"] for ds in DATASETS], marker="o", capsize=3, color=COLORS[alg], label=NAMES[alg])
    ax.set(title="Scalability", xlabel="weekly sessions", ylabel="runtime per run (s)")
    ax.grid(alpha=0.3)
    ax.legend()
    fig.tight_layout()
    fig.savefig(OUT / "fig_scalability.png", dpi=160)

    # Robustness: distribution over seeds on the base dataset
    fig, ax = plt.subplots(figsize=(7, 4))
    data = [[r["soft_penalty"] for r in raw[("base", alg)]] for alg in ALGORITHMS]
    box = ax.boxplot(data, patch_artist=True)
    ax.set_xticks(range(1, len(ALGORITHMS) + 1), [NAMES[a] for a in ALGORITHMS])
    for patch, alg in zip(box["boxes"], ALGORITHMS):
        patch.set_facecolor(COLORS[alg])
        patch.set_alpha(0.6)
    ax.set(title=f"Robustness across {seeds} seeds (base)", ylabel="soft penalty")
    ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    fig.savefig(OUT / "fig_robustness.png", dpi=160)
    plt.close("all")


def sweeps(seeds: int) -> None:
    problem = load_dataset(DATA / "base")[0]
    fig, axes = plt.subplots(2, 4, figsize=(16, 7))
    for ax, (alg, param, values) in zip(axes.flat, SWEEPS):
        print(f"sweep {alg}.{param}: {len(values) * seeds} runs…")
        results = run_many([(problem, alg, s, {param: v}) for v in values for s in range(seeds)])
        rows = [summarize(results[k * seeds:(k + 1) * seeds]) for k in range(len(values))]
        write_csv(OUT / f"sweep_{alg}_{param}.csv", [param, "soft_mean", "soft_std", "hard_mean", "runtime_mean_s", "feasible_rate"],
                  [[v, r["soft"]["mean"], r["soft"]["std"], r["hard"]["mean"], r["runtime"]["mean"], r["feasible_rate"]] for v, r in zip(values, rows)])
        labels = [str(v) for v in values]
        ax.bar(labels, [r["soft"]["mean"] for r in rows], yerr=[r["soft"]["std"] for r in rows], capsize=3, color=COLORS[alg], alpha=0.8)
        ax.set(title=f"{NAMES[alg]}: {param}", ylabel="soft penalty")
        ax.grid(axis="y", alpha=0.3)
        twin = ax.twinx()
        twin.plot(labels, [r["runtime"]["mean"] for r in rows], "o-", color="#d97706")
        twin.set_ylabel("runtime (s)", color="#d97706")
    for ax in list(axes.flat)[len(SWEEPS):]:
        ax.axis("off")
    fig.suptitle(f"Parameter sensitivity on the base dataset ({seeds} seeds per value; bars = soft penalty, line = runtime)")
    fig.tight_layout()
    fig.savefig(OUT / "fig_parameters.png", dpi=160)
    plt.close("all")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--sweep-seeds", type=int, default=5)
    ap.add_argument("--skip-sweeps", action="store_true")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    comparison(args.seeds)
    if not args.skip_sweeps:
        sweeps(args.sweep_seeds)
    print("done →", OUT)
