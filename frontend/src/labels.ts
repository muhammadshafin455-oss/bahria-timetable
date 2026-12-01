import type { Algorithm, Flag } from "./types";

export const ALGORITHMS: { value: Algorithm; label: string; short: string; description: string }[] = [
  { value: "greedy", label: "Greedy baseline", short: "Greedy", description: "Places the hardest sessions first. One pass, under 0.1 s." },
  { value: "ga", label: "Genetic Algorithm", short: "GA", description: "Evolves a population with crossover, mutation and repair. About 15–30 s." },
  { value: "sa", label: "Simulated Annealing", short: "SA", description: "Improves one timetable, accepting worse moves while hot. About 5 s." },
];

export const algorithmLabel = (a: string) => ALGORITHMS.find((x) => x.value === a)?.label ?? (a === "reschedule" ? "Re-schedule repair" : a);

export const HARD_LABELS: Record<string, string> = {
  unassigned_hours: "Unplaced contact hours",
  teacher_clash: "Teacher double-booked",
  room_clash: "Room double-booked",
  section_clash: "Section double-booked",
  room_capacity: "Room too small",
  room_type: "Wrong room type",
  teacher_unavailable: "Teacher unavailable",
  blocked_slot: "Blocked slot used",
  lab_split: "Lab split across days",
};

export const SOFT_INFO: Record<string, { label: string; stakeholder: string; description: string }> = {
  section_gaps: {
    label: "Student idle gaps",
    stakeholder: "Students",
    description: "Free periods between a section's first and last class of the day.",
  },
  consecutive_overload: {
    label: "More than 3 in a row",
    stakeholder: "Students & teachers",
    description: "Each class beyond 3 back-to-back for a teacher or section.",
  },
  course_same_day: {
    label: "Course repeated same day",
    stakeholder: "Department (pedagogy)",
    description: "Two sessions of the same course on one day instead of spread across the week.",
  },
  teacher_preference: {
    label: "Teacher preference ignored",
    stakeholder: "Teachers",
    description: "No early morning, no last slot, or preferred day off not honoured.",
  },
  teacher_daily_imbalance: {
    label: "Unbalanced teacher day",
    stakeholder: "Teachers",
    description: "How far a teacher's busiest day exceeds an even daily spread.",
  },
  building_changes: {
    label: "Building changes",
    stakeholder: "Students",
    description: "Extra buildings (blocks) a section walks between in one day.",
  },
  student_preference: {
    label: "Student demand ignored",
    stakeholder: "Students",
    description: "A section's submitted demand (no early class, no last slot, day off) not honoured.",
  },
  room_changes: {
    label: "Room changes",
    stakeholder: "Students",
    description: "Extra rooms a section moves between in one day.",
  },
  theory_last_slot: {
    label: "Theory in last slot",
    stakeholder: "Students",
    description: "Lecture courses placed in the final slot of the day.",
  },
};

export const FLAG_INFO: Record<Flag, { label: string; text: string; tone: "rose" | "amber" | "slate" }> = {
  teacher_clash: { label: "Teacher clash", text: "The teacher has another class at this time.", tone: "rose" },
  room_clash: { label: "Room clash", text: "Another class is booked in this room at the same time.", tone: "rose" },
  section_clash: { label: "Section clash", text: "The section has another class at this time.", tone: "rose" },
  preference: { label: "Teacher preference", text: "Violates the teacher's time preference.", tone: "amber" },
  student_preference: { label: "Student demand", text: "Violates a time demand submitted by the section's students.", tone: "amber" },
  last_slot: { label: "Last slot", text: "Theory class in the last slot of the day.", tone: "slate" },
};

export const pretty = (k: string) => HARD_LABELS[k] ?? SOFT_INFO[k]?.label ?? k.replace(/_/g, " ");

export type ParamValue = number | boolean | string;

export const PARAM_INFO: Record<string, { label: string; help: string; main?: boolean; choices?: string[]; step?: number }> = {
  // Genetic Algorithm
  population: { label: "Population size", help: "Timetables per generation. Larger = more diversity, slower.", main: true },
  generations: { label: "Generations", help: "Maximum number of generations.", main: true },
  mutation_rate: { label: "Mutation rate", help: "Chance that each gene (class) mutates.", main: true, step: 0.005 },
  crossover_rate: { label: "Crossover rate", help: "Chance two parents are recombined (else the child copies one parent).", step: 0.05 },
  tournament_k: { label: "Tournament size", help: "Selection pressure: individuals compared per parent pick.", main: true },
  elitism: { label: "Elitism", help: "Best timetables copied unchanged into the next generation." },
  greedy_share: { label: "Greedy seed share", help: "Share of the initial population built by the greedy constructor.", step: 0.05 },
  crossover: { label: "Crossover type", help: "Section-based keeps each section's week intact; uniform mixes single classes.", main: true, choices: ["section", "uniform"] },
  repair: { label: "Repair children", help: "Re-place clashing classes after crossover/mutation (off = penalty only).", main: true },
  stall_generations: { label: "Stop after stall", help: "Stop after this many generations without improvement." },
  // Simulated Annealing
  alpha: { label: "Cooling rate α", help: "T ← α·T after each temperature step. Closer to 1 = slower cooling, better quality.", main: true, step: 0.01 },
  iters_per_temp: { label: "Moves per temperature", help: "Neighbour moves tried at each temperature.", main: true },
  acceptance_start: { label: "Initial acceptance", help: "Share of worsening moves accepted at T0 (sets T0 automatically).", main: true, step: 0.05 },
  min_temp: { label: "Minimum temperature", help: "Cooling stops (or reheats) below this temperature.", step: 0.01 },
  reheat_after: { label: "Reheat after", help: "Cool temperature steps without improvement before reheating." },
  stall_below: { label: "Stall threshold", help: "Stagnation is only counted once T < this × T0.", step: 0.05 },
  reheat_factor: { label: "Reheat factor", help: "Reheat to this × T0.", step: 0.05 },
  max_reheats: { label: "Max reheats", help: "How many times SA may reheat.", main: true },
  p_move: { label: "Move probability", help: "Share of neighbour moves that relocate one class.", step: 0.05 },
  p_swap: { label: "Swap probability", help: "Share of moves that swap two classes' times (rest: room change).", step: 0.05 },
  target_conflicts: { label: "Target clashes", help: "Share of moves aimed at classes currently in a clash.", step: 0.05 },
  free_tries: { label: "Clash-free tries", help: "Samples per move looking for a clash-free destination." },
  max_iterations: { label: "Max iterations", help: "Hard limit on total moves." },
  max_seconds: { label: "Time cap (s)", help: "Safety cap on runtime." },
};

export const SWEEP_SUGGESTIONS: Record<string, string> = {
  alpha: "0.85, 0.9, 0.92, 0.95",
  iters_per_temp: "100, 200, 300, 500",
  acceptance_start: "0.1, 0.3, 0.5, 0.8",
  max_reheats: "0, 1, 2, 3",
  target_conflicts: "0, 0.5, 1",
  free_tries: "1, 5, 25",
  population: "10, 20, 30, 50",
  mutation_rate: "0.005, 0.01, 0.02, 0.05, 0.1",
  tournament_k: "2, 3, 5, 8",
  crossover: "section, uniform",
  repair: "true, false",
  greedy_share: "0, 0.2, 0.5",
};
