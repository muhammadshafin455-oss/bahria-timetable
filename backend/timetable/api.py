"""FastAPI backend for the web UI. Run: uvicorn timetable.api:app --reload (from backend/)."""
import csv
import io
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config
from .analysis import analyse, entry_flags, explain_unassigned
from .cost import evaluate
from .loader import DataError, Issue, load_dataset
from .problem import Problem
from .experiment import run_many, summarize
from .solvers import SOLVERS, ga, sa
from .solvers.base import Occupancy, SolverResult
from .solvers.reschedule import Disruption, changed_events, reschedule

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DEFAULT_SOFT_WEIGHTS = dict(config.SOFT_WEIGHTS)
DEFAULT_HARD_WEIGHT = config.HARD_WEIGHT

app = FastAPI(title="AI Timetable")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class State:
    problem: Optional[Problem] = None
    issues: List[Issue] = []
    source: str = ""
    result: Optional[SolverResult] = None


state = State()


class SolveRequest(BaseModel):
    algorithm: str = "greedy"
    seed: int = 0
    params: Dict[str, Any] = {}


class RescheduleRequest(BaseModel):
    teacher_id: Optional[str] = None
    teacher_cells: List[Tuple[int, int]] = []
    room_id: Optional[str] = None
    seed: int = 0


class WeightsRequest(BaseModel):
    soft: Dict[str, float]
    hard_weight: float = DEFAULT_HARD_WEIGHT


class CompareRequest(BaseModel):
    algorithms: List[str] = ["greedy", "ga", "sa"]
    seeds: int = 10
    datasets: List[str] = ["current"]
    params: Dict[str, Dict[str, Any]] = {}  # per-algorithm parameter overrides


class SweepRequest(BaseModel):
    algorithm: str = "sa"
    param: str = "alpha"
    values: List[Any] = []
    seeds: int = 5
    dataset: str = "current"
    params: Dict[str, Any] = {}  # other fixed overrides


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/algorithms")
def algorithms():
    return {"greedy": {}, "ga": ga.DEFAULT_PARAMS, "sa": sa.DEFAULT_PARAMS}


@app.get("/api/datasets")
def datasets():
    names = sorted(d.name for d in DATA_DIR.iterdir() if d.is_dir() and (d / "offerings.csv").exists()) if DATA_DIR.exists() else []
    return {"datasets": names}


@app.post("/api/dataset/sample")
def load_sample(name: str = "base"):
    folder = DATA_DIR / name
    if not folder.is_dir():
        raise HTTPException(404, f"No dataset '{name}'. Run scripts/generate_dataset.py first.")
    return _load(folder, f"sample:{name}")


@app.post("/api/dataset/upload")
async def upload(files: List[UploadFile] = File(...)):
    with tempfile.TemporaryDirectory() as tmp:
        for f in files:
            (Path(tmp) / Path(f.filename or "file.csv").name.lower()).write_bytes(await f.read())
        return _load(Path(tmp), "upload")


@app.get("/api/dataset")
def dataset():
    return _summary(_problem())


@app.post("/api/solve")
def solve(req: SolveRequest):
    problem = _problem()
    solver = SOLVERS.get(req.algorithm)
    if solver is None:
        raise HTTPException(400, f"Unknown algorithm '{req.algorithm}'")
    defaults = {"ga": ga.DEFAULT_PARAMS, "sa": sa.DEFAULT_PARAMS}.get(req.algorithm, {})
    params = {k: _coerce(v, defaults[k]) for k, v in req.params.items() if k in defaults and v is not None}
    state.result = solver(problem, seed=req.seed, **params)
    return _serialize(problem, state.result)


@app.post("/api/reschedule")
def do_reschedule(req: RescheduleRequest):
    problem = _problem()
    if state.result is None:
        raise HTTPException(400, "Generate a timetable first")
    if req.teacher_id and req.teacher_id not in problem.teachers:
        raise HTTPException(400, f"Unknown teacher '{req.teacher_id}'")
    if req.room_id and req.room_id not in {r.id for r in problem.rooms}:
        raise HTTPException(400, f"Unknown room '{req.room_id}'")
    before = state.result.timetable
    disruption = Disruption(req.teacher_id, [tuple(c) for c in req.teacher_cells], req.room_id)
    state.problem, state.result, affected = reschedule(problem, before, disruption, seed=req.seed)
    out = _serialize(state.problem, state.result)
    out["affected"] = len(affected)
    out["changed"] = changed_events(before, state.result.timetable)
    return out


