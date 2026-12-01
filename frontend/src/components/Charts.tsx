import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useStore, type Theme } from "../store";

// Muted, professional series colours tuned separately for each theme so they read well on
// both white and charcoal backgrounds.
const PALETTES = {
  light: ["#4f46e5", "#0d9488", "#d97706", "#e11d48", "#64748b"],
  dark: ["#818cf8", "#2dd4bf", "#fbbf24", "#fb7185", "#94a3b8"],
};
export const seriesColors = (theme: Theme) => PALETTES[theme];

function useChartTheme() {
  const { theme } = useStore();
  const dark = theme === "dark";
  return {
    series: PALETTES[theme],
    grid: dark ? "#262a34" : "#e5e7eb",
    axis: { fontSize: 11, fill: dark ? "#8b92a3" : "#6b7280" },
    cursor: { fill: dark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.04)" },
    tooltip: {
      contentStyle: {
        borderRadius: 8,
        fontSize: 12,
        background: dark ? "#16181f" : "#ffffff",
        border: `1px solid ${dark ? "#262a34" : "#e5e7eb"}`,
        boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
        color: dark ? "#eceef2" : "#0f172a",
      },
      labelStyle: { color: dark ? "#a5abba" : "#475569" },
      itemStyle: { color: dark ? "#eceef2" : "#0f172a" },
    },
  };
}

export function ConvergenceChart({ series }: { series: { name: string; values: number[] }[] }) {
  const t = useChartTheme();
  const length = Math.max(0, ...series.map((s) => s.values.length));
  const data = Array.from({ length }, (_, i) => {
    const row: Record<string, number> = { iteration: i };
    series.forEach((s) => {
      if (i < s.values.length) row[s.name] = s.values[i];
    });
    return row;
  });
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" />
        <XAxis dataKey="iteration" tick={t.axis} label={{ value: "iteration / generation", position: "insideBottom", offset: -2, ...t.axis }} />
        <YAxis tick={t.axis} width={60} />
        <Tooltip {...t.tooltip} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Line
            key={s.name}
            type="monotone"
            dataKey={s.name}
            stroke={t.series[i % t.series.length]}
            strokeWidth={2}
            dot={length < 3 ? { r: 5 } : false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function HorizontalBars({
  data,
  color,
  height,
  unit = "",
}: {
  data: { name: string; value: number; color?: string }[];
  color?: string;
  height?: number;
  unit?: string;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(120, data.length * 34)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" tick={t.axis} unit={unit} />
        <YAxis type="category" dataKey="name" tick={t.axis} width={170} />
        <Tooltip {...t.tooltip} cursor={t.cursor} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color ?? color ?? t.series[0]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GroupedBars({
  data,
  keys,
  xKey,
  height = 260,
}: {
  data: Record<string, string | number>[];
  keys: string[];
  xKey: string;
  height?: number;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey={xKey} tick={t.axis} />
        <YAxis tick={t.axis} width={60} />
        <Tooltip {...t.tooltip} cursor={t.cursor} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {keys.map((k, i) => (
          <Bar key={k} dataKey={k} fill={t.series[i % t.series.length]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MultiLine({
  data,
  keys,
  xKey,
  xLabel,
  height = 260,
}: {
  data: Record<string, string | number>[];
  keys: string[];
  xKey: string;
  xLabel: string;
  height?: number;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
        <CartesianGrid stroke={t.grid} strokeDasharray="3 3" />
        <XAxis dataKey={xKey} tick={t.axis} label={{ value: xLabel, position: "insideBottom", offset: -2, ...t.axis }} />
        <YAxis tick={t.axis} width={60} />
        <Tooltip {...t.tooltip} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {keys.map((k, i) => (
          <Line
            key={k}
            type="monotone"
            dataKey={k}
            stroke={t.series[i % t.series.length]}
            strokeWidth={2}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
