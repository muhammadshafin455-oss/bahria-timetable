import { CircleCheck, CircleX, Info, X } from "lucide-react";
import { useStore } from "../store";
import { cx } from "./ui";

const STYLE = {
  success: { icon: CircleCheck, cls: "text-emerald-600" },
  error: { icon: CircleX, cls: "text-rose-600" },
  info: { icon: Info, cls: "text-indigo-600" },
};

export function Toasts() {
  const { toasts, dismiss } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-20 right-5 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2 print:hidden">
      {toasts.map((t) => {
        const { icon: IconCmp, cls } = STYLE[t.kind];
        return (
          <div
            key={t.id}
            className="animate-slide-in pointer-events-auto flex gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-lg shadow-slate-900/10"
          >
            <IconCmp className={cx("mt-0.5 h-5 w-5 shrink-0", cls)} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.message && <p className="mt-0.5 break-words text-xs text-slate-500">{t.message}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-600" aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
