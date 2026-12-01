from pathlib import Path

import pytest

from timetable.cost import evaluate
from timetable.loader import load_dataset
from timetable.model import LAB, LECTURE, Course, Grid, Offering, Room, Section, Teacher, Timetable
from timetable.problem import Problem
from timetable.solvers import greedy
from timetable.solvers.reschedule import Disruption, reschedule

DATA = Path(__file__).resolve().parents[1] / "data" / "base"


def tiny() -> Problem:
    return Problem.build(
        Grid(),
        {"T1": Teacher("T1", "A"), "T2": Teacher("T2", "B")},
        [Room("R1", "R1", 50, LECTURE), Room("L1", "L1", 50, LAB)],
        {"S1": Section("S1", "S1", 25), "S2": Section("S2", "S2", 25)},
        {"C1": Course("C1", "Theory", 2, LECTURE), "C2": Course("C2", "Lab", 1, LAB)},
        [Offering("O1", "C1", ("S1",), "T1"), Offering("O2", "C2", ("S1", "S2"), "T1")],
    )


def test_events_expand_by_credit_hours_and_labs():
    p = tiny()
    assert [e.length for e in p.events] == [1, 1, 3]
    assert p.events[2].size == 50


def test_clashes_are_counted():
    p = tiny()
    tt = Timetable.empty(len(p.events))
    tt.assign(0, 0, 0)
    tt.assign(1, 0, 0)  # same teacher, room and section at the same time as event 0
    tt.assign(2, 6, 1)
    hard = evaluate(p, tt).hard
    assert hard["teacher_clash"] == 1 and hard["room_clash"] == 1 and hard["section_clash"] == 1


def test_lab_domain_respects_day_boundary_and_room_type():
    p = tiny()
    S = p.grid.slots_per_day
    assert all(g % S + 3 <= S and p.rooms[r].kind == LAB for g, r in p.domains[2])


@pytest.mark.skipif(not DATA.exists(), reason="run scripts/generate_dataset.py first")
def test_sample_loads_and_greedy_runs():
    p, issues = load_dataset(DATA)
    assert not [i for i in issues if i.severity == "error"]
    result = greedy.solve(p, seed=1)
    assert result.report.hard["teacher_clash"] == 0  # greedy never creates clashes
    _, repaired, _ = reschedule(p, result.timetable, Disruption(room_id=p.rooms[0].id))
    assert all(int(r) != 0 for r in repaired.timetable.room if r >= 0)
