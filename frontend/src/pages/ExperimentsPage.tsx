import { Clock, Download, FlaskConical, Info, Play, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api";
import { ConvergenceChart, GroupedBars, MultiLine } from "../components/Charts";
import { Badge, Button, Card, EmptyState, PageHeader, cx, fmt, inputClass } from "../components/ui";
import { ALGORITHMS, HARD_LABELS, PARAM_INFO, SOFT_INFO, SWEEP_SUGGESTIONS } from "../labels";
import { useStore } from "../store";
import type { Algorithm, AlgorithmDefaults, CompareRow, Stats } from "../types";

const pm = (s?: Stats, d = 2) => (s ? `${fmt(s.mean, d)} ± ${fmt(s.std, d)}` : "—");
const short = (a: string) => ALGORITHMS.find((x) => x.value === a)?.short ?? a;
// Rough single-run seconds on the base dataset, used only for the time estimate.
const SECONDS: Record<Algorithm, number> = { greedy: 0.1, sa: 6, ga: 20 };
const WORKERS = Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2));
const estimate = (runs: { alg: Algorithm; n: number }[]) => {
  const total = runs.reduce((s, r) => s + SECONDS[r.alg] * r.n, 0) / WORKERS;
  return total < 60 ? `~${Math.max(1, Math.round(total))} s` : `~${Math.round(total / 60)} min`;
};

