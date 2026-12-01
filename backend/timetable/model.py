"""Core domain entities and the solution representation."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from . import config

LECTURE = "lecture"
LAB = "lab"


@dataclass
class Teacher:
    id: str
    name: str
    max_load: int = 12  # weekly contact hours
    part_time: bool = False
    unavailable: set[tuple[int, int]] = field(default_factory=set)  # (day, slot) cells
    preferences: set[str] = field(default_factory=set)  # "no_early", "no_late", "day_off:Fri"


@dataclass
class Room:
    id: str
    name: str
    capacity: int
    kind: str  # LECTURE | LAB
    building: str = "Main"
    closed: bool = False  # set by re-scheduling when a room becomes unavailable


@dataclass
class Section:
    id: str
    name: str
    size: int
    # Student demands submitted to the department, same vocabulary as teacher preferences:
    # "no_early", "no_late", "day_off:Fri".
    preferences: set[str] = field(default_factory=set)


@dataclass
class Course:
    id: str
    title: str
    credit_hours: int
    kind: str  # LECTURE | LAB


@dataclass
class Offering:
    """One course taught by one teacher to one or more sections (shared electives list several)."""

    id: str
    course_id: str
    section_ids: tuple[str, ...]
    teacher_id: str


@dataclass(frozen=True)
class Event:
    """One weekly session of an offering. This is the unit the solvers place."""

    index: int
    offering_id: str
    course_id: str
    section_ids: tuple[str, ...]
    teacher_id: str
    kind: str
    length: int  # consecutive slots (1 for a lecture hour, 3 for a lab)
    size: int  # total students across all sections
    session: int  # 0..k-1 within the offering


@dataclass(frozen=True)
class Grid:
    days: tuple[str, ...] = config.DAYS
    slot_labels: tuple[str, ...] = config.SLOT_LABELS
    blocked: frozenset = config.BLOCKED_SLOTS

    @property
    def n_days(self) -> int:
        return len(self.days)

    @property
    def slots_per_day(self) -> int:
        return len(self.slot_labels)

    @property
    def n_slots(self) -> int:
        return self.n_days * self.slots_per_day

    def split(self, g: int) -> tuple[int, int]:
        """Global slot index -> (day, slot)."""
        return divmod(g, self.slots_per_day)


@dataclass
class Timetable:
    """Solution: for every event, a global start slot and a room index (-1 = unassigned).

    This is also the natural GA chromosome: gene i = (start[i], room[i]).
    """

    start: np.ndarray
    room: np.ndarray

    @classmethod
    def empty(cls, n_events: int) -> "Timetable":
        return cls(np.full(n_events, -1, dtype=np.int32), np.full(n_events, -1, dtype=np.int32))

    def copy(self) -> "Timetable":
        return Timetable(self.start.copy(), self.room.copy())

    def assign(self, i: int, g: int, r: int) -> None:
        self.start[i], self.room[i] = g, r

    def unassign(self, i: int) -> None:
        self.start[i], self.room[i] = -1, -1
