import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { HelpCircle, X } from "lucide-react";
import { getHelpEntry, type HelpTopicId } from "@/shared/help/helpCatalog.ts";

// Store leve para garantir exclusividade absoluta: no máximo 1 balão "?" aberto por vez
let activeHelpTipId: string | null = null;
const helpTipSubscribers = new Set<(nextId: string | null) => void>();

function setGlobalActiveHelpTip(nextId: string | null) {
  activeHelpTipId = nextId;
  for (const listener of helpTipSubscribers) {
    listener(nextId);
  }
}

export function closeAllHelpTips() {
  setGlobalActiveHelpTip(null);
}

interface FloatingPosition {
  top: number;
  left: number;
  width: number;
  placeAbove: boolean;
}

function computePopoverPosition(
  triggerEl: HTMLElement | null,
): FloatingPosition {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const margin = 12;
  const width = Math.min(320, Math.max(220, vw - margin * 2));

  if (!triggerEl) {
    return { top: 64, left: margin, width, placeAbove: false };
  }

  const rect = triggerEl.getBoundingClientRect();
  // Fallback limpo em ambientes headless/jsdom onde getBoundingClientRect retorna zeros
  if (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0) {
    return { top: 64, left: margin, width, placeAbove: false };
  }

  const estimatedHeight = 200;
  const spaceBelow = vh - rect.bottom;
  const placeAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
  const top = placeAbove
    ? Math.max(margin, rect.top - 8)
    : Math.min(vh - margin - 120, rect.bottom + 8);

  const preferredLeft = rect.left - 12;
  const maxLeft = Math.max(margin, vw - width - margin);
  const left = Math.min(Math.max(margin, preferredLeft), maxLeft);

  return { top, left, width, placeAbove };
}

export interface HelpTipProps {
  topicId: HelpTopicId;
  srDescriptionId?: string;
  className?: string;
}

export function HelpTip({
  topicId,
  srDescriptionId,
  className = "",
}: HelpTipProps) {
  const entry = getHelpEntry(topicId);
  const instanceId = useId();
  const popoverId = useId();

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(
    () => activeHelpTipId === instanceId,
  );
  const [pos, setPos] = useState<FloatingPosition>(() => ({
    top: 64,
    left: 12,
    width: 320,
    placeAbove: false,
  }));

  useEffect(() => {
    const listener = (nextId: string | null) => {
      setIsOpen(nextId === instanceId);
    };
    helpTipSubscribers.add(listener);
    return () => {
      helpTipSubscribers.delete(listener);
      if (activeHelpTipId === instanceId) {
        setGlobalActiveHelpTip(null);
      }
    };
  }, [instanceId]);

  const updatePosition = useCallback(() => {
    setPos(computePopoverPosition(triggerRef.current));
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDownCapture(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setGlobalActiveHelpTip(null);
      }
    }

    function handleOutsidePointerDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setGlobalActiveHelpTip(null);
    }

    function handleViewportChange() {
      updatePosition();
    }

    window.addEventListener("keydown", handleKeyDownCapture, true);
    document.addEventListener("mousedown", handleOutsidePointerDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDownCapture, true);
      document.removeEventListener("mousedown", handleOutsidePointerDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [isOpen, updatePosition]);

  function handleTriggerClick(e: ReactMouseEvent<HTMLButtonElement>) {
    // Impede acionar checkboxes/labels vizinhos ou submeter formulários (RF-107)
    e.preventDefault();
    e.stopPropagation();
    const next = activeHelpTipId === instanceId ? null : instanceId;
    setGlobalActiveHelpTip(next);
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        tabIndex={-1}
        aria-label="Ajuda contextual"
        title={`Explicação sobre ${entry.title}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-describedby={isOpen ? popoverId : srDescriptionId}
        data-help-topic={topicId}
        onClick={handleTriggerClick}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full border text-[var(--text-muted)] transition-colors duration-150 cursor-pointer shrink-0 align-middle ${
          isOpen
            ? "border-[var(--accent-link)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
            : "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-link)] hover:bg-[var(--accent-primary-subtle)] hover:text-[var(--accent-link)]"
        } ${className}`}
      >
        <HelpCircle className="w-3 h-3" aria-hidden="true" />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-modal="false"
            aria-label={`Guia: ${entry.title}`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              transform: pos.placeAbove ? "translateY(-100%)" : undefined,
            }}
            className="z-[70] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] p-3 text-left space-y-2 animate-sheet-up"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  {entry.screen}
                </div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)] leading-4 mt-0.5">
                  {entry.title}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Fechar explicação sobre ${entry.title}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setGlobalActiveHelpTip(null);
                }}
                className="p-0.5 rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-[12px] leading-[17px] text-[var(--text-secondary)]">
              <strong className="font-semibold text-[var(--text-primary)]">
                O que é:{" "}
              </strong>
              {entry.whatIs}
            </p>

            <p className="text-[12px] leading-[17px] text-[var(--text-secondary)] bg-[var(--bg-surface-subtle)] border-l-2 border-[var(--accent-primary)] px-2.5 py-1.5 rounded-r-[var(--radius-xs)]">
              <strong className="font-semibold text-[var(--text-primary)]">
                No que interfere:{" "}
              </strong>
              {entry.impact}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}

export interface LabelWithHelpProps {
  htmlFor?: string;
  label: ReactNode;
  topicId: HelpTopicId;
  required?: boolean;
  className?: string;
  labelClassName?: string;
}

export function LabelWithHelp({
  htmlFor,
  label,
  topicId,
  required = false,
  className = "mb-1",
  labelClassName = "text-[13px] font-medium text-[var(--text-primary)]",
}: LabelWithHelpProps) {
  return (
    <div className={`flex items-center gap-1.5 min-w-0 ${className}`}>
      <label htmlFor={htmlFor} className={`${labelClassName} min-w-0`}>
        {label}
        {required && (
          <span className="text-[var(--semantic-expense)] ml-0.5">*</span>
        )}
      </label>
      <HelpTip topicId={topicId} />
    </div>
  );
}
