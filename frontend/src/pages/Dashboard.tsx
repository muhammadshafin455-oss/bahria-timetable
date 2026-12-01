import {
  Activity,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Database,
  FlaskConical,
  GraduationCap,
  Layers,
  Play,
  Users,
  Wrench,
} from "lucide-react";
import { Badge, Button, Card, Stat, cx, fmt } from "../components/ui";
import { algorithmLabel, pretty } from "../labels";
import { useStore, type Page } from "../store";

export function Dashboard() {
  const { dataset, result, loadSample, setPage, busy } = useStore();

  const steps: { title: string; text: string; done: boolean; page: Page; icon: typeof Database }[] = [
    { title: "Load data", text: "Sample dataset or your own CSV files, validated for messy input.", done: !!dataset, page: "data", icon: Database },
    { title: "Generate", text: "Build a timetable with Greedy, Genetic Algorithm or Simulated Annealing.", done: !!result, page: "timetable", icon: Play },
    { title: "Analyse", text: "Convergence, constraint violations and teacher fairness.", done: false, page: "analysis", icon: Activity },
    { title: "Re-schedule", text: "Teacher away or room closed: repair with minimal changes.", done: result?.algorithm === "reschedule", page: "timetable", icon: Wrench },
    { title: "Experiment", text: "Many seeds and problem sizes, reported as mean ± std.", done: false, page: "experiments", icon: FlaskConical },
  ];

  const topSoft = result
    ? Object.entries(result.cost.soft)
        .map(([k, v]) => ({ k, v: v * (result.weights[k] ?? 0) }))
        .filter((x) => x.v > 0)
        .sort((a, b) => b.v - a.v)
        .slice(0, 4)
    : [];

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <div className="grid lg:grid-cols-[1fr_300px]">
          <div className="p-8 md:p-10">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="indigo">Complex Computing Problem</Badge>
              <span className="text-xs text-slate-500">Artificial Intelligence · BSCS</span>
            </div>
            <h1 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-slate-900 md:text-4xl">
              Intelligent University Timetable Scheduling
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-slate-600">
              Every course session is assigned a time slot and a room. Hard constraints are never violated, and the
              competing preferences of students, teachers and the department are balanced through a transparent,
              weighted objective, optimised with a Genetic Algorithm and Simulated Annealing.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {!dataset ? (
                <Button icon={Database} loading={!!busy} onClick={() => loadSample("base")}>
                  Load sample dataset
                </Button>
              ) : (
                <Button icon={CalendarDays} onClick={() => setPage("timetable")}>
                  Open timetable
                </Button>
              )}
              <Button variant="secondary" icon={BookOpen} onClick={() => setPage("guide")}>
                User guide
              </Button>
            </div>
          </div>
          <dl className="grid grid-cols-3 border-t border-slate-200 bg-slate-50 lg:grid-cols-1 lg:border-l lg:border-t-0">
            {[
              ["NP-hard", "No known algorithm finds the optimum in reasonable time."],
              ["GA vs SA", "Two metaheuristics, compared with experimental evidence."],
              ["9 hard · 7 soft", "Constraints modelled from department rules."],
            ].map(([a, b], i) => (
              <div key={a} className={cx("p-5 lg:px-6", i > 0 && "border-l border-slate-200 lg:border-l-0 lg:border-t")}>
                <dt className="text-lg font-semibold text-slate-900">{a}</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-500">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Workflow</h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.title}>
              <button
                onClick={() => setPage(s.page)}
                className="group flex h-full w-full flex-col rounded-xl border border-slate-200 bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors hover:border-indigo-300"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cx(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                      s.done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <s.icon className="h-4 w-4 text-slate-400 transition-colors group-hover:text-indigo-600" />
                </div>
                <div className="mt-3 text-sm font-semibold text-slate-900">{s.title}</div>
                <div className="mt-1 text-xs leading-relaxed text-slate-500">{s.text}</div>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {dataset && (
        <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Sections" value={dataset.counts.sections} icon={Users} />
          <Stat label="Teachers" value={dataset.counts.teachers} icon={GraduationCap} />
          <Stat label="Rooms + labs" value={`${dataset.counts.rooms} + ${dataset.counts.labs}`} icon={Building2} />
          <Stat label="Courses" value={dataset.counts.courses} icon={BookOpen} />
          <Stat label="Weekly sessions" value={dataset.counts.events} icon={Layers} />
          <Stat
            label="Search space"
            value={
              <span>
                10<sup className="text-sm">{Math.round(dataset.search_space.log10_naive)}</sup>
              </span>
            }
            hint="possible timetables"
          />
        </section>
      )}

      {result && (
        <Card
          title="Current timetable"
          subtitle={`${algorithmLabel(result.algorithm)} · ${result.runtime_s}s`}
          icon={CalendarDays}
          actions={
            <Button variant="secondary" onClick={() => setPage("timetable")}>
              View <ArrowRight className="h-4 w-4" />
            </Button>
          }
        >
          <div className="grid gap-8 md:grid-cols-[260px_1fr]">
            <div className="space-y-3">
              <div className="flex items-baseline gap-2">
                <span className={cx("text-4xl font-semibold tabular-nums", result.cost.feasible ? "text-emerald-600" : "text-amber-600")}>
                  {result.cost.hard_violations}
                </span>
                <span className="text-sm text-slate-500">hard violations</span>
              </div>
              <Badge tone={result.cost.feasible ? "emerald" : "amber"}>
                {result.cost.feasible ? "Feasible: all hard constraints met" : "Not yet feasible"}
              </Badge>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Soft penalty</dt>
                  <dd className="font-medium tabular-nums">{fmt(result.cost.soft_penalty)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="flex items-center gap-1 text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> Sessions placed
                  </dt>
                  <dd className="font-medium tabular-nums">
                    {result.entries.length} / {result.entries.length + result.unassigned.length}
                  </dd>
                </div>
              </dl>
            </div>
            <div>
              <div className="mb-3 text-xs font-medium text-slate-500">Largest soft penalties</div>
              <div className="space-y-3">
                {topSoft.map(({ k, v }) => (
                  <div key={k}>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-700">{pretty(k)}</span>
                      <span className="font-medium tabular-nums">{fmt(v)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(100 * v) / (topSoft[0]?.v || 1)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
