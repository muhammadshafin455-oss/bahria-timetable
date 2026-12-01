"""CSV data loader with validation of messy / inconsistent input.

Expected files in one folder (see data/README.md for the column spec):
    teachers.csv, rooms.csv, sections.csv, courses.csv, offerings.csv

Problems are collected as Issues instead of crashing: "error" stops loading (missing file or
required column), "warning" means the row was fixed up or skipped and loading continued.
"""
from __future__ import annotations

import csv
import re
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional

from .model import LAB, LECTURE, Course, Grid, Offering, Room, Section, Teacher
from .problem import Problem

REQUIRED_COLUMNS: dict[str, list[str]] = {
    "teachers.csv": ["teacher_id", "name"],
    "rooms.csv": ["room_id", "capacity", "type"],
    "sections.csv": ["section_id", "size"],
    "courses.csv": ["course_id", "title", "credit_hours", "type"],
    "offerings.csv": ["offering_id", "course_id", "section_ids", "teacher_id"],
}
KNOWN_PREFERENCES = {"no_early", "no_late"}
LIST_SEP = re.compile(r"[;|]")


@dataclass
class Issue:
    severity: str  # "error" | "warning"
    file: str
    row: Optional[int]  # line number in the CSV (header = 1)
    message: str

    def to_dict(self) -> dict:
        return asdict(self)


class DataError(Exception):
    def __init__(self, issues: list[Issue]):
        super().__init__("; ".join(f"{i.file}: {i.message}" for i in issues if i.severity == "error"))
        self.issues = issues


class _Log:
    def __init__(self) -> None:
        self.issues: list[Issue] = []

    def warn(self, file: str, row: Optional[int], msg: str) -> None:
        self.issues.append(Issue("warning", file, row, msg))

    def error(self, file: str, row: Optional[int], msg: str) -> None:
        self.issues.append(Issue("error", file, row, msg))

    @property
    def has_errors(self) -> bool:
        return any(i.severity == "error" for i in self.issues)


def load_dataset(folder, grid: Optional[Grid] = None) -> tuple[Problem, list[Issue]]:
    folder, grid, log = Path(folder), grid or Grid(), _Log()
    tables: dict[str, list[tuple[int, dict[str, str]]]] = {}
    for name, required in REQUIRED_COLUMNS.items():
        path = folder / name
        if not path.exists():
            log.error(name, None, "file is missing")
            continue
        header, rows = _read_csv(path)
        missing = [c for c in required if c not in header]
        if missing:
            log.error(name, 1, f"missing required column(s): {', '.join(missing)}")
            continue
        tables[name] = rows
    if log.has_errors:
        raise DataError(log.issues)

    teachers = _teachers(tables["teachers.csv"], grid, log)
    rooms = _rooms(tables["rooms.csv"], log)
    sections = _sections(tables["sections.csv"], grid, log)
    courses = _courses(tables["courses.csv"], log)
    offerings = _offerings(tables["offerings.csv"], teachers, sections, courses, log)
    if not offerings:
        log.error("offerings.csv", None, "no valid offerings left after validation")
        raise DataError(log.issues)

    problem = Problem.build(grid, teachers, rooms, sections, courses, offerings)
    _post_checks(problem, log)
    return problem, log.issues


# ---------------------------------------------------------------- parsing helpers


def _read_csv(path: Path) -> tuple[list[str], list[tuple[int, dict[str, str]]]]:
    with path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        header = [h.strip().lower() for h in next(reader, [])]
        rows = []
        for line_no, raw in enumerate(reader, start=2):
            if not any(cell.strip() for cell in raw):
                continue  # blank line
            rows.append((line_no, {h: (raw[i].strip() if i < len(raw) else "") for i, h in enumerate(header)}))
    return header, rows


def _int(value: str) -> Optional[int]:
    m = re.match(r"\s*(\d+)", value or "")
    return int(m.group(1)) if m else None


def _kind(value: str) -> Optional[str]:
    v = (value or "").strip().lower()
    if v in {"lab", "laboratory", "practical", "l"}:
        return LAB
    if v in {"lecture", "theory", "lec", "t", "class"}:
        return LECTURE
    return None


