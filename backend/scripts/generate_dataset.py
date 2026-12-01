"""Generate a realistic, deliberately messy timetabling dataset (anonymised).

Usage (from backend/):
    python scripts/generate_dataset.py --out data/base --scale 1.0 --seed 42
    python scripts/generate_dataset.py --out data/scale_50 --scale 0.5
    python scripts/generate_dataset.py --out data/scale_150 --scale 1.5

Scale multiplies courses, sections, teachers and rooms together, so room utilisation stays
roughly constant — that is what the scalability experiment (Task 4) needs.

TODO(team): replace or extend with real department data (course list, teacher loads, room
inventory) once collected.
"""
from __future__ import annotations

import argparse
import csv
import random
from pathlib import Path

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"]
SLOTS_PER_DAY = 6
THEORY = [
    "Programming Fundamentals", "Object Oriented Programming", "Data Structures", "Algorithms",
    "Discrete Mathematics", "Calculus", "Linear Algebra", "Probability & Statistics",
    "Digital Logic Design", "Computer Organization", "Operating Systems", "Database Systems",
    "Computer Networks", "Software Engineering", "Artificial Intelligence", "Machine Learning",
    "Theory of Automata", "Compiler Construction", "Information Security", "Web Engineering",
    "Human Computer Interaction", "Technical Writing", "Islamic Studies", "Pakistan Studies",
    "Professional Practices", "Cloud Computing", "Data Mining", "Computer Graphics",
    "Mobile App Development", "Numerical Computing", "Parallel Computing", "Entrepreneurship",
]
LABS = [
    "Programming Fundamentals Lab", "OOP Lab", "Data Structures Lab", "Digital Logic Lab",
    "Database Lab", "Operating Systems Lab", "Networks Lab", "AI Lab", "Web Engineering Lab",
    "Computer Organization Lab",
]
LECTURE_CAPACITIES = [60, 60, 50, 50, 40, 40, 30, 30]
LAB_CAPACITIES = [50, 50, 30, 30, 30]


