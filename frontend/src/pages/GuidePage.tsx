import { Activity, CalendarDays, Database, FlaskConical, Lightbulb, Play, Printer, SlidersHorizontal, TriangleAlert, Wrench } from "lucide-react";
import { Badge, Card, PageHeader } from "../components/ui";
import { useStore, type Page } from "../store";

const STEPS: { icon: typeof Database; title: string; page: Page; points: string[] }[] = [
  {
    icon: Database,
    title: "Load a dataset",
    page: "data",
    points: [
      "Open Dataset and press Load sample, or drop your five CSV files on the upload box.",
      "Read the Validation report: duplicates, missing values and unknown references are fixed or skipped, and each one is listed here.",
      "Use the Teachers / Rooms / Sections / Courses tabs to show the data during the demo.",
    ],
  },
  {
    icon: Play,
    title: "Generate a timetable",
    page: "timetable",
    points: [
      "Open Timetable, choose an algorithm (Greedy, GA or SA) and a random seed, then press Generate.",
      "For GA/SA open \"parameters\" under the algorithm cards to change population, mutation rate, cooling rate, etc.",
      "The cards at the top show hard violations (must be 0), soft penalty (lower is better), sessions placed and runtime.",
      "Switch between Section, Teacher and Room views. Use the arrows to step through every section or teacher.",
      "Click any class to see its details and the constraints it breaks.",
    ],
  },
  {
    icon: Wrench,
    title: "Re-schedule after a change",
    page: "timetable",
    points: [
      "In the Re-schedule card, pick Teacher away (whole week or one day) or Room closed, then press Repair timetable.",
      "Only the affected sessions move. They are outlined in violet in the grid and listed under Changes from repair with old → new times.",
    ],
  },
  {
    icon: Activity,
    title: "Analyse the result",
    page: "analysis",
    points: [
      "Convergence chart: cost per iteration or generation (screenshot it for the report).",
      "Soft penalty breakdown and hard constraint checklist: this is your error analysis.",
      "Teacher fairness table and full-time vs part-time burden: use these for the ethics discussion.",
      "Room utilisation, the weekly heatmap and student compactness show the trade-offs.",
    ],
  },
  {
    icon: FlaskConical,
    title: "Run experiments",
    page: "experiments",
    points: [
      "Select the algorithms, the datasets scale_50 / base / scale_150, and 10 seeds, then press Run experiment (about 2–4 minutes).",
      "You get a mean ± std table, soft penalty by dataset, a scalability chart, best-run convergence and error analysis.",
      "Parameter study: pick SA or GA and a parameter (e.g. cooling rate α or mutation rate), enter values, then Run study.",
      "Press Export results CSV (and the CSV button on the study) to keep the numbers for the report.",
    ],
  },
  {
    icon: SlidersHorizontal,
    title: "Tune the objective weights",
    page: "settings",
    points: [
      "Drag the sliders or pick a Student-first / Teacher-first preset, then Apply & re-evaluate.",
      "Generate again to see how the trade-off changes the timetable (conflicting objectives, brief §4.3).",
    ],
  },
];

