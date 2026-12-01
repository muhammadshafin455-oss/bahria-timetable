import { Moon, Sun } from "lucide-react";
import { useStore, type Theme } from "../store";
import { cx } from "./ui";

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light mode", icon: Sun },
  { value: "dark", label: "Dark mode", icon: Moon },
];

/** Light / dark switch, fixed to the bottom-right corner. The choice is remembered. */
export function ThemeToggle() {
  const { theme, setTheme } = useStore();
  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white p-1 shadow-lg shadow-slate-900/10 print:hidden"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={theme === o.value}
          title={o.label}
          onClick={() => setTheme(o.value)}
          className={cx(
            "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
            theme === o.value ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900",
          )}
          style={theme === o.value ? { color: "var(--canvas)" } : undefined}
        >
          <o.icon className="h-3.5 w-3.5" />
          {o.value === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
