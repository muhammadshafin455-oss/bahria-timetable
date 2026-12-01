import {
  Activity,
  BookOpen,
  CalendarDays,
  Database,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  SlidersHorizontal,
} from "lucide-react";
import { ThemeToggle } from "./components/ThemeToggle";
import { Toasts } from "./components/Toasts";
import { Badge, Spinner, cx } from "./components/ui";
import { AnalysisPage } from "./pages/AnalysisPage";
import { Dashboard } from "./pages/Dashboard";
import { DataPage } from "./pages/DataPage";
import { ExperimentsPage } from "./pages/ExperimentsPage";
import { GuidePage } from "./pages/GuidePage";
import { SettingsPage } from "./pages/SettingsPage";
import { TimetablePage } from "./pages/TimetablePage";
import { useStore, type Page } from "./store";

const NAV: { id: Page; label: string; icon: typeof Activity; group: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Workspace" },
  { id: "data", label: "Dataset", icon: Database, group: "Workspace" },
  { id: "timetable", label: "Timetable", icon: CalendarDays, group: "Workspace" },
  { id: "analysis", label: "Analysis", icon: Activity, group: "Evaluate" },
  { id: "experiments", label: "Experiments", icon: FlaskConical, group: "Evaluate" },
  { id: "settings", label: "Objective weights", icon: SlidersHorizontal, group: "Evaluate" },
  { id: "guide", label: "User guide", icon: BookOpen, group: "Help" },
];

const PAGES: Record<Page, () => JSX.Element> = {
  dashboard: Dashboard,
  data: DataPage,
  timetable: TimetablePage,
  analysis: AnalysisPage,
  experiments: ExperimentsPage,
  settings: SettingsPage,
  guide: GuidePage,
};

export default function App() {
  const { page, setPage, busy, dataset, result } = useStore();
  const Current = PAGES[page];
  const groups = [...new Set(NAV.map((n) => n.group))];

  return (
    <div className="min-h-screen lg:pl-64">
      {busy && (
        <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-indigo-100 print:hidden">
          <div className="animate-progress h-full w-1/3 bg-indigo-600" />
        </div>
      )}

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex print:hidden">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-[var(--on-accent)]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-slate-900">Timetable Scheduler</div>
            <div className="text-xs text-slate-500">CCP · Assignment 3</div>
          </div>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
          {groups.map((g) => (
            <div key={g}>
              <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">{g}</div>
              <div className="space-y-0.5">
                {NAV.filter((n) => n.group === g).map((n) => (
                  <button
                    key={n.id}
                    onClick={() => setPage(n.id)}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                      page === n.id
                        ? "bg-slate-100 font-medium text-slate-900"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                    )}
                  >
                    <n.icon className={cx("h-4 w-4", page === n.id ? "text-indigo-600" : "text-slate-400")} />
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="m-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-500">
              <span className={cx("h-1.5 w-1.5 rounded-full", dataset ? "bg-emerald-500" : "bg-slate-300")} />
              Dataset
            </span>
            {dataset ? <Badge tone="emerald">{dataset.source.replace("sample:", "")}</Badge> : <Badge>none</Badge>}
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-500">
              <span className={cx("h-1.5 w-1.5 rounded-full", !result ? "bg-slate-300" : result.cost.feasible ? "bg-emerald-500" : "bg-amber-500")} />
              Timetable
            </span>
            {result ? (
              <Badge tone={result.cost.feasible ? "emerald" : "amber"}>{result.cost.feasible ? "feasible" : `${result.cost.hard_violations} hard`}</Badge>
            ) : (
              <Badge>none</Badge>
            )}
          </div>
          {busy && (
            <div className="flex items-center gap-2 pt-1 text-indigo-600">
              <Spinner className="h-3 w-3" /> {busy}
            </div>
          )}
        </div>
      </aside>

      <div className="sticky top-0 z-30 flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden print:hidden">
        {NAV.map((n) => (
          <button
            key={n.id}
            onClick={() => setPage(n.id)}
            className={cx(
              "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm",
              page === n.id ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600",
            )}
          >
            <n.icon className="h-4 w-4" />
            {n.label}
          </button>
        ))}
      </div>

      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
        <Current />
      </main>
      <Toasts />
      <ThemeToggle />
    </div>
  );
}
