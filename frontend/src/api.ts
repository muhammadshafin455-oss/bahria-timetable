import type {
  Algorithm,
  AlgorithmDefaults,
  CompareRow,
  DatasetSummary,
  Issue,
  RescheduleRequest,
  SolveResult,
  SweepResult,
  Weights,
} from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public issues: Issue[] = [],
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError("Cannot reach the backend. Is `uvicorn timetable.api:app` running?");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = body.detail;
    if (detail && typeof detail === "object" && "issues" in detail) throw new ApiError(detail.message, detail.issues);
    if (res.status >= 500 && res.status !== 501 && !detail) {
      throw new ApiError("Backend is not responding. Start it with `uvicorn timetable.api:app --reload`.");
    }
    throw new ApiError(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  return body as T;
}

const send = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  datasets: () => request<{ datasets: string[] }>("/datasets"),
  dataset: () => request<DatasetSummary>("/dataset"),
  loadSample: (name = "base") =>
    request<DatasetSummary>(`/dataset/sample?name=${encodeURIComponent(name)}`, { method: "POST" }),
  upload: (files: FileList | File[]) => {
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    return request<DatasetSummary>("/dataset/upload", { method: "POST", body: form });
  },
  solve: (algorithm: Algorithm, seed: number, params: Record<string, unknown> = {}) =>
    request<SolveResult>("/solve", send("POST", { algorithm, seed, params })),
  timetable: () => request<SolveResult>("/timetable"),
  reschedule: (req: RescheduleRequest) => request<SolveResult>("/reschedule", send("POST", req)),
  getWeights: () => request<Weights>("/weights"),
  putWeights: (soft: Record<string, number>, hard_weight: number) =>
    request<Weights>("/weights", send("PUT", { soft, hard_weight })),
  algorithms: () => request<AlgorithmDefaults>("/algorithms"),
  compare: (algorithms: Algorithm[], seeds: number, datasets: string[], params: Record<string, Record<string, unknown>> = {}) =>
    request<{ rows: CompareRow[]; seeds: number }>("/compare", send("POST", { algorithms, seeds, datasets, params })),
  sweep: (req: { algorithm: Algorithm; param: string; values: unknown[]; seeds: number; dataset: string }) =>
    request<SweepResult>("/sweep", send("POST", req)),
  exportUrl: "/api/export.csv",
};