const MAPPING: [string, string, string][] = [
  ["Task 1: Problem analysis", "Dashboard search-space card, Dataset page", "Variables, domains, why brute force is impossible"],
  ["Task 2: Solution design", "Objective weights page", "Weighted cost function and the justification of each weight"],
  ["Task 3: Data loader with validation", "Dataset → Validation report", "Messy input handled, not crashed on"],
  ["Task 3: Web GUI + export", "Timetable page, Export CSV, Print / PDF", "Grid per section, teacher and room"],
  ["Task 3: Re-scheduling button", "Timetable → Re-schedule", "Minimal-change repair, moved sessions highlighted"],
  ["Task 4: Violations & soft penalty", "Analysis page", "Hard checklist and soft breakdown"],
  ["Task 4: Convergence", "Analysis, Experiments", "Cost vs iterations/generations"],
  ["Task 4: Scalability & robustness", "Experiments", "50/100/150% sizes, 10 seeds, mean ± std"],
  ["Task 4: Parameter sensitivity / ablation", "Experiments → Parameter study", "α, moves per temp, mutation rate, repair on/off…"],
  ["Task 4: Error analysis", "Experiments → Error analysis", "Which constraints are violated most often"],
  ["Task 5: Ethics / fairness", "Analysis → Teacher fairness, Weights page", "Who gets the bad slots, transparency of weights"],
  ["Bonus: Explanation feature", "Timetable → Could not be placed", "Why a session could not be assigned"],
  ["Bonus: Off-the-shelf solver benchmark", "Report (scripts/benchmark_ortools.py)", "GA/SA vs Google OR-Tools CP-SAT table and chart"],
  ["Bonus: Violation highlighting", "Timetable grid", "Clashes in red, soft issues flagged"],
];

export function GuidePage() {
  const { setPage } = useStore();
  return (
    <div className="space-y-6">
      <PageHeader title="User guide" description="How to run the system, how to demo it, and where each assignment requirement is covered." />

      <Card title="Start the system" icon={Lightbulb}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Terminal 1: backend</div>
            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
              {`cd backend
source .venv/bin/activate
uvicorn timetable.api:app --reload`}
            </pre>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Terminal 2: frontend</div>
            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
              {`cd frontend
npm run dev
# open http://localhost:5173`}
            </pre>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {STEPS.map((s, i) => (
          <Card key={s.title}>
            <div className="flex items-center gap-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-600/20">{i + 1}</div>
              <div className="flex-1 font-semibold">{s.title}</div>
              <s.icon className="h-4 w-4 text-indigo-500" />
            </div>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
              {s.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <button onClick={() => setPage(s.page)} className="mt-3 text-sm font-medium text-indigo-600 hover:underline">
              Open →
            </button>
          </Card>
        ))}
      </div>

      <Card title="Where each requirement is covered" subtitle="Use this to plan the demo video and the report" icon={CalendarDays} padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Requirement</th>
                <th className="px-5 py-2.5">Where in the app</th>
                <th className="px-5 py-2.5">What to show</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MAPPING.map(([a, b, c]) => (
                <tr key={a}>
                  <td className="px-5 py-2.5 font-medium">
                    {a.startsWith("Bonus") ? <Badge tone="violet">{a}</Badge> : a}
                  </td>
                  <td className="px-5 py-2.5">{b}</td>
                  <td className="px-5 py-2.5 text-slate-500">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Suggested 5-minute demo" icon={Printer}>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
            <li>Dashboard: the problem and why it is NP-hard (search-space card). ~30s</li>
            <li>Dataset: load it and show the validation report on messy data. ~40s</li>
            <li>Timetable: generate with Greedy, then SA (watch soft penalty drop), browse section and teacher views, click a class. ~90s</li>
            <li>Re-schedule: make a teacher unavailable and show the violet moved sessions. ~45s</li>
            <li>Analysis + Experiments: convergence, mean ± std table, scalability, one parameter study (run them before recording). ~60s</li>
            <li>Weights: switch the Student-first and Teacher-first presets, then the fairness table. ~35s</li>
          </ol>
        </Card>
        <Card title="Troubleshooting" icon={TriangleAlert}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>
              <b>"Cannot reach the backend"</b>: the uvicorn server in terminal 1 is not running.
            </li>
            <li>
              <b>GA takes 15–30 s</b>: that's expected (it evaluates a whole population every generation). SA is faster
              because it scores each move with delta evaluation.
            </li>
            <li>
              <b>No scale_50 / scale_150 datasets</b>: run <code>python scripts/generate_dataset.py --out data/scale_50 --scale 0.5</code>.
            </li>
            <li>
              <b>Some sessions not placed</b>: open the "Could not be placed" card, which explains the cause (for example, no
              room is big enough).
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