def _bool(value: str) -> bool:
    return (value or "").strip().lower() in {"1", "y", "yes", "true", "t"}


def _parse_cells(text: str, grid: Grid, log: _Log, file: str, row: int) -> set[tuple[int, int]]:
    """'Mon;Tue-1;Fri-5' -> whole Monday, Tuesday slot 1, Friday slot 5 (slots are 1-based in CSV)."""
    day_index = {d[:3].lower(): i for i, d in enumerate(grid.days)}
    cells: set[tuple[int, int]] = set()
    for token in filter(None, (t.strip() for t in LIST_SEP.split(text or ""))):
        day_part, _, slot_part = token.partition("-")
        d = day_index.get(day_part[:3].lower())
        if d is None:
            log.warn(file, row, f"unknown day in '{token}', ignored")
            continue
        if not slot_part:
            cells.update((d, s) for s in range(grid.slots_per_day))
            continue
        s = _int(slot_part)
        if s is None or not 1 <= s <= grid.slots_per_day:
            log.warn(file, row, f"bad slot in '{token}', ignored")
            continue
        cells.add((d, s - 1))
    return cells


def _parse_preferences(text: str, grid: Grid, log: _Log, file: str, row: int, owner: str) -> set[str]:
    """'no_early;day_off:fri' -> {"no_early", "day_off:Fri"}; unknown entries are reported and skipped."""
    days = {d[:3].lower(): d for d in grid.days}
    prefs: set[str] = set()
    for p in filter(None, (x.strip().lower() for x in LIST_SEP.split(text or ""))):
        if p in KNOWN_PREFERENCES:
            prefs.add(p)
        elif p.startswith("day_off:") and p.split(":", 1)[1][:3] in days:
            prefs.add("day_off:" + days[p.split(":", 1)[1][:3]])
        else:
            log.warn(file, row, f"{owner}: unknown preference '{p}' ignored")
    return prefs


# ---------------------------------------------------------------- entity tables


def _teachers(rows, grid: Grid, log: _Log) -> dict[str, Teacher]:
    out: dict[str, Teacher] = {}
    file = "teachers.csv"
    for line, r in rows:
        tid = r["teacher_id"]
        if not tid:
            log.warn(file, line, "row without teacher_id skipped")
            continue
        if tid in out:
            log.warn(file, line, f"duplicate teacher_id {tid}; keeping the first row")
            continue
        part_time = _bool(r.get("part_time", ""))
        max_load = _int(r.get("max_load", ""))
        if max_load is None:
            max_load = 6 if part_time else 12
            log.warn(file, line, f"{tid}: missing max_load, assumed {max_load}")
        prefs = _parse_preferences(r.get("preferences", ""), grid, log, file, line, tid)
        out[tid] = Teacher(
            id=tid,
            name=r["name"] or tid,
            max_load=max_load,
            part_time=part_time,
            unavailable=_parse_cells(r.get("unavailable", ""), grid, log, file, line),
            preferences=prefs,
        )
    return out


def _rooms(rows, log: _Log) -> list[Room]:
    out: list[Room] = []
    seen: set[str] = set()
    file = "rooms.csv"
    for line, r in rows:
        rid = r["room_id"]
        if not rid or rid in seen:
            log.warn(file, line, f"missing or duplicate room_id '{rid}', row skipped")
            continue
        kind, cap = _kind(r["type"]), _int(r["capacity"])
        if kind is None:
            log.warn(file, line, f"{rid}: unknown type '{r['type']}', room skipped")
            continue
        if cap is None:
            log.warn(file, line, f"{rid}: unreadable capacity '{r['capacity']}', room skipped")
            continue
        if not r["capacity"].isdigit():
            log.warn(file, line, f"{rid}: capacity '{r['capacity']}' read as {cap}")
        seen.add(rid)
        out.append(Room(rid, r.get("name") or rid, cap, kind, r.get("building") or "Main"))
    return out


