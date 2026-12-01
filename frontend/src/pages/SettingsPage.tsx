import { RotateCcw, Save, Scale, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import { seriesColors } from "../components/Charts";
import { Badge, Button, Card, PageHeader, cx, fmt, inputClass } from "../components/ui";
import { SOFT_INFO } from "../labels";
import { useStore } from "../store";

const PRESETS: { name: string; description: string; weights: Record<string, number> }[] = [
  {
    name: "Student-first",
    description: "Compact days and few room changes. Teacher wishes count less.",
    weights: { section_gaps: 8, consecutive_overload: 5, course_same_day: 4, teacher_preference: 1, teacher_daily_imbalance: 1, room_changes: 3, theory_last_slot: 2 },
  },
  {
    name: "Teacher-first",
    description: "Honours preferences and balances teacher days. Students may see more gaps.",
    weights: { section_gaps: 2, consecutive_overload: 4, course_same_day: 3, teacher_preference: 8, teacher_daily_imbalance: 5, room_changes: 1, theory_last_slot: 1 },
  },
];

export function SettingsPage() {
  const { run, result, refreshResult, toast, theme } = useStore();
  const colors = [...seriesColors(theme), theme === "dark" ? "#a78bfa" : "#7c3aed", theme === "dark" ? "#38bdf8" : "#0284c7"];
  const [soft, setSoft] = useState<Record<string, number>>({});
  const [hard, setHard] = useState(1000);
  const [defaults, setDefaults] = useState<{ soft: Record<string, number>; hard_weight: number } | null>(null);

  useEffect(() => {
    api
      .getWeights()
      .then((w) => {
        setSoft(w.soft);
        setHard(w.hard_weight);
        setDefaults(w.defaults);
      })
      .catch(() => toast("error", "Cannot reach the backend", "Start it with `uvicorn timetable.api:app --reload`."));
  }, [toast]);

  const total = Object.values(soft).reduce((s, v) => s + v, 0) || 1;

  const apply = async () => {
    const before = result?.cost.soft_penalty;
    const w = await run("Saving weights…", () => api.putWeights(soft, hard));
    if (!w) return;
    if (result) {
      await refreshResult();
      toast("success", "Weights applied", `Current timetable re-scored (previous soft penalty ${before}). Generate again to optimise for the new weights.`);
    } else {
      toast("success", "Weights applied");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Objective weights"
        description="The weighted objective decides how the competing stakeholder goals are traded off. Every weight is visible and adjustable, so the system's priorities are transparent and not hidden in code."
        actions={
          <>
            <Button variant="secondary" icon={RotateCcw} disabled={!defaults} onClick={() => defaults && (setSoft(defaults.soft), setHard(defaults.hard_weight))}>
              Reset defaults
            </Button>
            <Button icon={Save} onClick={apply}>
              Apply & re-evaluate
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 font-mono text-sm text-slate-800">
            cost = <span className="font-semibold text-rose-600">{hard}</span> × hard_violations + Σ <span className="font-semibold text-indigo-600">wᵢ</span> × soft_violationsᵢ
          </div>
          <p className="max-w-xl text-sm text-slate-500">
            The hard weight is far larger than any realistic soft penalty, so a feasible timetable always beats an infeasible
            one. Soft weights only rank feasible timetables against each other.
          </p>
        </div>
        <div className="mt-5">
          <div className="mb-1.5 text-xs font-medium text-slate-500">Share of soft weight</div>
          <div className="flex h-3 gap-px overflow-hidden rounded-full">
            {Object.entries(soft).map(([k, v], i) => (
              <div
                key={k}
                title={`${SOFT_INFO[k]?.label}: ${fmt((100 * v) / total)}%`}
                style={{ width: `${(100 * v) / total}%`, backgroundColor: colors[i % colors.length] }}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {Object.entries(soft).map(([k, v], i) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: colors[i % colors.length] }} />
                {SOFT_INFO[k]?.label} {fmt((100 * v) / total, 0)}%
              </span>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card title="Soft constraint weights" subtitle="Drag to change. Apply to re-score the current timetable" icon={SlidersHorizontal} padded={false}>
          <ul className="divide-y divide-slate-100">
            {Object.entries(soft).map(([k, v]) => (
              <li key={k} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_260px] md:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{SOFT_INFO[k]?.label ?? k}</span>
                    <Badge tone={SOFT_INFO[k]?.stakeholder.startsWith("Teachers") ? "violet" : SOFT_INFO[k]?.stakeholder.startsWith("Students") ? "indigo" : "amber"}>
                      {SOFT_INFO[k]?.stakeholder}
                    </Badge>
                    {defaults && defaults.soft[k] !== v && <Badge tone="amber">default {defaults.soft[k]}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{SOFT_INFO[k]?.description}</p>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={v}
                    onChange={(e) => setSoft({ ...soft, [k]: Number(e.target.value) })}
                    className="flex-1 accent-indigo-600"
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={v}
                    onChange={(e) => setSoft({ ...soft, [k]: Math.max(0, Number(e.target.value)) })}
                    className={cx(inputClass, "w-20 text-right tabular-nums")}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-6">
          <Card title="Stakeholder presets" subtitle="Ready-made trade-offs to compare" icon={Scale}>
            <div className="space-y-3">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setSoft({ ...soft, ...p.weights })}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-indigo-300 hover:bg-slate-50"
                >
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.description}</div>
                </button>
              ))}
              {defaults && (
                <button
                  onClick={() => setSoft(defaults.soft)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-indigo-300 hover:bg-slate-50"
                >
                  <div className="font-semibold">Balanced (default)</div>
                  <div className="text-xs text-slate-500">The department's agreed priorities.</div>
                </button>
              )}
            </div>
          </Card>
          <Card title="Hard constraint weight" icon={ShieldCheck}>
            <input type="number" min={1} value={hard} onChange={(e) => setHard(Math.max(1, Number(e.target.value)))} className={cx(inputClass, "w-full")} />
            <p className="mt-2 text-xs text-slate-500">Keep this much larger than the largest possible soft penalty.</p>
          </Card>
          <Card title="Ethics & accountability">
            <p className="text-xs leading-relaxed text-slate-600">
              Weights encode value judgements, such as whose convenience matters more. They are shown openly here so the
              department head, not the algorithm, stays accountable for them. Check the fairness table on the Analysis page
              after any change.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
