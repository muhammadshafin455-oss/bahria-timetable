import { CircleCheck, Database, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { api } from "../api";
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, Stat, cx, inputClass } from "../components/ui";
import { useStore } from "../store";

const FILES = [
  { name: "teachers.csv", cols: "teacher_id, name, max_load, part_time, unavailable, preferences" },
  { name: "rooms.csv", cols: "room_id, name, capacity, type (lecture/lab), building" },
  { name: "sections.csv", cols: "section_id, name, size, preferences (student demands)" },
  { name: "courses.csv", cols: "course_id, title, credit_hours, type (lecture/lab)" },
  { name: "offerings.csv", cols: "offering_id, course_id, section_ids (a;b for shared), teacher_id" },
];

type Tab = "teachers" | "rooms" | "sections" | "courses";

export function DataPage() {
  const { dataset, loadSample, upload, busy } = useStore();
  const [available, setAvailable] = useState<string[]>(["base"]);
  const [sample, setSample] = useState("base");
  const [drag, setDrag] = useState(false);
  const [tab, setTab] = useState<Tab>("teachers");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.datasets().then((d) => d.datasets.length && setAvailable(d.datasets)).catch(() => undefined);
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
  };

  return (
    <div>
      <PageHeader
        title="Dataset"
        description="Load the sample department dataset or upload your own CSV files. The loader cleans up messy input and reports every problem it found."
        actions={
          <>
            <select className={inputClass} value={sample} onChange={(e) => setSample(e.target.value)}>
              {available.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <Button icon={Database} loading={!!busy} onClick={() => loadSample(sample)}>
              Load sample
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {dataset ? <DatasetTables tab={tab} setTab={setTab} query={query} setQuery={setQuery} /> : (
            <EmptyState
              icon={Database}
              title="No dataset loaded"
              text="Load the sample dataset (16 sections, 35 teachers, 101 courses, 8 rooms + 5 labs) or drop your own CSV files on the right."
              action={<Button icon={Database} onClick={() => loadSample("base")}>Load sample dataset</Button>}
            />
          )}
        </div>

        <div className="space-y-6">
          <Card title="Upload your own data" subtitle="Select all five CSV files at once" icon={Upload}>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              className={cx(
                "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition",
                drag ? "border-indigo-500 bg-indigo-50" : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50",
              )}
            >
              <FileSpreadsheet className="h-8 w-8 text-indigo-500" />
              <span className="mt-2 text-sm font-medium">Drop CSV files here or click to browse</span>
              <span className="text-xs text-slate-500">Exported from Excel or Google Sheets</span>
              <input type="file" accept=".csv" multiple className="hidden" onChange={(e) => e.target.files?.length && upload(e.target.files)} />
            </label>
            <ul className="mt-4 space-y-2">
              {FILES.map((f) => (
                <li key={f.name} className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="font-mono text-xs font-semibold text-slate-800">{f.name}</div>
                  <div className="text-[11px] text-slate-500">{f.cols}</div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-slate-500">
              Time cells look like <code className="rounded bg-slate-100 px-1">Mon;Tue-1;Fri-5</code> (a whole day, or day-slot).
              Preferences (teachers and sections): <code className="rounded bg-slate-100 px-1">no_early;no_late;day_off:Fri</code>
            </p>
          </Card>
          {dataset && <IssuesCard />}
        </div>
      </div>
    </div>
  );
}

function IssuesCard() {
  const { dataset } = useStore();
  const issues = dataset?.issues ?? [];
  return (
    <Card
      title="Validation report"
      subtitle={issues.length ? `${issues.length} problems found and handled` : "No problems found"}
      icon={issues.length ? TriangleAlert : CircleCheck}
    >
      {issues.length === 0 ? (
        <p className="text-sm text-emerald-700">All files are clean.</p>
      ) : (
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {issues.map((i, n) => (
            <li key={n} className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-xs">
              <div className="mb-0.5 flex items-center gap-2">
                <Badge tone={i.severity === "error" ? "rose" : "amber"}>{i.severity}</Badge>
                <span className="font-mono text-slate-600">
                  {i.file}
                  {i.row ? `:${i.row}` : ""}
                </span>
              </div>
              <div className="text-slate-700">{i.message}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function DatasetTables({ tab, setTab, query, setQuery }: { tab: Tab; setTab: (t: Tab) => void; query: string; setQuery: (q: string) => void }) {
  const { dataset } = useStore();
  const rows = useMemo(() => {
    if (!dataset) return { head: [] as string[], body: [] as (string | number | JSX.Element)[][] };
    const q = query.toLowerCase();
    const keep = (...vals: (string | number)[]) => !q || vals.some((v) => String(v).toLowerCase().includes(q));
    switch (tab) {
      case "teachers":
        return {
          head: ["ID", "Name", "Type", "Max load", "Blocked cells", "Preferences"],
          body: dataset.teachers
            .filter((t) => keep(t.id, t.name))
            .map((t) => [
              t.id,
              t.name,
              t.part_time ? <Badge tone="violet">Part-time</Badge> : <Badge>Full-time</Badge>,
              `${t.max_load} h`,
              t.unavailable,
              t.preferences.length ? t.preferences.join(", ") : <span className="text-slate-400">none recorded</span>,
            ]),
        };
      case "rooms":
        return {
          head: ["ID", "Name", "Type", "Capacity", "Building", "Status"],
          body: dataset.rooms
            .filter((r) => keep(r.id, r.name, r.kind))
            .map((r) => [
              r.id,
              r.name,
              <Badge tone={r.kind === "lab" ? "emerald" : "indigo"}>{r.kind}</Badge>,
              r.capacity,
              r.building,
              r.closed ? <Badge tone="rose">closed</Badge> : <Badge tone="emerald">open</Badge>,
            ]),
        };
      case "sections":
        return {
          head: ["ID", "Name", "Students", "Student demands"],
          body: dataset.sections
            .filter((s) => keep(s.id, s.name))
            .map((s) => [
              s.id,
              s.name,
              s.size,
              s.preferences.length ? s.preferences.join(", ") : <span className="text-slate-400">none submitted</span>,
            ]),
        };
      case "courses":
        return {
          head: ["ID", "Title", "Type", "Credit hours"],
          body: dataset.courses
            .filter((c) => keep(c.id, c.title))
            .map((c) => [c.id, c.title, <Badge tone={c.kind === "lab" ? "emerald" : "indigo"}>{c.kind}</Badge>, c.credit_hours]),
        };
    }
  }, [dataset, tab, query]);

  if (!dataset) return null;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Teachers" value={dataset.counts.teachers} hint={`${dataset.teachers.filter((t) => t.part_time).length} part-time`} />
        <Stat label="Rooms / labs" value={`${dataset.counts.rooms} / ${dataset.counts.labs}`} />
        <Stat label="Sections" value={dataset.counts.sections} />
        <Stat label="Offerings" value={dataset.counts.offerings} hint={`${dataset.counts.events} weekly sessions`} />
      </div>
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={(["teachers", "rooms", "sections", "courses"] as Tab[]).map((t) => ({ value: t, label: t }))}
          />
          <input className={cx(inputClass, "w-56")} placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {rows.head.map((h) => (
                  <th key={h} className="px-5 py-2.5 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.body.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  {r.map((c, j) => (
                    <td key={j} className={cx("px-5 py-2.5", j === 0 && "font-mono text-xs text-slate-500")}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
