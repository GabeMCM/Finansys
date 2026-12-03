import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title?: string;
  message: string;
  action?: ToastAction;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string) => {
      const existing = timersRef.current.get(id);
      if (existing) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const pauseDismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      scheduleDismiss(id);
    },
    [scheduleDismiss],
  );

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) {
        window.clearTimeout(timer);
      }
      timersRef.current.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-[380px] pointer-events-none"
      >
        {toasts.map((item) => {
          const borderAccent = item.tone === "success"
            ? "border-l-[var(--semantic-income)]"
            : item.tone === "error"
            ? "border-l-[var(--semantic-expense)]"
            : item.tone === "warning"
            ? "border-l-[var(--semantic-warning-accent)]"
            : "border-l-[var(--accent-primary)]";

          const icon = item.tone === "success"
            ? (
              <CheckCircle2
                className="w-4 h-4 text-[var(--semantic-income)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )
            : item.tone === "error"
            ? (
              <XCircle
                className="w-4 h-4 text-[var(--semantic-expense)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )
            : item.tone === "warning"
            ? (
              <AlertTriangle
                className="w-4 h-4 text-[var(--semantic-warning)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )
            : (
              <Info
                className="w-4 h-4 text-[var(--accent-link)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
            );

          return (
            <div
              key={item.id}
              onMouseEnter={() => pauseDismiss(item.id)}
              onMouseLeave={() => scheduleDismiss(item.id)}
              onFocus={() => pauseDismiss(item.id)}
              onBlur={() => scheduleDismiss(item.id)}
              className={`pointer-events-auto bg-[var(--bg-surface)] border border-[var(--border-hairline)] border-l-[3px] ${borderAccent} rounded-[var(--radius-md)] shadow-[var(--shadow-popover)] px-3.5 py-3 flex items-start gap-2.5 animate-sheet-up`}
            >
              {icon}
              <div className="flex-1 min-w-0">
                {item.title && (
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </p>
                )}
                <p className="text-[13px] leading-[18px] text-[var(--text-secondary)]">
                  {item.message}
                </p>
                {item.action && (
                  <button
                    type="button"
                    onClick={() => {
                      item.action?.onClick();
                      dismissToast(item.id);
                    }}
                    className="mt-1.5 text-[12px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
                  >
                    {item.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Fechar notificação"
                className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast deve ser utilizado dentro de ToastProvider");
  }
  return ctx;
}
