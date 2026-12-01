"""Problem instance: entities expanded into events, plus each event's static domain."""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from . import config
from .model import LAB, Course, Event, Grid, Offering, Room, Section, Teacher


@dataclass
class Problem:
    grid: Grid
    teachers: dict[str, Teacher]
    rooms: list[Room]
    sections: dict[str, Section]
    courses: dict[str, Course]
    offerings: list[Offering]
    events: list[Event] = field(default_factory=list)
    # domains[i] = every (global start slot, room index) that satisfies the *static* hard
    # constraints for event i: room type, capacity, blocked cells, teacher availability, and
    # labs not crossing a day boundary. Solvers only sample from here, so those constraints
    # hold by construction; the search only has to resolve clashes and soft penalties.
    domains: list[list[tuple[int, int]]] = field(default_factory=list)

    @classmethod
    def build(cls, grid, teachers, rooms, sections, courses, offerings) -> "Problem":
        p = cls(grid, teachers, rooms, sections, courses, offerings)
        p.events = p._expand_events()
        p.rebuild_domains()
        return p

    def _expand_events(self) -> list[Event]:
        events: list[Event] = []
        for off in self.offerings:
            course = self.courses[off.course_id]
            size = sum(self.sections[s].size for s in off.section_ids)
            if course.kind == LAB:
                sessions, length = 1, config.LAB_SESSION_SLOTS
            else:
                sessions, length = course.credit_hours, 1
            for k in range(sessions):
                events.append(
                    Event(
                        index=len(events),
                        offering_id=off.id,
                        course_id=course.id,
                        section_ids=off.section_ids,
                        teacher_id=off.teacher_id,
                        kind=course.kind,
                        length=length,
                        size=size,
                        session=k,
                    )
                )
        return events

    def rebuild_domains(self) -> None:
        self.domains = [self._domain(e) for e in self.events]

    def _domain(self, e: Event) -> list[tuple[int, int]]:
        S = self.grid.slots_per_day
        teacher = self.teachers[e.teacher_id]
        rooms = [
            ri
            for ri, room in enumerate(self.rooms)
            if not room.closed and room.kind == e.kind and room.capacity >= e.size
        ]
        out = []
        for g in range(self.grid.n_slots):
            d, s = divmod(g, S)
            if s + e.length > S:
                continue
            cells = [(d, s + k) for k in range(e.length)]
            if any(c in self.grid.blocked or c in teacher.unavailable for c in cells):
                continue
            out.extend((g, ri) for ri in rooms)
        return out

    def search_space_log10(self) -> dict[str, float]:
        """Task 1: size of the search space, naive vs after static domain filtering."""
        naive_per_event = self.grid.n_slots * len(self.rooms)
        naive = len(self.events) * math.log10(max(naive_per_event, 1))
        reduced = sum(math.log10(len(d)) for d in self.domains if d)
        return {"log10_naive": round(naive, 1), "log10_reduced": round(reduced, 1)}

    def counts(self) -> dict[str, int]:
        return {
            "teachers": len(self.teachers),
            "rooms": sum(r.kind != LAB for r in self.rooms),
            "labs": sum(r.kind == LAB for r in self.rooms),
            "sections": len(self.sections),
            "courses": len(self.courses),
            "offerings": len(self.offerings),
            "events": len(self.events),
        }
