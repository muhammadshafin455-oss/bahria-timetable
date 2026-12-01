import { Activity, Building2, CircleCheck, CircleX, Grid3x3, Scale, ShieldCheck, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { ConvergenceChart, HorizontalBars } from "../components/Charts";
import { Badge, Button, Card, EmptyState, PageHeader, Stat, cx, fmt } from "../components/ui";
import { HARD_LABELS, SOFT_INFO, algorithmLabel } from "../labels";
import { useStore } from "../store";
import type { TeacherStat } from "../types";

type SortKey = "pref_violations" | "hours" | "early" | "late" | "max_daily";

export function AnalysisPage() {
  const { result, dataset, setPage, theme } = useStore();
  const dark = theme === "dark";
  const [sort, setSort] = useState<SortKey>("pref_violations");

  const teachers = useMemo(
    () => (result ? [...result.analysis.teachers].sort((a, b) => b[sort] - a[sort] || a.id.localeCompare(b.id)) : []),
    [result, sort],
  );

  if (!result || !dataset) {
    return (
      <div>
        <PageHeader title="Analysis" />
        <EmptyState
          icon={Activity}
          title="Nothing to analyse yet"
          text="Generate a timetable first. This page then shows convergence, constraint violations, teacher fairness and room usage."
          action={<Button onClick={() => setPage("timetable")}>Go to Timetable</Button>}
        />
      </div>
    );
  }

  const a = result.analysis;
  const softData = Object.entries(result.cost.soft)
    .map(([k, v]) => ({ name: SOFT_INFO[k]?.label ?? k, value: +(v * (result.weights[k] ?? 0)).toFixed(1) }))
    .sort((x, y) => y.value - x.value);
  const withPrefs = a.teachers.filter((t) => t.has_preferences);
  const prefHit = withPrefs.filter((t) => t.pref_violations > 0).length;
  const avgGaps = a.sections.reduce((s, x) => s + x.gaps, 0) / Math.max(1, a.sections.length);
  const lectureRooms = a.rooms.filter((r) => r.kind === "lecture" && !r.closed);
  const avgUtil = lectureRooms.reduce((s, r) => s + r.pct, 0) / Math.max(1, lectureRooms.length);
  const group = (pt: boolean) => {
    const g = a.teachers.filter((t) => t.part_time === pt);
    return g.length ? g.reduce((s, t) => s + t.pref_violations + t.early + t.late, 0) / g.length : 0;
  };
  const maxHeat = Math.max(1, ...a.heatmap.flat());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analysis"
        description={`Evaluation of the current timetable (${algorithmLabel(result.algorithm)}). Use these figures and screenshots in the report's results and discussion sections.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Hard violations" value={result.cost.hard_violations} tone={result.cost.feasible ? "good" : "bad"} icon={ShieldCheck} />
        <Stat label="Soft penalty" value={fmt(result.cost.soft_penalty)} icon={Scale} />
        <Stat label="Preferences broken" value={`${prefHit}/${withPrefs.length}`} hint="teachers with ≥1 broken preference" icon={Users} />
        <Stat label="Avg student gaps" value={fmt(avgGaps)} hint="idle slots per section per week" icon={Grid3x3} />
        <Stat label="Lecture room use" value={`${fmt(avgUtil)}%`} hint="of available slots" icon={Building2} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Convergence" subtitle="Best cost per iteration or generation" icon={Activity}>
          <ConvergenceChart series={[{ name: algorithmLabel(result.algorithm), values: result.history }]} />
          {result.history.length < 2 && (
            <p className="mt-2 text-xs text-slate-500">
              The greedy baseline runs in a single pass, so it shows one point. GA and SA record one value per generation or
              temperature step and draw a full curve.
            </p>
          )}
        </Card>
        <Card title="Where the soft penalty comes from" subtitle="Violation count × weight" icon={Scale}>
          <HorizontalBars data={softData} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card title="Hard constraints" subtitle="These must all be zero in a final timetable" icon={ShieldCheck}>
          <ul className="divide-y divide-slate-100">
            {Object.entries(result.cost.hard).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  {v === 0 ? <CircleCheck className="h-4 w-4 text-emerald-500" /> : <CircleX className="h-4 w-4 text-rose-500" />}
                  {HARD_LABELS[k] ?? k}
                </span>
                <Badge tone={v === 0 ? "emerald" : "rose"}>{v === 0 ? "satisfied" : `${v} violations`}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Weekly usage heatmap" subtitle="Sessions running in each slot across all rooms" icon={Grid3x3}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th />
                  {dataset.grid.slot_labels.map((l) => (
                    <th key={l} className="font-medium text-slate-500">
                      {l.split("-")[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.heatmap.map((row, d) => (
                  <tr key={d}>
                    <th className="pr-2 text-left font-medium text-slate-600">{dataset.grid.days[d]}</th>
                    {row.map((v, s) => (
                      <td
                        key={s}
                        className="h-11 rounded-md text-center font-semibold"
                        style={{
                          backgroundColor: `rgba(${dark ? "129, 140, 248" : "79, 70, 229"}, ${0.06 + (0.8 * v) / maxHeat})`,
                          color: v / maxHeat > 0.55 ? "#ffffff" : dark ? "#c5cad5" : "#3730a3",
                        }}
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card
        title="Teacher fairness"
        subtitle="Who carries the inconvenient slots? (ethics discussion, Task 5)"
        icon={Users}
        padded={false}
      >
        <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Avg burden, full-time</div>
            <div className="text-xl font-bold">{fmt(group(false), 2)}</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Avg burden, part-time</div>
            <div className="text-xl font-bold">{fmt(group(true), 2)}</div>
          </div>
          <p className="text-xs text-slate-500">
            Burden = early classes + last-slot classes + broken preferences. A large gap between groups (or between junior and
            senior staff) is a fairness issue to discuss in the report.
          </p>
        </div>
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Teacher</th>
                <SortTh label="Hours" k="hours" sort={sort} setSort={setSort} />
                <th className="px-3 py-2.5">Days</th>
                <SortTh label="Max/day" k="max_daily" sort={sort} setSort={setSort} />
                <SortTh label="Early" k="early" sort={sort} setSort={setSort} />
                <SortTh label="Last slot" k="late" sort={sort} setSort={setSort} />
                <SortTh label="Prefs broken" k="pref_violations" sort={sort} setSort={setSort} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.map((t) => (
                <TeacherRow key={t.id} t={t} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Room utilisation" subtitle="Share of available slots in use" icon={Building2}>
          <HorizontalBars
            unit="%"
            data={a.rooms.map((r) => ({
              name: `${r.name}${r.closed ? " (closed)" : ""}`,
              value: r.pct,
              color: r.kind === "lab" ? (dark ? "#2dd4bf" : "#0d9488") : dark ? "#818cf8" : "#4f46e5",
            }))}
          />
        </Card>
        <Card title="Student compactness" subtitle="Per section, per week" icon={Grid3x3} padded={false}>
          <div className="max-h-[440px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Section</th>
                  <th className="px-3 py-2.5">Hours</th>
                  <th className="px-3 py-2.5">Days on campus</th>
                  <th className="px-3 py-2.5">Idle gaps</th>
                  <th className="px-3 py-2.5">Rooms used</th>
                  <th className="px-3 py-2.5">Buildings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {a.sections.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2">{s.name}</td>
                    <td className="px-3 py-2 tabular-nums">{s.hours}</td>
                    <td className="px-3 py-2 tabular-nums">{s.days}</td>
                    <td className="px-3 py-2">
                      <Badge tone={s.gaps === 0 ? "emerald" : s.gaps <= 3 ? "amber" : "rose"}>{s.gaps}</Badge>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{s.rooms}</td>
                    <td className="px-3 py-2 tabular-nums">{s.buildings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

function SortTh({ label, k, sort, setSort }: { label: string; k: SortKey; sort: SortKey; setSort: (k: SortKey) => void }) {
  return (
    <th className="px-3 py-2.5">
      <button onClick={() => setSort(k)} className={cx("uppercase", sort === k ? "text-indigo-600" : "hover:text-slate-700")}>
        {label} {sort === k && "↓"}
      </button>
    </th>
  );
}

function TeacherRow({ t }: { t: TeacherStat }) {
  return (
    <tr className="hover:bg-slate-50">
      <td className="px-5 py-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{t.name}</span>
          {t.part_time && <Badge tone="violet">part-time</Badge>}
          {!t.has_preferences && <Badge>no prefs</Badge>}
        </div>
      </td>
      <td className="px-3 py-2 tabular-nums">
        <span className={t.hours > t.max_load ? "font-semibold text-rose-600" : ""}>{t.hours}</span>
        <span className="text-slate-400">/{t.max_load}</span>
      </td>
      <td className="px-3 py-2 tabular-nums">{t.days}</td>
      <td className="px-3 py-2 tabular-nums">{t.max_daily}</td>
      <td className="px-3 py-2 tabular-nums">{t.early}</td>
      <td className="px-3 py-2 tabular-nums">{t.late}</td>
      <td className="px-3 py-2">
        <Badge tone={t.pref_violations === 0 ? "emerald" : t.pref_violations <= 2 ? "amber" : "rose"}>{t.pref_violations}</Badge>
      </td>
    </tr>
  );
}
