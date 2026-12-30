import { type ReactNode, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useOptionalToastOverlay } from "@/app/providers/ToastProvider.tsx";
import { isTopDialogLayer } from "./dialogLayer.ts";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = "max-w-[500px]",
}: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useOptionalToastOverlay(open);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" && !e.defaultPrevented &&
        isTopDialogLayer(dialogRef.current)
      ) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    const timer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container || !isTopDialogLayer(container)) return;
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

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="presentation"
    >
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        data-dialog-layer="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative z-10 w-full ${maxWidthClass} bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] flex flex-col max-h-full overflow-hidden animate-sheet-up`}
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] break-words"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            data-dialog-close="true"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>

        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] shrink-0 max-h-[38%] overflow-y-auto">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
