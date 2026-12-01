import random
from pathlib import Path

import pytest

from timetable.cost import evaluate
from timetable.loader import load_dataset
from timetable.solvers import ga, greedy, sa
from timetable.solvers.common import DomainIndex, conflicting_events, random_timetable, repair
from timetable.solvers.incremental import CostState
from timetable.solvers.reschedule import Disruption, reschedule

DATA = Path(__file__).resolve().parents[1] / "data"
pytestmark = pytest.mark.skipif(not (DATA / "base").exists(), reason="run scripts/generate_dataset.py first")


@pytest.fixture(scope="module")
def base():
    return load_dataset(DATA / "base")[0]


@pytest.fixture(scope="module")
def small():
    return load_dataset(DATA / "scale_50")[0]


def test_delta_evaluation_matches_full_evaluation(base):
    """The SA speed-up must not change the answer: running total == full evaluate() always."""
    rng = random.Random(7)
    idx = DomainIndex(base)
    state = CostState(base, random_timetable(base, rng, idx))
    assert state.total == pytest.approx(evaluate(base, state.tt).total)
    for _ in range(3000):
        i, j = rng.choice(idx.placeable), rng.choice(idx.placeable)
        u = rng.random()
        if u < 0.1:
            moves = [(i, -1, -1)]
        elif u < 0.4 and i != j:
            moves = [(i, *state.position(j)), (j, *state.position(i))]
        else:
            moves = [(i, *rng.choice(idx.lists[i]))]
        state.apply(moves)
        if rng.random() < 0.3:
            state.undo()
    assert state.total == pytest.approx(evaluate(base, state.tt).total)


def test_repair_removes_almost_all_clashes(base):
    """A fully random timetable has ~160 clashing classes; repair leaves at most a handful."""
    idx = DomainIndex(base)
    for seed in range(5):
        rng = random.Random(seed)
        tt = random_timetable(base, rng, idx)
        before = len(conflicting_events(base, tt))
        repair(base, tt, rng)
        assert len(conflicting_events(base, tt)) <= max(10, before // 10)


def test_sa_is_feasible_and_beats_greedy(small):
    start = greedy.solve(small, seed=0)
    result = sa.solve(small, seed=0, max_iterations=20_000)
    assert result.report.hard_violations == 0
    assert result.report.total <= start.report.total
    assert result.history == sorted(result.history, reverse=True)  # best-so-far never rises


def test_sa_is_reproducible(small):
    a = sa.solve(small, seed=5, max_iterations=5_000)
    b = sa.solve(small, seed=5, max_iterations=5_000)
    assert (a.timetable.start == b.timetable.start).all() and a.report.total == b.report.total


def test_ga_improves_and_keeps_elite(small):
    result = ga.solve(small, seed=1, population=12, generations=15)
    assert result.report.hard_violations == 0
    assert result.history == sorted(result.history, reverse=True)
    assert result.history[-1] <= result.history[0]


def test_ga_without_repair_still_runs(small):
    result = ga.solve(small, seed=1, population=10, generations=5, repair=False, crossover="uniform")
    assert len(result.history) == 6


@pytest.fixture(scope="module")
def solved(base):
    return sa.solve(base, seed=0, max_iterations=10_000).timetable


def test_reschedule_teacher_day_moves_only_the_neighbourhood(base, solved):
    teacher = base.events[0].teacher_id
    day = int(solved.start[0]) // base.grid.slots_per_day
    cells = [(day, s) for s in range(base.grid.slots_per_day)]
    _, result, affected = reschedule(base, solved, Disruption(teacher_id=teacher, teacher_cells=cells), polish_seconds=1)
    tt = result.timetable
    assert 0 in affected and result.report.hard_violations == 0
    assert all(int(tt.start[i]) // base.grid.slots_per_day != day for i, e in enumerate(base.events) if e.teacher_id == teacher and tt.start[i] >= 0)
    sections = {s for i in affected for s in base.events[i].section_ids}
    for e in base.events:  # classes outside the neighbourhood never move
        if not (sections & set(e.section_ids)) and e.teacher_id != teacher:
            assert (tt.start[e.index], tt.room[e.index]) == (solved.start[e.index], solved.room[e.index])


def test_reschedule_room_closed_is_feasible_with_few_changes(base, solved):
    closed = 0
    _, result, affected = reschedule(base, solved, Disruption(room_id=base.rooms[closed].id), polish_seconds=1)
    tt = result.timetable
    assert affected and all(int(solved.room[i]) == closed for i in affected)
    assert all(int(r) != closed for r in tt.room)
    assert result.report.hard_violations == 0
    changed = int(((tt.start != solved.start) | (tt.room != solved.room)).sum())
    assert changed <= 2 * len(affected) + 15  # far fewer than the ~190 a rebuild would change
