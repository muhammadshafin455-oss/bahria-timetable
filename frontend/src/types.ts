export type Kind = "lecture" | "lab";
export type Algorithm = "greedy" | "ga" | "sa";
export type ViewMode = "section" | "teacher" | "room";
export type Flag = "teacher_clash" | "room_clash" | "section_clash" | "preference" | "student_preference" | "last_slot";

export interface Issue {
  severity: "error" | "warning";
  file: string;
  row: number | null;
  message: string;
}

export interface GridInfo {
  days: string[];
  slot_labels: string[];
  blocked: [number, number, string][];
}

export interface TeacherInfo {
  id: string;
  name: string;
  max_load: number;
  part_time: boolean;
  unavailable: number;
  preferences: string[];
}

export interface RoomInfo {
  id: string;
  name: string;
  kind: Kind;
  capacity: number;
  building: string;
  closed: boolean;
}

export interface DatasetSummary {
  source: string;
  counts: Record<string, number>;
  issues: Issue[];
  search_space: { log10_naive: number; log10_reduced: number };
  grid: GridInfo;
  teachers: TeacherInfo[];
  rooms: RoomInfo[];
  sections: { id: string; name: string; size: number; preferences: string[] }[];
  courses: { id: string; title: string; credit_hours: number; kind: Kind }[];
}

export interface Entry {
  event: number;
  offering_id: string;
  course_id: string;
  course_title: string;
  kind: Kind;
  section_ids: string[];
  teacher_id: string;
  teacher_name: string;
  room_id: string | null;
  day: number | null;
  slot: number | null;
  length: number;
  size: number;
  flags: Flag[];
  reason?: string;
}

export interface CostReport {
  hard: Record<string, number>;
  soft: Record<string, number>;
  hard_violations: number;
  soft_penalty: number;
  total: number;
  feasible: boolean;
}

export interface TeacherStat {
  id: string;
  name: string;
  part_time: boolean;
  max_load: number;
  hours: number;
  days: number;
  max_daily: number;
  early: number;
  late: number;
  pref_violations: number;
  has_preferences: boolean;
}

export interface Analysis {
  teachers: TeacherStat[];
  sections: { id: string; name: string; hours: number; days: number; gaps: number; rooms: number; buildings: number }[];
  rooms: { id: string; name: string; kind: Kind; closed: boolean; used: number; available: number; pct: number }[];
  heatmap: number[][];
}

export interface SolveResult {
  algorithm: string;
  runtime_s: number;
  history: number[];
  cost: CostReport;
  weights: Record<string, number>;
  entries: Entry[];
  unassigned: Entry[];
  analysis: Analysis;
  affected?: number;
  changed?: number;
}

export interface RescheduleRequest {
  teacher_id?: string;
  teacher_cells?: [number, number][];
  room_id?: string;
  seed?: number;
}

export interface Weights {
  soft: Record<string, number>;
  hard_weight: number;
  defaults: { soft: Record<string, number>; hard_weight: number };
}

export interface Stats {
  mean: number;
  std: number;
  min: number;
  max: number;
}

export interface CompareRow {
  dataset: string;
  algorithm: string;
  status: "ok" | "not_implemented" | "error";
  message?: string;
  events?: number;
  runs?: number;
  hard?: Stats;
  soft?: Stats;
  total?: Stats;
  runtime?: Stats;
  feasible_rate?: number;
  best_history?: number[];
  violations?: Record<string, number>;
  soft_violations?: Record<string, number>;
}

export type AlgorithmDefaults = Record<Algorithm, Record<string, number | boolean | string>>;

export interface SweepRow {
  value: number | boolean | string;
  runs: number;
  hard: Stats;
  soft: Stats;
  total: Stats;
  runtime: Stats;
  feasible_rate: number;
  best_history: number[];
}

export interface SweepResult {
  algorithm: string;
  param: string;
  dataset: string;
  seeds: number;
  events: number;
  rows: SweepRow[];
}