def generate(scale: float, seed: int) -> dict[str, list[dict]]:
    rng = random.Random(seed)
    n_courses = max(10, round(101 * scale))
    n_sections = max(2, round(16 * scale))
    n_teachers = max(4, round(35 * scale))
    n_rooms = max(2, round(8 * scale))
    n_labs = max(1, round(5 * scale))

    # Courses: ~70% theory, ~30% lab. A lab is 1 credit = one 3-hour block.
    courses = []
    for i in range(n_courses):
        is_lab = i % 10 >= 7
        base = (LABS if is_lab else THEORY)[i % len(LABS if is_lab else THEORY)]
        courses.append({
            "course_id": f"C{i + 1:03d}",
            "title": f"{base} {i // len(THEORY) + 1}" if not is_lab else f"{base} {i // len(LABS) + 1}",
            "credit_hours": 1 if is_lab else rng.choices([3, 2], [0.8, 0.2])[0],
            "type": "lab" if is_lab else "lecture",
        })
    theory = [c for c in courses if c["type"] == "lecture"]
    labs = [c for c in courses if c["type"] == "lab"]

    programs = ["BSCS", "BSSE", "BSIT"]
    sections = []
    for i in range(n_sections):
        sections.append({
            "section_id": f"S{i + 1:02d}",
            "name": f"{programs[i % 3]}-{i % 8 + 1}{'AB'[i // 24 % 2]}",
            "size": 50 if rng.random() < 0.35 else 25,
            # Student demands collected by the department (~30% of sections submitted one).
            "preferences": rng.choice(["no_early", "no_late", "day_off:Fri", "no_early;day_off:Fri"]) if rng.random() < 0.3 else "",
        })

    rooms = [
        {"room_id": f"R{i + 1:02d}", "name": f"Room {i + 1:02d}", "capacity": LECTURE_CAPACITIES[i % 8],
         "type": "lecture", "building": "Block A" if i % 2 == 0 else "Block B"}
        for i in range(n_rooms)
    ] + [
        {"room_id": f"L{i + 1:02d}", "name": f"Lab {i + 1:02d}", "capacity": LAB_CAPACITIES[i % 5],
         "type": "lab", "building": "Block C"}
        for i in range(n_labs)
    ]

    # Each section takes 4 theory courses and 1-2 labs.
    plan = {s["section_id"]: rng.sample(theory, 4) + rng.sample(labs, rng.choice([1, 2])) for s in sections}
    groups: list[tuple[dict, list[str]]] = []
    # Shared electives: two small sections sit in one combined class.
    small = [s["section_id"] for s in sections if s["size"] == 25]
    rng.shuffle(small)
    for a, b in list(zip(small[::2], small[1::2]))[: max(1, round(4 * scale))]:
        course = plan[a][0]
        plan[a].remove(course)
        plan[b].pop(0)
        groups.append((course, [a, b]))
    for sid, cs in plan.items():
        groups.extend((c, [sid]) for c in cs)

    teachers = []
    for i in range(n_teachers):
        part_time = rng.random() < 0.15
        phd = not part_time and rng.random() < 0.2
        admin = not part_time and rng.random() < 0.2
        unavailable: list[str] = []
        if part_time:
            unavailable += rng.sample(DAYS, 2)  # comes in only some days (industry job)
        if phd:
            d = rng.choice(DAYS[:4])
            unavailable += [f"{d}-{s}" for s in (4, 5, 6)]  # own MS/PhD classes
        if admin:
            d = rng.choice(DAYS)
            unavailable += [f"{d}-{s}" for s in (1, 2)]  # admin meetings
        prefs = [] if rng.random() < 0.4 else rng.sample(["no_early", "no_late", f"day_off:{rng.choice(DAYS)}"], rng.choice([1, 2]))
        teachers.append({
            "teacher_id": f"T{i + 1:03d}",
            "name": f"Teacher {i + 1:02d}",
            "max_load": 6 if part_time else (9 if admin else 12),
            "part_time": "yes" if part_time else "no",
            "unavailable": ";".join(unavailable),
            "preferences": ";".join(prefs),
        })

    # Assign teachers by lowest relative load (uneven loads emerge naturally).
    load = {t["teacher_id"]: 0 for t in teachers}
    cap = {t["teacher_id"]: t["max_load"] for t in teachers}
    offerings = []
    rng.shuffle(groups)
    for i, (course, secs) in enumerate(groups):
        hours = 3 if course["type"] == "lab" else course["credit_hours"]
        tid = min(load, key=lambda t: (load[t] + hours > cap[t], load[t] / cap[t], rng.random()))
        load[tid] += hours
        offerings.append({
            "offering_id": f"O{i + 1:03d}",
            "course_id": course["course_id"],
            "section_ids": ";".join(secs),
            "teacher_id": tid,
        })

    _make_messy(rng, teachers, rooms, sections, courses, offerings)
    return {"teachers": teachers, "rooms": rooms, "sections": sections, "courses": courses, "offerings": offerings}


def _make_messy(rng, teachers, rooms, sections, courses, offerings) -> None:
    """Inject the kind of mess real department data has, so the loader's validation is exercised."""
    for c in rng.sample(courses, min(6, len(courses))):
        c["type"] = {"lab": rng.choice(["LAB", " Lab ", "practical"]), "lecture": rng.choice(["Lecture", "THEORY", " lecture"])}[c["type"]]
    teachers.append(dict(teachers[0]))  # duplicate row
    teachers[1]["max_load"] = ""  # missing value
    rooms[0]["capacity"] = f"{rooms[0]['capacity']} seats"  # free text in a number column
    # Missing size on a section that is not in a shared elective. The loader assumes the worst case
    # (50); on a shared class that would create a 75-student group no lecture room can hold.
    shared = {s for o in offerings if ";" in o["section_ids"] for s in o["section_ids"].split(";")}
    unshared = [s for s in sections if s["section_id"] not in shared]
    (unshared or sections)[-1]["size"] = ""  # missing size
    offerings.append({"offering_id": f"O{len(offerings) + 1:03d}", "course_id": courses[0]["course_id"],
                      "section_ids": sections[0]["section_id"], "teacher_id": "T999"})  # unknown teacher


def write(data: dict[str, list[dict]], out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in data.items():
        with (out / f"{name}.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/base")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    data = generate(args.scale, args.seed)
    write(data, Path(args.out))
    print(f"wrote {args.out}: " + ", ".join(f"{k}={len(v)}" for k, v in data.items()))
