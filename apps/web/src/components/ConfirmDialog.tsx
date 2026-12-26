import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  /** danger 用于删除等不可恢复操作 */
  tone?: "danger" | "default";
}

interface ConfirmView extends ConfirmOptions {
  id: number;
}

interface ConfirmContextValue {
  /** 打开居中的二次确认框，返回用户是否点击了确认。 */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [request, setRequest] = useState<ConfirmView | null>(null);
  const counter = useRef(0);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const close = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setRequest(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    // 同一时间只保留一个确认框，新请求会直接取消上一个。
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setRequest({ ...options, id: ++counter.current });
    });
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKey);
    // 默认聚焦「取消」，避免误按回车直接执行删除。
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 40);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [request, close]);

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {request && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => close(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby={request.description ? "confirm-dialog-desc" : undefined}
            className="reveal w-full max-w-sm rounded-2xl border border-line bg-paper p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                  request.tone === "danger" ? "bg-mist text-ink-soft" : "bg-cream text-ink-soft",
                )}
              >
                <AlertTriangle size={19} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <h2 id="confirm-dialog-title" className="text-sm font-semibold text-ink">
                  {request.title}
                </h2>
                {request.description && (
                  <p
                    id="confirm-dialog-desc"
                    className="mt-1.5 text-xs leading-relaxed text-stone"
                  >
                    {request.description}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button ref={cancelRef} type="button" className="btn-ghost btn-sm" onClick={() => close(false)}>
                {request.cancelText ?? t("shell.confirm.cancel")}
              </button>
              <button
                type="button"
                className={cn(
                  "btn btn-sm",
                  request.tone === "danger"
                    ? "bg-like text-paper hover:opacity-90"
                    : "bg-ink text-paper hover:bg-ink/90",
                )}
                onClick={() => close(true)}
              >
                {request.confirmText ?? t("shell.confirm.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm(): ConfirmContextValue {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside ConfirmProvider");
  return ctx;
}