function downloadCsv(name: string, head: string[], rows: (string | number | boolean | undefined)[][]) {
  const text = [head, ...rows].map((r) => r.map((c) => (c === undefined ? "" : String(c))).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
}

export function ExperimentsPage() {
  const { dataset, run, experiments, setExperiments, toast } = useStore();
  const [algorithms, setAlgorithms] = useState<Algorithm[]>(["greedy", "ga", "sa"]);
  const [seeds, setSeeds] = useState(10);
  const [available, setAvailable] = useState<string[]>([]);
  const [datasets, setDatasets] = useState<string[]>(["base"]);

  useEffect(() => {
    api
      .datasets()
      .then((d) => {
        setAvailable(d.datasets);
        const scaled = ["scale_50", "base", "scale_150"].filter((x) => d.datasets.includes(x));
        if (scaled.length) setDatasets(scaled);
      })
      .catch(() => undefined);
  }, []);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const start = async () => {
    const total = algorithms.length * datasets.length * seeds;
    const out = await run(`Running ${total} solver runs in parallel…`, () => api.compare(algorithms, seeds, datasets));
    if (out) {
      setExperiments(out);
      toast("success", "Experiment finished", `${total} runs completed`);
    }
  };

  const ok = useMemo(() => (experiments?.rows ?? []).filter((r) => r.status === "ok"), [experiments]);
  const dsOrder = useMemo(() => [...new Set(ok.map((r) => r.dataset))], [ok]);
  const algs = useMemo(() => [...new Set(ok.map((r) => short(r.algorithm)))], [ok]);

  const costByDataset = dsOrder.map((ds) => {
    const row: Record<string, string | number> = { dataset: ds };
    ok.filter((r) => r.dataset === ds).forEach((r) => (row[short(r.algorithm)] = r.soft?.mean ?? 0));
    return row;
  });
  const runtimeBySize = [...new Set(ok.map((r) => r.events ?? 0))]
    .sort((x, y) => x - y)
    .map((ev) => {
      const row: Record<string, string | number> = { events: ev };
      ok.filter((r) => r.events === ev).forEach((r) => (row[short(r.algorithm)] = r.runtime?.mean ?? 0));
      return row;
    });

  const exportCsv = () =>
    experiments &&
    downloadCsv(
      "experiment_results.csv",
      ["dataset", "sessions", "algorithm", "runs", "hard_mean", "hard_std", "soft_mean", "soft_std", "total_mean", "total_std", "runtime_mean_s", "runtime_std_s", "feasible_rate"],
      experiments.rows.map((r) => [r.dataset, r.events, r.algorithm, r.runs, r.hard?.mean, r.hard?.std, r.soft?.mean, r.soft?.std, r.total?.mean, r.total?.std, r.runtime?.mean, r.runtime?.std, r.feasible_rate]),
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Experiments"
        description="Compare the algorithms with evidence: several random seeds (robustness) and several dataset sizes (scalability), reported as mean ± standard deviation. Then study how each parameter affects the result."
        actions={
          experiments && (
            <Button variant="secondary" icon={Download} onClick={exportCsv}>
              Export results CSV
            </Button>
          )
        }
      />

      <Card title="Algorithm comparison" subtitle="Robustness and scalability" icon={FlaskConical}>
        <div className="grid gap-6 md:grid-cols-[1fr_1fr_auto_auto] md:items-end">
          <div>
            <div className="mb-2 text-xs font-medium text-slate-500">Algorithms</div>
            <div className="flex flex-wrap gap-2">
              {ALGORITHMS.map((a) => (
                <Chip key={a.value} active={algorithms.includes(a.value)} onClick={() => setAlgorithms(toggle(algorithms, a.value))}>
                  {a.label}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs font-medium text-slate-500">Datasets (problem size)</div>
            <div className="flex flex-wrap gap-2">
              {dataset && (
                <Chip active={datasets.includes("current")} onClick={() => setDatasets(toggle(datasets, "current"))}>
                  current
                </Chip>
              )}
              {available.map((d) => (
                <Chip key={d} active={datasets.includes(d)} onClick={() => setDatasets(toggle(datasets, d))}>
                  {d}
                </Chip>
              ))}
            </div>
          </div>
          <label className="text-xs font-medium text-slate-500">
            Seeds per setting
            <input className={cx(inputClass, "mt-1 block w-28")} type="number" min={1} max={30} value={seeds} onChange={(e) => setSeeds(Number(e.target.value))} />
          </label>
          <div className="space-y-1">
            <Button icon={Play} disabled={!algorithms.length || !datasets.length} onClick={start}>
              Run experiment
            </Button>
            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
              <Clock className="h-3 w-3" />
              {estimate(algorithms.map((a) => ({ alg: a, n: seeds * datasets.length })))}
            </div>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The brief asks for at least 10 runs per setting and 50% / 100% / 150% problem sizes (scale_50, base, scale_150).
          Runs are spread over {WORKERS} parallel worker processes. Each runtime is measured inside its own run.
        </p>
      </Card>

      {!experiments ? (
        <EmptyState icon={FlaskConical} title="No comparison results yet" text="Choose algorithms, datasets and seeds above, then run the experiment." />
      ) : (
        <>
          <Card title="Results" subtitle={`${experiments.seeds} seeds per setting · soft penalty = quality (lower is better)`} padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    {["Dataset", "Sessions", "Algorithm", "Hard violations", "Soft penalty", "Runtime (s)", "Feasible"].map((h) => (
                      <th key={h} className="px-5 py-2.5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {experiments.rows.map((r, i) => (
                    <ResultRow key={i} r={r} best={bestSoftIn(experiments.rows, r.dataset)} />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {ok.length > 0 && (
            <>
              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Mean soft penalty by dataset" subtitle="All runs feasible → quality comparison (lower is better)">
                  <GroupedBars data={costByDataset} keys={algs} xKey="dataset" />
                </Card>
                <Card title="Scalability" subtitle="Mean runtime (s) as the problem grows">
                  <MultiLine data={runtimeBySize} keys={algs} xKey="events" xLabel="weekly sessions" />
                </Card>
              </div>
              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Convergence of best run" subtitle={`Dataset: ${dsOrder[dsOrder.length > 1 ? 1 : 0]}`}>
                  <ConvergenceChart
                    series={ok
                      .filter((r) => r.dataset === dsOrder[dsOrder.length > 1 ? 1 : 0] && (r.best_history?.length ?? 0) > 1)
                      .map((r) => ({ name: short(r.algorithm), values: r.best_history ?? [] }))}
                  />
                  <p className="mt-2 text-xs text-slate-500">x-axis: SA temperature steps / GA generations.</p>
                </Card>
                <Card title="Error analysis" subtitle="Average violations per run, by constraint" padded={false}>
                  <ErrorTable rows={ok} />
                </Card>
              </div>
            </>
          )}
        </>
      )}

      <ParameterStudy />
    </div>
  );
}

function bestSoftIn(rows: CompareRow[], ds: string) {
  const vals = rows.filter((r) => r.dataset === ds && r.status === "ok" && r.feasible_rate === 1).map((r) => r.soft?.mean ?? Infinity);
  return vals.length ? Math.min(...vals) : undefined;
}

function ParameterStudy() {
  const { dataset, run, sweep, setSweep, toast } = useStore();
  const [defaults, setDefaults] = useState<AlgorithmDefaults | null>(null);
  const [algorithm, setAlgorithm] = useState<Algorithm>("sa");
  const [param, setParam] = useState("alpha");
  const [values, setValues] = useState(SWEEP_SUGGESTIONS.alpha);
  const [seeds, setSeeds] = useState(5);
  const [ds, setDs] = useState("base");

  useEffect(() => {
    api.algorithms().then(setDefaults).catch(() => undefined);
  }, []);

  const options = defaults ? Object.keys(defaults[algorithm]).filter((k) => !["max_seconds", "max_iterations"].includes(k)) : [];
  const parsed = values
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

  const pick = (a: Algorithm) => {
    setAlgorithm(a);
    const first = a === "sa" ? "alpha" : "mutation_rate";
    setParam(first);
    setValues(SWEEP_SUGGESTIONS[first] ?? "");
  };

  const start = async () => {
    const out = await run(`Parameter study: ${parsed.length} values × ${seeds} seeds…`, () =>
      api.sweep({ algorithm, param, values: parsed, seeds, dataset: ds }),
    );
    if (out) {
      setSweep(out);
      toast("success", "Parameter study finished", `${PARAM_INFO[out.param]?.label ?? out.param}: ${out.rows.length} values`);
    }
  };

  const label = sweep ? PARAM_INFO[sweep.param]?.label ?? sweep.param : "";
  const chartData = (sweep?.rows ?? []).map((r) => ({ value: String(r.value), "Soft penalty": r.soft.mean, "Runtime (s)": r.runtime.mean }));

  return (
    <>
      <Card title="Parameter study" subtitle="Sensitivity / ablation: vary one parameter, keep the rest fixed" icon={SlidersHorizontal}>
        <div className="grid gap-4 md:grid-cols-[auto_1fr_1.4fr_auto_auto_auto] md:items-end">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">Algorithm</div>
            <div className="flex gap-2">
              {(["sa", "ga"] as Algorithm[]).map((a) => (
                <Chip key={a} active={algorithm === a} onClick={() => pick(a)}>
                  {short(a)}
                </Chip>
              ))}
            </div>
          </div>
          <label className="text-xs font-medium text-slate-500">
            Parameter
            <select
              className={cx(inputClass, "mt-1 block w-full")}
              value={param}
              onChange={(e) => {
                setParam(e.target.value);
                setValues(SWEEP_SUGGESTIONS[e.target.value] ?? String(defaults?.[algorithm][e.target.value] ?? ""));
              }}
            >
              {options.map((k) => (
                <option key={k} value={k}>
                  {PARAM_INFO[k]?.label ?? k} (default {String(defaults?.[algorithm][k])})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-500">
            Values (comma-separated)
            <input className={cx(inputClass, "mt-1 block w-full font-mono")} value={values} onChange={(e) => setValues(e.target.value)} />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Dataset
            <select className={cx(inputClass, "mt-1 block")} value={ds} onChange={(e) => setDs(e.target.value)}>
              {dataset && <option value="current">current</option>}
              {["scale_50", "base", "scale_150"].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-500">
            Seeds
            <input className={cx(inputClass, "mt-1 block w-20")} type="number" min={1} max={30} value={seeds} onChange={(e) => setSeeds(Number(e.target.value))} />
          </label>
          <div className="space-y-1">
            <Button icon={Play} disabled={!parsed.length} onClick={start}>
              Run study
            </Button>
            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
              <Clock className="h-3 w-3" />
              {estimate([{ alg: algorithm, n: parsed.length * seeds }])}
            </div>
          </div>
        </div>
        {PARAM_INFO[param] && <p className="mt-3 text-xs text-slate-500">{PARAM_INFO[param].help}</p>}
      </Card>

      {sweep && (
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <Card
            title={`${short(sweep.algorithm)}: effect of ${label}`}
            subtitle={`${sweep.dataset} · ${sweep.events} sessions · ${sweep.seeds} seeds per value`}
            padded={false}
            actions={
              <Button
                variant="ghost"
                icon={Download}
                onClick={() =>
                  downloadCsv(
                    `sweep_${sweep.algorithm}_${sweep.param}.csv`,
                    [sweep.param, "soft_mean", "soft_std", "hard_mean", "runtime_mean_s", "feasible_rate"],
                    sweep.rows.map((r) => [String(r.value), r.soft.mean, r.soft.std, r.hard.mean, r.runtime.mean, r.feasible_rate]),
                  )
                }
              >
                CSV
              </Button>
            }
          >
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {[label, "Soft penalty", "Hard", "Runtime (s)", "Feasible"].map((h) => (
                    <th key={h} className="px-5 py-2.5">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sweep.rows.map((r) => {
                  const best = Math.min(...sweep.rows.map((x) => x.soft.mean));
                  return (
                    <tr key={String(r.value)} className={r.soft.mean === best ? "bg-emerald-50/60" : ""}>
                      <td className="px-5 py-2.5 font-mono">{String(r.value)}</td>
                      <td className="px-5 py-2.5 tabular-nums">
                        {pm(r.soft)} {r.soft.mean === best && <Badge tone="emerald">best</Badge>}
                      </td>
                      <td className="px-5 py-2.5 tabular-nums">{fmt(r.hard.mean, 2)}</td>
                      <td className="px-5 py-2.5 tabular-nums">{pm(r.runtime, 2)}</td>
                      <td className="px-5 py-2.5">{Math.round(r.feasible_rate * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          <Card title="Quality vs runtime" subtitle={`Mean per value of ${label}`}>
            <GroupedBars data={chartData} keys={["Soft penalty", "Runtime (s)"]} xKey="value" height={240} />
          </Card>
        </div>
      )}
    </>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
        active ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900",
      )}
    >
      {children}
    </button>
  );
}

function ResultRow({ r, best }: { r: CompareRow; best?: number }) {
  if (r.status !== "ok") {
    return (
      <tr className="bg-amber-50/40">
        <td className="px-5 py-2.5">{r.dataset}</td>
        <td className="px-5 py-2.5 tabular-nums">{r.events ?? "—"}</td>
        <td className="px-5 py-2.5 font-medium">{short(r.algorithm)}</td>
        <td colSpan={4} className="px-5 py-2.5 text-xs text-amber-800">
          <span className="inline-flex items-center gap-1.5">
            <TriangleAlert className="h-3.5 w-3.5" />
            {r.message}
          </span>
        </td>
      </tr>
    );
  }
  const isBest = best !== undefined && r.soft?.mean === best;
  return (
    <tr className={isBest ? "bg-emerald-50/60" : "hover:bg-slate-50"}>
      <td className="px-5 py-2.5">{r.dataset}</td>
      <td className="px-5 py-2.5 tabular-nums">{r.events}</td>
      <td className="px-5 py-2.5 font-medium">{short(r.algorithm)}</td>
      <td className="px-5 py-2.5 tabular-nums">{pm(r.hard)}</td>
      <td className="px-5 py-2.5 tabular-nums">
        {pm(r.soft)} {isBest && <Badge tone="emerald">best</Badge>}
      </td>
      <td className="px-5 py-2.5 tabular-nums">{pm(r.runtime, 3)}</td>
      <td className="px-5 py-2.5">
        <Badge tone={(r.feasible_rate ?? 0) === 1 ? "emerald" : (r.feasible_rate ?? 0) > 0 ? "amber" : "rose"}>
          {Math.round((r.feasible_rate ?? 0) * 100)}%
        </Badge>
      </td>
    </tr>
  );
}

function ErrorTable({ rows }: { rows: CompareRow[] }) {
  const hardKeys = Object.keys(HARD_LABELS).filter((k) => rows.some((r) => (r.violations?.[k] ?? 0) > 0));
  const softKeys = Object.keys(SOFT_INFO).filter((k) => rows.some((r) => (r.soft_violations?.[k] ?? 0) > 0));
  const section = (title: string, keys: string[], pick: (r: CompareRow, k: string) => number, label: (k: string) => string) => (
    <>
      <tr className="bg-slate-50">
        <td colSpan={rows.length + 1} className="px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {title}
        </td>
      </tr>
      {keys.length === 0 ? (
        <tr>
          <td colSpan={rows.length + 1} className="px-5 py-2.5 text-emerald-700">
            None in any run
          </td>
        </tr>
      ) : (
        keys.map((k) => (
          <tr key={k}>
            <td className="px-5 py-2">{label(k)}</td>
            {rows.map((r, i) => (
              <td key={i} className="px-3 py-2 tabular-nums">
                {fmt(pick(r, k), 1)}
              </td>
            ))}
          </tr>
        ))
      )}
    </>
  );
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-5 py-2.5">Constraint</th>
            {rows.map((r, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2.5">
                {short(r.algorithm)} · {r.dataset}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {section("Hard constraints", hardKeys, (r, k) => r.violations?.[k] ?? 0, (k) => HARD_LABELS[k])}
          {section("Soft constraints (count)", softKeys, (r, k) => r.soft_violations?.[k] ?? 0, (k) => SOFT_INFO[k]?.label ?? k)}
        </tbody>
      </table>
    </div>
  );
}
