import { useState } from "react";
import { PARAM_INFO, type ParamValue } from "../labels";
import { cx, inputClass } from "./ui";

interface Props {
  defaults: Record<string, ParamValue>;
  values: Record<string, ParamValue>;
  onChange: (values: Record<string, ParamValue>) => void;
}

/** Form for a solver's parameters. Main parameters are shown; the rest sit behind "More". */
export function ParamsEditor({ defaults, values, onChange }: Props) {
  const [more, setMore] = useState(false);
  const keys = Object.keys(defaults);
  const main = keys.filter((k) => PARAM_INFO[k]?.main);
  const rest = keys.filter((k) => !PARAM_INFO[k]?.main);
  const changed = keys.filter((k) => values[k] !== undefined && values[k] !== defaults[k]).length;

  const field = (k: string) => {
    const info = PARAM_INFO[k] ?? { label: k, help: "" };
    const def = defaults[k];
    const v = values[k] ?? def;
    const isChanged = values[k] !== undefined && values[k] !== def;
    const set = (nv: ParamValue) => onChange({ ...values, [k]: nv });
    let input;
    if (typeof def === "boolean") {
      input = (
        <button
          type="button"
          onClick={() => set(!v)}
          className={cx("relative h-6 w-11 rounded-full transition", v ? "bg-indigo-600" : "bg-slate-300")}
          aria-pressed={!!v}
        >
          <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-[var(--on-accent)] shadow transition", v ? "left-5" : "left-0.5")} />
        </button>
      );
    } else if (info.choices) {
      input = (
        <select className={cx(inputClass, "w-full")} value={String(v)} onChange={(e) => set(e.target.value)}>
          {info.choices.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      );
    } else {
      input = (
        <input
          type="number"
          className={cx(inputClass, "w-full tabular-nums")}
          step={info.step ?? (Number.isInteger(def) ? 1 : 0.01)}
          value={String(v)}
          onChange={(e) => set(e.target.value === "" ? def : Number(e.target.value))}
        />
      );
    }
    return (
      <label key={k} className="block" title={info.help}>
        <span className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
          <span>{info.label}</span>
          {isChanged && <span className="text-[10px] font-semibold text-amber-600">default {String(def)}</span>}
        </span>
        {input}
        <span className="mt-0.5 block text-[11px] leading-tight text-slate-400">{info.help}</span>
      </label>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{main.map(field)}</div>
      {more && <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">{rest.map(field)}</div>}
      <div className="flex items-center gap-4 text-sm">
        <button type="button" className="font-medium text-indigo-600 hover:underline" onClick={() => setMore(!more)}>
          {more ? "Fewer parameters" : `More parameters (${rest.length})`}
        </button>
        {changed > 0 && (
          <button type="button" className="text-slate-500 hover:underline" onClick={() => onChange({})}>
            Reset {changed} to defaults
          </button>
        )}
      </div>
    </div>
  );
}
