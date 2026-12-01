import { TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import type { DatasetSummary, Entry, ViewMode } from "../types";
import { cx } from "./ui";

interface Props {
  dataset: DatasetSummary;
  entries: Entry[];
  view: ViewMode;
  entityId: string;
  moved: Set<number>;
  selected: number | null;
  onSelect: (e: Entry) => void;
}

const matches = (e: Entry, view: ViewMode, id: string) =>
  view === "section" ? e.section_ids.includes(id) : view === "teacher" ? e.teacher_id === id : e.room_id === id;

const isClash = (e: Entry) => e.flags.some((f) => f.endsWith("_clash"));

export function TimetableGrid({ dataset, entries, view, entityId, moved, selected, onSelect }: Props) {
  const { days, slot_labels, blocked } = dataset.grid;
  const blockedMap = useMemo(() => new Map(blocked.map(([d, s, label]) => [`${d}-${s}`, label])), [blocked]);
  const mine = useMemo(() => entries.filter((e) => matches(e, view, entityId)), [entries, view, entityId]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[660px] table-fixed border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th className="w-12" />
            {slot_labels.map((l, i) => (
              <th key={l} className="rounded-md bg-slate-50 px-2 py-2 text-left font-medium text-slate-500">
                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Slot {i + 1}</div>
                <div className="tabular-nums text-slate-700">{l}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day, d) => {
            const cells = [];
            for (let s = 0; s < slot_labels.length; ) {
              const starting = mine.filter((e) => e.day === d && e.slot === s);
              const covered = mine.some((e) => e.day === d && e.slot !== null && e.slot < s && e.slot + e.length > s);
              const span = Math.max(1, ...starting.map((e) => e.length));
              const blockLabel = blockedMap.get(`${d}-${s}`);
              cells.push(
                <td key={s} colSpan={span} className="h-24 align-top">
                  {starting.length > 0 ? (
                    <div className="flex h-full flex-col gap-1">
                      {starting.map((e) => (
                        <SessionCard
                          key={e.event}
                          entry={e}
                          view={view}
                          clash={starting.length > 1 || covered || isClash(e)}
                          moved={moved.has(e.event)}
                          selected={selected === e.event}
                          onClick={() => onSelect(e)}
                        />
                      ))}
                    </div>
                  ) : blockLabel ? (
                    <div className="blocked-cell flex h-full items-center justify-center rounded-md text-[11px] font-medium text-slate-500">
                      {blockLabel}
                    </div>
                  ) : (
                    <div className="h-full rounded-md border border-dashed border-slate-200" />
                  )}
                </td>,
              );
              s += span;
            }
            return (
              <tr key={day}>
                <th className="rounded-md bg-slate-50 px-2 text-left text-sm font-semibold text-slate-700">{day}</th>
                {cells}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SessionCard({
  entry,
  view,
  clash,
  moved,
  selected,
  onClick,
}: {
  entry: Entry;
  view: ViewMode;
  clash: boolean;
  moved: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  const lab = entry.kind === "lab";
  const soft = entry.flags.includes("preference") || entry.flags.includes("last_slot");
  return (
    <button
      onClick={onClick}
      className={cx(
        "group relative flex h-full w-full flex-col rounded-md border border-l-[3px] p-2 text-left transition-shadow hover:shadow-md",
        lab ? "border-emerald-200 border-l-emerald-500 bg-emerald-50" : "border-indigo-200 border-l-indigo-500 bg-indigo-50",
        clash && "ring-2 ring-rose-500",
        moved && !clash && "ring-2 ring-violet-500",
        selected && "outline-2 outline-offset-2 outline-indigo-600",
      )}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="line-clamp-2 font-semibold leading-tight text-slate-900">{entry.course_title}</span>
        {(clash || soft) && <TriangleAlert className={cx("h-3.5 w-3.5 shrink-0", clash ? "text-rose-600" : "text-amber-500")} />}
      </div>
      <div className="mt-auto space-y-0.5 pt-1 text-[11px] text-slate-600">
        {view !== "teacher" && <div className="truncate">{entry.teacher_name}</div>}
        <div className="flex items-center gap-1 truncate">
          {view !== "room" && <span className="rounded bg-white px-1 font-mono text-[10px] text-slate-700 ring-1 ring-slate-200">{entry.room_id}</span>}
          {view !== "section" && <span className="truncate">{entry.section_ids.join(", ")}</span>}
          {lab && <span className="rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-700">LAB</span>}
          {moved && <span className="rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-700">MOVED</span>}
        </div>
      </div>
    </button>
  );
}

export function Legend() {
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx("h-3 w-3 rounded", cls)} />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
      {item("border border-l-[3px] border-indigo-200 border-l-indigo-500 bg-indigo-50", "Lecture")}
      {item("border border-l-[3px] border-emerald-200 border-l-emerald-500 bg-emerald-50", "Lab (3 slots)")}
      {item("ring-2 ring-rose-500", "Clash")}
      {item("ring-2 ring-violet-500", "Moved by repair")}
      <span className="inline-flex items-center gap-1.5">
        <TriangleAlert className="h-3.5 w-3.5 text-amber-500" />
        Soft violation
      </span>
      {item("blocked-cell", "Blocked")}
    </div>
  );
}
