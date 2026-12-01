"""Read-only analysis of a timetable for the UI: violation flags per session, explanations for
sessions that could not be placed, teacher fairness, room utilisation and a usage heatmap."""
from __future__ import annotations

from collections import Counter, defaultdict

from .cost import _gaps, preference_hits
from .model import LECTURE, Grid, Teacher, Timetable
from .problem import Problem
from .solvers.base import Occupancy


def preference_violations(t: Teacher, grid: Grid, day: int, slot: int, last: int) -> list[str]:
    out = []
    if "no_early" in t.preferences and slot == 0:
        out.append("prefers no early-morning classes")
    if "no_late" in t.preferences and last >= grid.slots_per_day - 1:
        out.append("prefers no last-slot classes")
    if f"day_off:{grid.days[day]}" in t.preferences:
        out.append(f"prefers {grid.days[day]} off")
    return out


def entry_flags(p: Problem, tt: Timetable) -> dict[int, list[str]]:
    teacher_occ: Counter = Counter()
    room_occ: Counter = Counter()
    section_occ: Counter = Counter()
    for e in p.events:
        g0, r = int(tt.start[e.index]), int(tt.room[e.index])
        if g0 < 0:
            continue
        for g in range(g0, g0 + e.length):
            teacher_occ[(e.teacher_id, g)] += 1
            room_occ[(r, g)] += 1
            for s in e.section_ids:
                section_occ[(s, g)] += 1

    S = p.grid.slots_per_day
    flags: dict[int, list[str]] = {}
    for e in p.events:
        g0, r = int(tt.start[e.index]), int(tt.room[e.index])
        if g0 < 0:
            continue
        cells = range(g0, g0 + e.length)
        f = []
        if any(teacher_occ[(e.teacher_id, g)] > 1 for g in cells):
            f.append("teacher_clash")
        if any(room_occ[(r, g)] > 1 for g in cells):
            f.append("room_clash")
        if any(section_occ[(s, g)] > 1 for g in cells for s in e.section_ids):
            f.append("section_clash")
        day, slot = divmod(g0, S)
        last = slot + e.length - 1
        if preference_violations(p.teachers[e.teacher_id], p.grid, day, slot, last):
            f.append("preference")
        if any(preference_hits(p.sections[sec].preferences, p.grid, day, slot, last) for sec in e.section_ids):
            f.append("student_preference")
        if e.kind == LECTURE and last == S - 1:
            f.append("last_slot")
        flags[e.index] = f
    return flags


def explain_unassigned(p: Problem, tt: Timetable, i: int, occ: Occupancy) -> str:
    """Bonus feature: tell the user *why* a session could not be placed."""
    e, dom = p.events[i], p.domains[i]
    if not dom:
        if not any(r.kind == e.kind and r.capacity >= e.size and not r.closed for r in p.rooms):
            return f"No open {e.kind} room holds {e.size} students."
        return f"{p.teachers[e.teacher_id].name} has no available {'3-slot block' if e.length > 1 else 'slot'} outside blocked times."
    reasons: Counter = Counter()
    for g, r in dom:
        cells = range(g, g + e.length)
        if any((e.teacher_id, x) in occ.teacher for x in cells):
            reasons["teacher"] += 1
        elif any((r, x) in occ.room for x in cells):
            reasons["room"] += 1
        elif any((s, x) in occ.section for x in cells for s in e.section_ids):
            reasons["section"] += 1
        else:
            reasons["free"] += 1
    if reasons["free"]:
        return f"{reasons['free']} free option(s) exist now; run the solver again or repair."
    return (
        f"All {len(dom)} valid (time, room) options are taken: {reasons['teacher']} by the teacher's other classes, "
        f"{reasons['room']} by rooms already booked, {reasons['section']} by the section's other classes."
    )


def analyse(p: Problem, tt: Timetable) -> dict:
    grid, S, D = p.grid, p.grid.slots_per_day, p.grid.n_days
    hours: Counter = Counter()
    per_day: dict = defaultdict(Counter)
    early: Counter = Counter()
    late: Counter = Counter()
    pref: Counter = Counter()
    room_used: Counter = Counter()
    sec_hours: Counter = Counter()
    sec_day: dict = defaultdict(set)
    sec_rooms: dict = defaultdict(set)
    heat = [[0] * S for _ in range(D)]

    for e in p.events:
        g0, r = int(tt.start[e.index]), int(tt.room[e.index])
        if g0 < 0:
            continue
        d, s = divmod(g0, S)
        last = min(s + e.length - 1, S - 1)
        t = e.teacher_id
        hours[t] += e.length
        per_day[t][d] += e.length
        early[t] += s == 0
        late[t] += last == S - 1
        pref[t] += len(preference_violations(p.teachers[t], grid, d, s, last))
        room_used[r] += e.length
        for x in range(s, last + 1):
            heat[d][x] += 1
        for sec in e.section_ids:
            sec_hours[sec] += e.length
            sec_day[(sec, d)].update(range(s, last + 1))
            sec_rooms[sec].add(r)

    teachers = [
        {
            "id": t.id,
            "name": t.name,
            "part_time": t.part_time,
            "max_load": t.max_load,
            "hours": hours[t.id],
            "days": len(per_day[t.id]),
            "max_daily": max(per_day[t.id].values(), default=0),
            "early": early[t.id],
            "late": late[t.id],
            "pref_violations": pref[t.id],
            "has_preferences": bool(t.preferences),
        }
        for t in p.teachers.values()
    ]
    sections = []
    for sec in p.sections.values():
        days = [d for d in range(D) if sec_day.get((sec.id, d))]
        sections.append({
            "id": sec.id,
            "name": sec.name,
            "hours": sec_hours[sec.id],
            "days": len(days),
            "gaps": sum(_gaps(sec_day[(sec.id, d)], d, grid) for d in days),
            "rooms": len(sec_rooms[sec.id]),
            "buildings": len({p.rooms[r].building for r in sec_rooms[sec.id]}),
        })
    available = grid.n_slots - len(grid.blocked)
    rooms = [
        {"id": r.id, "name": r.name, "kind": r.kind, "closed": r.closed, "used": room_used[i],
         "available": available, "pct": round(100 * room_used[i] / available, 1) if available else 0}
        for i, r in enumerate(p.rooms)
    ]
    return {"teachers": teachers, "sections": sections, "rooms": rooms, "heatmap": heat}
