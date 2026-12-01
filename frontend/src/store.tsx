import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { ApiError, api } from "./api";
import { algorithmLabel } from "./labels";
import type { Algorithm, CompareRow, DatasetSummary, RescheduleRequest, SolveResult, SweepResult } from "./types";

const PAGES = ["dashboard", "data", "timetable", "analysis", "experiments", "settings", "guide"] as const;
export type Page = (typeof PAGES)[number];
export type ToastKind = "success" | "error" | "info";
export type Theme = "light" | "dark";

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface StoreValue {
  page: Page;
  setPage: (p: Page) => void;
  dataset: DatasetSummary | null;
  result: SolveResult | null;
  previous: SolveResult | null;
  busy: string | null;
  toasts: Toast[];
  toast: (kind: ToastKind, title: string, message?: string) => void;
  dismiss: (id: number) => void;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
  loadSample: (name: string) => Promise<void>;
  upload: (files: FileList | File[]) => Promise<void>;
  solve: (algorithm: Algorithm, seed: number, params?: Record<string, unknown>) => Promise<void>;
  reschedule: (req: RescheduleRequest) => Promise<void>;
  refreshResult: () => Promise<void>;
  experiments: { rows: CompareRow[]; seeds: number } | null;
  setExperiments: (e: { rows: CompareRow[]; seeds: number } | null) => void;
  sweep: SweepResult | null;
  setSweep: (s: SweepResult | null) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}

const Ctx = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [page, setPageState] = useState<Page>(() => (PAGES.find((p) => `#${p}` === window.location.hash) ?? "dashboard"));
  const setPage = useCallback((p: Page) => {
    setPageState(p);
    window.history.replaceState(null, "", `#${p}`);
    window.scrollTo({ top: 0 });
  }, []);
  const [dataset, setDataset] = useState<DatasetSummary | null>(null);
  const [result, setResult] = useState<SolveResult | null>(null);
  const [previous, setPrevious] = useState<SolveResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [experiments, setExperiments] = useState<{ rows: CompareRow[]; seeds: number } | null>(null);
  const [sweep, setSweep] = useState<SweepResult | null>(null);
  const [theme, setThemeState] = useState<Theme>(() =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
  );
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("theme", t);
    } catch {
      /* storage unavailable (private mode): theme still applies for this visit */
    }
  }, []);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (kind: ToastKind, title: string, message?: string) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t.slice(-3), { id, kind, title, message }]);
      setTimeout(() => dismiss(id), kind === "error" ? 9000 : 4500);
    },
    [dismiss],
  );

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(label);
      try {
        return await fn();
      } catch (e) {
        if (e instanceof ApiError) {
          toast("error", e.message, e.issues.slice(0, 3).map((i) => `${i.file}: ${i.message}`).join(" · ") || undefined);
        } else {
          toast("error", "Something went wrong", String(e));
        }
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );

  const onDataset = (d: DatasetSummary | undefined) => {
    if (!d) return;
    setDataset(d);
    setResult(null);
    setPrevious(null);
    toast("success", "Dataset loaded", `${d.counts.events} weekly sessions · ${d.issues.length} validation warnings`);
  };

  const value: StoreValue = {
    page,
    setPage,
    dataset,
    result,
    previous,
    busy,
    toasts,
    toast,
    dismiss,
    run,
    experiments,
    setExperiments,
    sweep,
    setSweep,
    theme,
    setTheme,
    loadSample: async (name) => onDataset(await run("Loading dataset…", () => api.loadSample(name))),
    upload: async (files) => onDataset(await run("Validating uploaded files…", () => api.upload(files))),
    solve: async (algorithm, seed, params = {}) => {
      const r = await run(`Running ${algorithmLabel(algorithm)}…`, () => api.solve(algorithm, seed, params));
      if (!r) return;
      setResult(r);
      setPrevious(null);
      toast(
        r.cost.feasible ? "success" : "info",
        r.cost.feasible ? "Feasible timetable generated" : "Timetable generated with violations",
        `${r.cost.hard_violations} hard · soft penalty ${r.cost.soft_penalty} · ${r.runtime_s}s`,
      );
    },
    reschedule: async (req) => {
      const before = result;
      const r = await run("Repairing timetable…", async () => {
        const out = await api.reschedule(req);
        setDataset(await api.dataset());
        return out;
      });
      if (!r) return;
      setPrevious(before);
      setResult(r);
      toast("success", "Timetable repaired", `${r.affected} sessions affected · ${r.changed} moved · everything else unchanged`);
    },
    refreshResult: async () => {
      const r = await run("Re-evaluating…", () => api.timetable());
      if (r) setResult(r);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}