@app.get("/api/timetable")
def timetable():
    if state.result is None:
        raise HTTPException(404, "No timetable yet")
    return _serialize(_problem(), state.result)


@app.get("/api/weights")
def get_weights():
    return {
        "soft": dict(config.SOFT_WEIGHTS),
        "hard_weight": config.HARD_WEIGHT,
        "defaults": {"soft": DEFAULT_SOFT_WEIGHTS, "hard_weight": DEFAULT_HARD_WEIGHT},
    }


@app.put("/api/weights")
def put_weights(req: WeightsRequest):
    unknown = set(req.soft) - set(DEFAULT_SOFT_WEIGHTS)
    if unknown:
        raise HTTPException(400, f"Unknown weight(s): {', '.join(sorted(unknown))}")
    if any(v < 0 for v in req.soft.values()) or req.hard_weight <= 0:
        raise HTTPException(400, "Weights must be non-negative and the hard weight positive")
    config.SOFT_WEIGHTS.update(req.soft)  # in place: every evaluate() call picks it up
    config.HARD_WEIGHT = req.hard_weight
    if state.result is not None and state.problem is not None:
        state.result.report = evaluate(state.problem, state.result.timetable)
    return get_weights()


@app.post("/api/compare")
def compare(req: CompareRequest):
    """Task 4: each algorithm x dataset x seed, run in parallel, reported as mean +/- std."""
    seeds = max(1, min(req.seeds, 30))
    rows, groups, jobs = [], [], []
    for ds in req.datasets:
        try:
            problem = _problem() if ds == "current" else _load_named(ds)
        except HTTPException as exc:
            rows.append({"dataset": ds, "algorithm": "-", "status": "error", "message": str(exc.detail)})
            continue
        for alg in req.algorithms:
            base = {"dataset": ds, "events": len(problem.events), "algorithm": alg}
            if alg not in SOLVERS:
                rows.append({**base, "status": "error", "message": "unknown algorithm"})
                continue
            params = req.params.get(alg, {})
            groups.append((len(rows), len(jobs), seeds))
            rows.append(base)
            jobs.extend((problem, alg, s, params) for s in range(seeds))
    results = run_many(jobs)
    for row_i, start, n in groups:
        rows[row_i] = {**rows[row_i], "status": "ok", **summarize(results[start:start + n])}
    return {"rows": rows, "seeds": seeds}


@app.post("/api/sweep")
def sweep(req: SweepRequest):
    """Task 4 parameter study: vary one parameter, keep everything else fixed."""
    defaults = {"ga": ga.DEFAULT_PARAMS, "sa": sa.DEFAULT_PARAMS}.get(req.algorithm)
    if defaults is None:
        raise HTTPException(400, "Parameter studies are for 'ga' or 'sa'")
    if req.param not in defaults:
        raise HTTPException(400, f"Unknown parameter '{req.param}' for {req.algorithm}")
    if not req.values:
        raise HTTPException(400, "Give at least one value")
    problem = _problem() if req.dataset == "current" else _load_named(req.dataset)
    seeds = max(1, min(req.seeds, 30))
    jobs = [
        (problem, req.algorithm, s, {**req.params, req.param: _coerce(v, defaults[req.param])})
        for v in req.values
        for s in range(seeds)
    ]
    results = run_many(jobs)
    rows = [
        {"value": v, **summarize(results[k * seeds:(k + 1) * seeds])}
        for k, v in enumerate(req.values)
    ]
    return {"algorithm": req.algorithm, "param": req.param, "dataset": req.dataset, "seeds": seeds,
            "events": len(problem.events), "rows": rows}


