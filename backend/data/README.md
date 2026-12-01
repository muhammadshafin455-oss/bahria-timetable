# Dataset description

Three anonymised, synthetic department datasets, produced by
[`scripts/generate_dataset.py`](../scripts/generate_dataset.py) (seed 42). They model a
Computer Science department with BSCS, BSSE and BSIT batches. No real names or personal data
are used: teachers are "Teacher 01…", sections are labelled by program and semester.

| Folder | Size | Teachers | Lecture rooms | Labs | Sections | Courses (catalogue) | Offerings | Weekly sessions |
|---|---|---|---|---|---|---|---|---|
| `scale_50` | 50% | 18 | 4 | 2 | 8 | 50 | 44 | 99 |
| `base` | 100% (meets the brief's minimums) | 35 | 8 | 5 | 16 | 101 | 83 | 192 |
| `scale_150` | 150% | 52 | 12 | 8 | 24 | 152 | 125 | 283 |

Counts are after cleaning: duplicate rows and offerings with unknown teachers are removed. The
brief's minimum is 101 courses, 16 sections, 35 teachers, 8 rooms and 5 labs; `base` meets it
exactly.

## Time grid

5 days (Mon–Fri) × 6 one-hour slots (08:30–14:30) = 30 slots per week, as suggested in the brief.
Defined in [`timetable/config.py`](../timetable/config.py), **to be confirmed with the student
advisor**:

- **Friday prayer:** Fri slots 5–6 (12:30–14:30) are blocked.
- **CSP / society events:** Wed slot 6 (13:30–14:30) is blocked.

## Files and columns

| File | Column | Meaning |
|---|---|---|
| `teachers.csv` | `teacher_id` | Unique id (`T001`) |
| | `name` | Anonymised display name |
| | `max_load` | Maximum weekly contact hours (12 full-time, 9 with admin duties, 6 part-time) |
| | `part_time` | `yes` / `no` |
| | `unavailable` | Cells the teacher cannot teach: `Mon` (whole day) or `Tue-1` (day-slot, 1-based), `;`-separated. Models part-time industry jobs, the teacher's own MS/PhD classes, and admin meetings. |
| | `preferences` | `no_early`, `no_late`, `day_off:Fri` (soft) |
| `rooms.csv` | `room_id`, `name` | `R01…` lecture rooms, `L01…` labs |
| | `capacity` | Seats |
| | `type` | `lecture` or `lab` |
| | `building` | `Block A` / `Block B` (lecture rooms), `Block C` (labs) |
| `sections.csv` | `section_id`, `name` | `S01`, `BSCS-1A` |
| | `size` | Students: 25 or 50 (from the brief) |
| | `preferences` | Student demands submitted to the department; same vocabulary as teacher preferences (soft) |
| `courses.csv` | `course_id`, `title` | Catalogue of 101 courses |
| | `credit_hours` | Theory: 2–3 (one 1-hour session per credit hour per week). Lab: 1 credit = one 3-hour block. |
| | `type` | `lecture` or `lab` |
| `offerings.csv` | `offering_id` | One course taught to one or more sections by one teacher |
| | `course_id`, `teacher_id` | References |
| | `section_ids` | `S03` or `S03;S07` for a **shared elective** (combined class) |

## How the data was constructed

- **Courses:** about 70% theory and 30% labs. Theory courses are mostly 3 credit hours, with some at 2.
- **Sections:** each section takes 4 theory courses and 1–2 labs. Small (25-student) sections from different batches share some electives.
- **Teachers:** assigned to offerings by lowest relative load. This produces realistic, uneven loads, and a few teachers end up above `max_load`; the loader warns about it.
- **Availability:**
  - About 15% of teachers are part-time and absent on two whole days.
  - About 20% have their own MS/PhD classes on one afternoon.
  - About 20% have admin meetings on one morning.
- **Preferences:**
  - About 40% of teachers recorded none (the brief's "missing teacher preferences").
  - About 30% of sections submitted a demand.
- **Problem size:** the 50% and 150% datasets scale every entity together, so room utilisation stays comparable for the scalability study.

## Deliberate data-quality problems

The brief says real data is imperfect. These problems are injected on purpose, and the loader
reports each one in the Validation report instead of crashing:

| Problem | Example | Loader behaviour |
|---|---|---|
| Inconsistent type spelling | `LAB`, ` Lab `, `practical`, `THEORY` | Normalised to `lab` / `lecture` |
| Duplicate row | `T001` listed twice | First row kept, warning |
| Missing number | `max_load` empty | Default assumed (12, or 6 if part-time), warning |
| Free text in a number column | capacity `60 seats` | Read as 60, warning |
| Missing section size | `size` empty | Worst case 50 assumed, warning |
| Unknown reference | offering taught by `T999` | Offering dropped, warning |
| Missing preferences | many teachers | Treated as indifferent, reported once |

## Using your own data

Export the five sheets as CSV with the column names above, then upload all five files on the
Dataset page. You can also put them in a new folder under `backend/data/` and load it by name.
Only the columns marked as ids, plus `capacity`, `type`, `size`, `credit_hours` and
`section_ids`, are required. Everything else is optional.