def _sections(rows, grid: Grid, log: _Log) -> dict[str, Section]:
    out: dict[str, Section] = {}
    file = "sections.csv"
    for line, r in rows:
        sid = r["section_id"]
        if not sid or sid in out:
            log.warn(file, line, f"missing or duplicate section_id '{sid}', row skipped")
            continue
        size = _int(r["size"])
        if size is None:
            size = 50
            log.warn(file, line, f"{sid}: missing size, assumed worst case {size}")
        prefs = _parse_preferences(r.get("preferences", ""), grid, log, file, line, sid)
        out[sid] = Section(sid, r.get("name") or sid, size, prefs)
    return out


def _courses(rows, log: _Log) -> dict[str, Course]:
    out: dict[str, Course] = {}
    file = "courses.csv"
    for line, r in rows:
        cid = r["course_id"]
        if not cid or cid in out:
            log.warn(file, line, f"missing or duplicate course_id '{cid}', row skipped")
            continue
        kind = _kind(r["type"])
        if kind is None:
            kind = LAB if "lab" in r["title"].lower() else LECTURE
            log.warn(file, line, f"{cid}: unknown type '{r['type']}', inferred '{kind}' from title")
        ch = _int(r["credit_hours"])
        if ch is None or ch == 0:
            ch = 1 if kind == LAB else 3
            log.warn(file, line, f"{cid}: bad credit_hours '{r['credit_hours']}', assumed {ch}")
        out[cid] = Course(cid, r["title"] or cid, ch, kind)
    return out


def _offerings(rows, teachers, sections, courses, log: _Log) -> list[Offering]:
    out: list[Offering] = []
    seen: set[str] = set()
    file = "offerings.csv"
    for line, r in rows:
        oid = r["offering_id"]
        if not oid or oid in seen:
            log.warn(file, line, f"missing or duplicate offering_id '{oid}', row skipped")
            continue
        if r["course_id"] not in courses:
            log.warn(file, line, f"{oid}: unknown course '{r['course_id']}', offering dropped")
            continue
        if r["teacher_id"] not in teachers:
            log.warn(file, line, f"{oid}: unknown teacher '{r['teacher_id']}', offering dropped")
            continue
        secs = [s.strip() for s in LIST_SEP.split(r["section_ids"]) if s.strip()]
        unknown = [s for s in secs if s not in sections]
        if unknown:
            log.warn(file, line, f"{oid}: unknown section(s) {', '.join(unknown)} removed")
        secs = [s for s in secs if s in sections]
        if not secs:
            log.warn(file, line, f"{oid}: no valid sections, offering dropped")
            continue
        seen.add(oid)
        out.append(Offering(oid, r["course_id"], tuple(secs), r["teacher_id"]))
    return out


# ---------------------------------------------------------------- cross-table checks


def _post_checks(p: Problem, log: _Log) -> None:
    load: Counter = Counter()
    for e in p.events:
        load[e.teacher_id] += e.length
    for tid, hours in load.items():
        if hours > p.teachers[tid].max_load:
            log.warn("offerings.csv", None, f"{tid} has {hours} contact hours, above max_load {p.teachers[tid].max_load}")

    no_prefs = sum(1 for t in p.teachers.values() if not t.preferences)
    if no_prefs:
        log.warn("teachers.csv", None, f"{no_prefs} teachers have no preferences recorded; treated as indifferent")

    for e, dom in zip(p.events, p.domains):
        if not dom:
            log.warn(
                "offerings.csv",
                None,
                f"{e.offering_id} ({e.kind}, {e.size} students, teacher {e.teacher_id}) can never be placed: "
                f"no open {e.kind} room with capacity >= {e.size} in the teacher's available slots",
            )

    free_cells = p.grid.n_slots - len(p.grid.blocked)
    for kind in (LECTURE, LAB):
        demand = sum(e.length for e in p.events if e.kind == kind)
        supply = sum(1 for r in p.rooms if r.kind == kind) * free_cells
        if supply and demand / supply > 0.9:
            log.warn("rooms.csv", None, f"{kind} rooms are {demand / supply:.0%} utilised; a clash-free timetable may not exist")