@app.get("/api/export.csv")
def export_csv():
    if state.result is None:
        raise HTTPException(404, "No timetable yet")
    problem = _problem()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["day", "slot", "time", "course_id", "course", "type", "sections", "teacher", "room"])
    for e in sorted(_entries(problem, state.result), key=lambda x: (x["day"] if x["day"] is not None else 99, x["slot"] or 0)):
        if e["day"] is None:
            continue
        writer.writerow([
            problem.grid.days[e["day"]], e["slot"] + 1, problem.grid.slot_labels[e["slot"]],
            e["course_id"], e["course_title"], e["kind"], ";".join(e["section_ids"]), e["teacher_name"], e["room_id"],
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=timetable.csv"},
    )


# ---------------------------------------------------------------- helpers


def _coerce(value: Any, like: Any) -> Any:
    if isinstance(like, bool):
        return value if isinstance(value, bool) else str(value).strip().lower() in {"1", "true", "yes", "on"}
    if isinstance(like, int):
        return int(float(value))
    if isinstance(like, float):
        return float(value)
    return value


def _load_named(name: str) -> Problem:
    folder = DATA_DIR / name
    if not folder.is_dir():
        raise HTTPException(404, f"dataset '{name}' not found")
    return load_dataset(folder)[0]


def _problem() -> Problem:
    if state.problem is None:
        raise HTTPException(400, "Load a dataset first")
    return state.problem


def _load(folder: Path, source: str):
    try:
        problem, issues = load_dataset(folder)
    except DataError as exc:
        raise HTTPException(422, {"message": "Dataset has errors", "issues": [i.to_dict() for i in exc.issues]})
    state.problem, state.issues, state.source, state.result = problem, issues, source, None
    return _summary(problem)


def _blocked_label(cell) -> str:
    if cell in config.FRIDAY_PRAYER:
        return "Friday prayer"
    if cell in config.CSP_HOURS:
        return "CSP / events"
    return "Blocked"


def _summary(p: Problem):
    return {
        "source": state.source,
        "counts": p.counts(),
        "issues": [i.to_dict() for i in state.issues],
        "search_space": p.search_space_log10(),
        "grid": {
            "days": list(p.grid.days),
            "slot_labels": list(p.grid.slot_labels),
            "blocked": [[d, s, _blocked_label((d, s))] for d, s in sorted(p.grid.blocked)],
        },
        "teachers": [
            {"id": t.id, "name": t.name, "max_load": t.max_load, "part_time": t.part_time,
             "unavailable": len(t.unavailable), "preferences": sorted(t.preferences)}
            for t in p.teachers.values()
        ],
        "rooms": [
            {"id": r.id, "name": r.name, "kind": r.kind, "capacity": r.capacity, "building": r.building, "closed": r.closed}
            for r in p.rooms
        ],
        "sections": [{"id": s.id, "name": s.name, "size": s.size, "preferences": sorted(s.preferences)} for s in p.sections.values()],
        "courses": [
            {"id": c.id, "title": c.title, "credit_hours": c.credit_hours, "kind": c.kind} for c in p.courses.values()
        ],
    }


def _entries(p: Problem, result: SolverResult) -> List[dict]:
    tt, S, out = result.timetable, p.grid.slots_per_day, []
    for e in p.events:
        g, r = int(tt.start[e.index]), int(tt.room[e.index])
        out.append({
            "event": e.index,
            "offering_id": e.offering_id,
            "course_id": e.course_id,
            "course_title": p.courses[e.course_id].title,
            "kind": e.kind,
            "section_ids": list(e.section_ids),
            "teacher_id": e.teacher_id,
            "teacher_name": p.teachers[e.teacher_id].name,
            "room_id": p.rooms[r].id if r >= 0 else None,
            "day": g // S if g >= 0 else None,
            "slot": g % S if g >= 0 else None,
            "length": e.length,
            "size": e.size,
        })
    return out


def _serialize(p: Problem, result: SolverResult):
    tt = result.timetable
    entries = _entries(p, result)
    flags = entry_flags(p, tt)
    occ = Occupancy.from_timetable(p, tt)
    placed, unassigned = [], []
    for e in entries:
        if e["day"] is None:
            unassigned.append({**e, "flags": [], "reason": explain_unassigned(p, tt, e["event"], occ)})
        else:
            placed.append({**e, "flags": flags.get(e["event"], [])})
    return {
        "algorithm": result.algorithm,
        "runtime_s": round(result.runtime_s, 4),
        "history": result.history,
        "cost": result.report.to_dict(),
        "weights": dict(config.SOFT_WEIGHTS),
        "entries": placed,
        "unassigned": unassigned,
        "analysis": analyse(p, tt),
    }


# In production (Docker / Render) the built React app is served from the same origin, so the whole
# system is one web service and one link. In development Vite serves the UI instead.
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
