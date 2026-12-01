"""Institution-specific settings.

TODO(team): confirm every value here with the student advisor (Mr. Haroon) — slot grid,
Friday prayer window, CSP/event hours, and any extra rules.
"""
from __future__ import annotations

DAYS: tuple[str, ...] = ("Mon", "Tue", "Wed", "Thu", "Fri")
SLOT_LABELS: tuple[str, ...] = (
    "08:30-09:30",
    "09:30-10:30",
    "10:30-11:30",
    "11:30-12:30",
    "12:30-13:30",
    "13:30-14:30",
)

# (day index, slot index) cells where nothing may ever be scheduled.
FRIDAY_PRAYER: frozenset[tuple[int, int]] = frozenset({(4, 4), (4, 5)})
CSP_HOURS: frozenset[tuple[int, int]] = frozenset({(2, 5)})  # Wed last slot: CSP / society events
BLOCKED_SLOTS: frozenset[tuple[int, int]] = FRIDAY_PRAYER | CSP_HOURS

LAB_SESSION_SLOTS = 3  # a lab is one block of 3 consecutive slots
MAX_CONSECUTIVE = 3  # soft limit for teachers and sections

# Weighted objective: total = HARD_WEIGHT * hard_violations + sum(w_i * soft_i).
# HARD_WEIGHT dominates any realistic soft penalty, so a feasible timetable always beats an infeasible one.
HARD_WEIGHT = 1000.0

# Justify these with the department as stakeholder (Task 2). The ordering encodes the
# conflicting objectives in section 4.3 of the brief.
SOFT_WEIGHTS: dict[str, float] = {
    "section_gaps": 5.0,  # students: idle hours on campus are the top complaint
    "consecutive_overload": 4.0,  # fatigue for students and teachers (>3 in a row)
    "course_same_day": 4.0,  # pedagogy: spread a course's sessions across the week
    "teacher_preference": 3.0,  # below student gaps -> conflict "student gaps vs teacher prefs"
    "teacher_daily_imbalance": 2.0,  # conflict "compact students vs balanced teachers"
    "building_changes": 2.0,  # walking between blocks costs more than changing room in one block
    "student_preference": 2.0,  # student demands (e.g. "no classes Friday") submitted to the department
    "room_changes": 1.0,  # conflict "room utilisation vs student convenience"
    "theory_last_slot": 1.0,  # attention drops at the end of the day
}
