import { type ReactNode, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = "sm:max-w-[460px]",
}: DrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    const timer = window.setTimeout(() => {
      const container = panelRef.current;
      if (!container) return;
      if (container.contains(document.activeElement)) return;
      const firstFormField = container.querySelector<HTMLElement>(
        "input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled])",
      );
      const firstAction = container.querySelector<HTMLElement>(
        "button:not([disabled]):not([data-dialog-close='true']), [tabindex]:not([tabindex='-1']):not([data-dialog-close='true'])",
      );
      const fallback = container.querySelector<HTMLElement>(
        "button:not([disabled]), [tabindex]:not([tabindex='-1'])",
      );
      (firstFormField ?? firstAction ?? fallback)?.focus();
    }, 20);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end items-end sm:items-stretch"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative z-10 w-full ${widthClass} bg-[var(--bg-surface)] border-t sm:border-t-0 sm:border-l border-[var(--border-hairline)] shadow-[var(--shadow-drawer)] flex flex-col max-h-[92dvh] sm:max-h-full sm:h-full rounded-t-[12px] sm:rounded-none animate-sheet-up sm:animate-drawer-right`}
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] leading-6 font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                {subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            data-dialog-close="true"
            onClick={onClose}
            aria-label="Fechar painel"
            className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
