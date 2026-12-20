import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => dismiss(id), 3600);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => {
            const styles =
              t.type === "success"
                ? { bg: "#E3F4ED", border: "#B7DEC9", color: "#0B5D40", Icon: CheckCircle2 }
                : t.type === "error"
                ? { bg: "#FBEAEA", border: "#EBC2C2", color: "#962626", Icon: AlertCircle }
                : { bg: "#FFFFFF", border: "#DDD6C8", color: "#122620", Icon: Info };
            const Icon = styles.Icon;
            return (
              <div
                key={t.id}
                className="modal-panel-enter pointer-events-auto flex items-start justify-between gap-2.5 px-4 py-3 rounded-xl shadow-lg text-[13px] font-medium"
                style={{
                  background: styles.bg,
                  border: `1px solid ${styles.border}`,
                  color: styles.color,
                }}
              >
                <span className="flex items-start gap-2">
                  <Icon className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{t.message}</span>
                </span>
                <button
                  onClick={() => dismiss(t.id)}
                  className="opacity-65 hover:opacity-100 p-0.5"
                  aria-label="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
