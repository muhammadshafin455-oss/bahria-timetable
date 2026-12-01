import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Database,
  DoorOpen,
  Download,
  History,
  Info,
  MoveRight,
  Play,
  Printer,
  SlidersHorizontal,
  TriangleAlert,
  UserX,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { ParamsEditor } from "../components/ParamsEditor";
import { Legend, TimetableGrid } from "../components/TimetableGrid";
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, Stat, cx, fmt, inputClass } from "../components/ui";
import { ALGORITHMS, FLAG_INFO, algorithmLabel, type ParamValue } from "../labels";
import { useStore } from "../store";
import type { Algorithm, AlgorithmDefaults, Entry, ViewMode } from "../types";

export function TimetablePage() {
  const { dataset, result, previous, solve, busy, setPage } = useStore();
  const [algorithm, setAlgorithm] = useState<Algorithm>("greedy");
  const [seed, setSeed] = useState(0);
  const [view, setView] = useState<ViewMode>("section");
  const [entityId, setEntityId] = useState("");
  const [selected, setSelected] = useState<Entry | null>(null);
  const [defaults, setDefaults] = useState<AlgorithmDefaults | null>(null);
  const [params, setParams] = useState<Record<string, Record<string, ParamValue>>>({});
  const [showParams, setShowParams] = useState(false);

  useEffect(() => {
    api.algorithms().then(setDefaults).catch(() => undefined);
  }, []);

  const entities = useMemo(() => {
    if (!dataset) return [];
    if (view === "section") return dataset.sections.map((s) => ({ id: s.id, label: `${s.name} · ${s.size} students` }));
    if (view === "teacher") return dataset.teachers.map((t) => ({ id: t.id, label: `${t.name}${t.part_time ? " (part-time)" : ""}` }));
    return dataset.rooms.map((r) => ({ id: r.id, label: `${r.name} · ${r.kind} · ${r.capacity}${r.closed ? " · CLOSED" : ""}` }));
  }, [dataset, view]);

  useEffect(() => {
    if (entities.length && !entities.some((e) => e.id === entityId)) setEntityId(entities[0].id);
  }, [entities, entityId]);

  useEffect(() => setSelected(null), [result]);

  const changes = useMemo(() => {
    if (!previous || !result) return [];
    const before = new Map(previous.entries.map((e) => [e.event, e]));
    return result.entries
      .filter((e) => {
        const b = before.get(e.event);
        return !b || b.day !== e.day || b.slot !== e.slot || b.room_id !== e.room_id;
      })
      .map((e) => ({ entry: e, from: before.get(e.event) }));
  }, [previous, result]);
  const moved = useMemo(() => new Set(changes.map((c) => c.entry.event)), [changes]);

  if (!dataset) {
    return (
      <div>
        <PageHeader title="Timetable" />
        <EmptyState
          icon={Database}
          title="Load a dataset first"
          text="The timetable is generated from the courses, sections, teachers and rooms in your dataset."
          action={<Button onClick={() => setPage("data")}>Go to Dataset</Button>}
        />
      </div>
    );
  }

  const idx = entities.findIndex((e) => e.id === entityId);
  const step = (d: number) => entities.length && setEntityId(entities[(idx + d + entities.length) % entities.length].id);
  const time = (e: { day: number | null; slot: number | null; length: number }) =>
    e.day === null || e.slot === null
      ? "—"
      : `${dataset.grid.days[e.day]} ${dataset.grid.slot_labels[e.slot].split("-")[0]}–${dataset.grid.slot_labels[e.slot + e.length - 1].split("-")[1]}`;

  return (
    <div>
      <PageHeader
        title="Timetable"
        description="Generate a timetable, browse it per section, teacher or room, and repair it when something changes."
        actions={
          result && (
            <>
              <a href={api.exportUrl}>
                <Button variant="secondary" icon={Download}>
                  Export CSV
                </Button>
              </a>
              <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
                Print / PDF
              </Button>
            </>
          )
        }
      />

      <Card className="mb-6 print:hidden">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="grid gap-3 sm:grid-cols-3">
            {ALGORITHMS.map((a) => (
              <button
                key={a.value}
                onClick={() => setAlgorithm(a.value)}
                className={cx(
                  "rounded-lg border p-3 text-left transition-colors",
                  algorithm === a.value ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-slate-200 bg-white hover:border-slate-300",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">{a.label}</span>
                  <span className={cx("h-4 w-4 rounded-full border-2", algorithm === a.value ? "border-indigo-600 bg-indigo-600 ring-[3px] ring-inset ring-white" : "border-slate-300")} />
                </div>
                <p className="mt-1 text-xs text-slate-500">{a.description}</p>
              </button>
            ))}
          </div>
          <div className="flex items-end gap-3">
            <label className="text-xs font-medium text-slate-500">
              Random seed
              <input className={cx(inputClass, "mt-1 block w-24")} type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
            </label>
            <Button icon={Play} loading={!!busy} onClick={() => solve(algorithm, seed, params[algorithm] ?? {})} className="px-6">
              Generate
            </Button>
          </div>
        </div>
        {algorithm !== "greedy" && defaults && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <button
              onClick={() => setShowParams(!showParams)}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-indigo-600"
            >
              <SlidersHorizontal className="h-4 w-4" />
              {algorithmLabel(algorithm)} parameters
              {Object.keys(params[algorithm] ?? {}).length > 0 && <Badge tone="amber">customised</Badge>}
              <span className="text-slate-400">{showParams ? "▲" : "▼"}</span>
            </button>
            {showParams && (
              <div className="mt-4">
                <ParamsEditor
                  defaults={defaults[algorithm]}
                  values={params[algorithm] ?? {}}
                  onChange={(v) => setParams({ ...params, [algorithm]: v })}
                />
              </div>
            )}
          </div>
        )}
      </Card>

      {!result ? (
        <EmptyState icon={CalendarDays} title="No timetable yet" text="Choose an algorithm above and press Generate." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
            <Stat
              label="Hard violations"
              value={result.cost.hard_violations}
              tone={result.cost.feasible ? "good" : "bad"}
              hint={result.cost.feasible ? "Feasible timetable" : "Must reach 0"}
            />
            <Stat label="Soft penalty" value={fmt(result.cost.soft_penalty)} hint="Lower is better" />
            <Stat
              label="Sessions placed"
              value={`${result.entries.length}/${result.entries.length + result.unassigned.length}`}
              tone={result.unassigned.length ? "warn" : "good"}
            />
            <Stat label="Runtime" value={`${result.runtime_s}s`} hint={algorithmLabel(result.algorithm)} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card padded={false} className="min-w-0 self-start">
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3 print:hidden">
                <Segmented
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "section", label: "Section" },
                    { value: "teacher", label: "Teacher" },
                    { value: "room", label: "Room" },
                  ]}
                />
                <div className="flex items-center gap-1">
                  <Button variant="ghost" className="px-2" onClick={() => step(-1)} aria-label="Previous">
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <select className={cx(inputClass, "max-w-72")} value={entityId} onChange={(e) => setEntityId(e.target.value)}>
                    {entities.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.label}
                      </option>
                    ))}
                  </select>
                  <Button variant="ghost" className="px-2" onClick={() => step(1)} aria-label="Next">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="hidden px-5 pt-4 print:block">
                <h2 className="text-xl font-bold">Timetable: {entities[idx]?.label}</h2>
                <p className="text-xs text-slate-500">Generated by {algorithmLabel(result.algorithm)}</p>
              </div>
              <div className="p-4">
                <TimetableGrid
                  dataset={dataset}
                  entries={result.entries}
                  view={view}
                  entityId={entityId}
                  moved={moved}
                  selected={selected?.event ?? null}
                  onSelect={setSelected}
                />
              </div>
              <div className="border-t border-slate-100 px-5 py-3">
                <Legend />
              </div>
            </Card>

            <div className="space-y-6 print:hidden">
              <SessionDetails entry={selected} time={selected ? time(selected) : ""} />
              <ReschedulePanel />
              {changes.length > 0 && (
                <Card title="Changes from repair" subtitle={`${changes.length} sessions moved, the rest unchanged`} icon={History}>
                  <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
                    {changes.map(({ entry, from }) => (
                      <li key={entry.event} className="rounded-lg bg-violet-50 p-2.5">
                        <div className="font-semibold">{entry.course_title}</div>
                        <div className="text-slate-500">{entry.section_ids.join(", ")}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-slate-700">
                          <span>{from ? `${time(from)} · ${from.room_id}` : "unplaced"}</span>
                          <MoveRight className="h-3.5 w-3.5 text-violet-600" />
                          <span className="font-medium">{`${time(entry)} · ${entry.room_id}`}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {result.unassigned.length > 0 && (
                <Card title="Could not be placed" subtitle="With an explanation of why" icon={TriangleAlert}>
                  <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
                    {result.unassigned.map((e) => (
                      <li key={e.event} className="rounded-lg border border-rose-200 bg-rose-50/60 p-2.5">
                        <div className="font-semibold">
                          {e.course_title} <Badge tone={e.kind === "lab" ? "emerald" : "indigo"}>{e.kind}</Badge>
                        </div>
                        <div className="text-slate-500">
                          {e.section_ids.join(", ")} · {e.teacher_name} · {e.size} students
                        </div>
                        <div className="mt-1 text-rose-800">{e.reason}</div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SessionDetails({ entry, time }: { entry: Entry | null; time: string }) {
  return (
    <Card title="Session details" icon={Info}>
      {!entry ? (
        <p className="text-sm text-slate-500">Click any class in the grid to see its details and any constraint it breaks.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <div>
            <div className="font-semibold">{entry.course_title}</div>
            <div className="text-xs text-slate-500">
              {entry.course_id} · {entry.offering_id}
            </div>
          </div>
          <dl className="grid grid-cols-[90px_1fr] gap-y-1.5 text-xs">
            <dt className="text-slate-500">When</dt>
            <dd className="font-medium">{time}</dd>
            <dt className="text-slate-500">Room</dt>
            <dd className="font-medium">{entry.room_id}</dd>
            <dt className="text-slate-500">Teacher</dt>
            <dd className="font-medium">{entry.teacher_name}</dd>
            <dt className="text-slate-500">Sections</dt>
            <dd className="font-medium">
              {entry.section_ids.join(", ")} ({entry.size} students)
            </dd>
            <dt className="text-slate-500">Type</dt>
            <dd>
              <Badge tone={entry.kind === "lab" ? "emerald" : "indigo"}>{entry.kind}</Badge>
            </dd>
          </dl>
          {entry.flags.length === 0 ? (
            <div className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">No constraint violations for this session.</div>
          ) : (
            <ul className="space-y-1.5">
              {entry.flags.map((f) => (
                <li key={f} className="flex gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                  <Badge tone={FLAG_INFO[f].tone}>{FLAG_INFO[f].label}</Badge>
                  <span className="text-slate-600">{FLAG_INFO[f].text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function ReschedulePanel() {
  const { dataset, reschedule, busy } = useStore();
  const [mode, setMode] = useState<"teacher" | "room">("teacher");
  const [teacherId, setTeacherId] = useState("");
  const [day, setDay] = useState<number | "all">("all");
  const [roomId, setRoomId] = useState("");
  if (!dataset) return null;
  const slots = dataset.grid.slot_labels.length;

  const submit = () =>
    mode === "teacher"
      ? reschedule({
          teacher_id: teacherId,
          teacher_cells: day === "all" ? [] : Array.from({ length: slots }, (_, s) => [day, s] as [number, number]),
        })
      : reschedule({ room_id: roomId });

  return (
    <Card title="Re-schedule" subtitle="Repair with minimal changes, no rebuild" icon={Wrench}>
      <div className="space-y-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "teacher", label: "Teacher away" },
            { value: "room", label: "Room closed" },
          ]}
        />
        {mode === "teacher" ? (
          <div className="space-y-2">
            <select className={cx(inputClass, "w-full")} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">Select teacher…</option>
              {dataset.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.id})
                </option>
              ))}
            </select>
            <select
              className={cx(inputClass, "w-full")}
              value={day}
              onChange={(e) => setDay(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">Unavailable the whole week</option>
              {dataset.grid.days.map((d, i) => (
                <option key={d} value={i}>
                  Unavailable on {d}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <select className={cx(inputClass, "w-full")} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">Select room…</option>
            {dataset.rooms
              .filter((r) => !r.closed)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.kind}, {r.capacity} seats)
                </option>
              ))}
          </select>
        )}
        <Button
          className="w-full"
          icon={mode === "teacher" ? UserX : DoorOpen}
          loading={!!busy}
          disabled={mode === "teacher" ? !teacherId : !roomId}
          onClick={submit}
        >
          Repair timetable
        </Button>
        <p className="text-[11px] text-slate-500">
          Only sessions affected by the change are moved. Moved sessions are outlined in violet.
        </p>
      </div>
    </Card>
  );
}
