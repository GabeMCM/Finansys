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
import { UI_SCALE_CHANGE_EVENT } from "@/app/providers/UiScaleProvider.tsx";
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
  top: number | null;
  bottom: number | null;
  left: number;
  width: number;
  maxHeight: number;
  placeAbove: boolean;
  ratio: number;
  expectedTop: number | null;
  expectedBottom: number | null;
  expectedLeft: number;
  hasRealTriggerRect: boolean;
}

export function getEffectiveCssZoom(el: HTMLElement | null): number {
  if (typeof window === "undefined" || !el) return 1;
  // Propriedade padronizada CSSOM View (Chrome 128+, Firefox 126+, Safari 17.4+/18+)
  const maybeZoom = (el as HTMLElement & { currentCSSZoom?: number })
    .currentCSSZoom;
  if (
    typeof maybeZoom === "number" &&
    Number.isFinite(maybeZoom) &&
    maybeZoom > 0
  ) {
    return maybeZoom;
  }
  const computed = Number.parseFloat(
    window.getComputedStyle(document.documentElement).zoom || "",
  );
  if (Number.isFinite(computed) && computed > 0) {
    return computed;
  }
  return 1;
}

function computePopoverPosition(
  triggerEl: HTMLElement | null,
): FloatingPosition {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const ratio = getEffectiveCssZoom(triggerEl);
  const marginViewport = 12;
  const marginLocal = marginViewport / ratio;
  const localWidth = Math.min(320, Math.max(220, vw / ratio - marginLocal * 2));
  const visualWidth = localWidth * ratio;

  if (!triggerEl) {
    return {
      top: 64,
      bottom: null,
      left: marginLocal,
      width: localWidth,
      maxHeight: Math.max(120, (vh - 88) / ratio),
      placeAbove: false,
      ratio,
      expectedTop: null,
      expectedBottom: null,
      expectedLeft: marginViewport,
      hasRealTriggerRect: false,
    };
  }

  const rect = triggerEl.getBoundingClientRect();
  // Fallback limpo em ambientes headless/jsdom onde getBoundingClientRect retorna zeros
  if (
    rect.width === 0 &&
    rect.height === 0 &&
    rect.top === 0 &&
    rect.left === 0
  ) {
    return {
      top: 64,
      bottom: null,
      left: marginLocal,
      width: localWidth,
      maxHeight: 320,
      placeAbove: false,
      ratio,
      expectedTop: null,
      expectedBottom: null,
      expectedLeft: marginViewport,
      hasRealTriggerRect: false,
    };
  }

  const spaceBelow = vh - rect.bottom - marginViewport;
  const spaceAbove = rect.top - marginViewport;
  const estimatedVisualHeight = 200 * ratio;
  const placeAbove = spaceBelow < estimatedVisualHeight && spaceAbove > spaceBelow;
  const availableVisualHeight = Math.max(
    120,
    (placeAbove ? spaceAbove : spaceBelow) - 8,
  );
  const maxHeight = availableVisualHeight / ratio;

  const expectedTop = placeAbove ? null : Math.max(marginViewport, rect.bottom + 8);
  const expectedBottom = placeAbove ? Math.min(vh - marginViewport, rect.top - 8) : null;
  const top = expectedTop !== null ? expectedTop / ratio : null;
  const bottom = placeAbove ? (vh - rect.top + 8) / ratio : null;

  const preferredVisualLeft = rect.left - 12 * ratio;
  const maxVisualLeft = Math.max(
    marginViewport,
    vw - visualWidth - marginViewport,
  );
  const expectedLeft = Math.min(
    Math.max(marginViewport, preferredVisualLeft),
    maxVisualLeft,
  );
  const left = expectedLeft / ratio;

  return {
    top,
    bottom,
    left,
    width: localWidth,
    maxHeight,
    placeAbove,
    ratio,
    expectedTop,
    expectedBottom,
    expectedLeft,
    hasRealTriggerRect: true,
  };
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
    bottom: null,
    left: 12,
    width: 320,
    maxHeight: 320,
    placeAbove: false,
    ratio: 1,
    expectedTop: null,
    expectedBottom: null,
    expectedLeft: 12,
    hasRealTriggerRect: false,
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

  // Verificação em malha fechada para browsers com divergência de `zoom` em position: fixed
  useLayoutEffect(() => {
    if (!isOpen || !pos.hasRealTriggerRect) return;
    const popoverEl = popoverRef.current;
    if (!popoverEl) return;
    const pRect = popoverEl.getBoundingClientRect();
    if (
      pRect.width === 0 &&
      pRect.height === 0 &&
      pRect.top === 0 &&
      pRect.left === 0
    ) {
      return;
    }

    const ratio = pos.ratio || 1;
    const vw = window.innerWidth;
    const marginViewport = 12;

    if (pos.expectedLeft !== null) {
      const clampedExpectedLeft = Math.min(
        pos.expectedLeft,
        Math.max(marginViewport, vw - pRect.width - marginViewport),
      );
      const deltaLeft = clampedExpectedLeft - pRect.left;
      if (Math.abs(deltaLeft) > 1) {
        const currentLeft = Number.parseFloat(popoverEl.style.left || "0");
        popoverEl.style.left = `${currentLeft + deltaLeft / ratio}px`;
      }
    }

    if (pos.placeAbove && pos.expectedBottom !== null && pos.bottom !== null) {
      const deltaBottom = pRect.bottom - pos.expectedBottom;
      if (Math.abs(deltaBottom) > 1) {
        const currentBottom = Number.parseFloat(popoverEl.style.bottom || "0");
        popoverEl.style.bottom = `${Math.max(marginViewport / ratio, currentBottom + deltaBottom / ratio)}px`;
      }
    } else if (!pos.placeAbove && pos.expectedTop !== null && pos.top !== null) {
      const deltaTop = pos.expectedTop - pRect.top;
      if (Math.abs(deltaTop) > 1) {
        const currentTop = Number.parseFloat(popoverEl.style.top || "0");
        popoverEl.style.top = `${Math.max(marginViewport / ratio, currentTop + deltaTop / ratio)}px`;
      }
    }
  }, [isOpen, pos]);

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
    window.addEventListener(UI_SCALE_CHANGE_EVENT, handleViewportChange);

    return () => {
      window.removeEventListener("keydown", handleKeyDownCapture, true);
      document.removeEventListener("mousedown", handleOutsidePointerDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener(UI_SCALE_CHANGE_EVENT, handleViewportChange);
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
              top: pos.placeAbove ? undefined : `${pos.top ?? 64}px`,
              bottom: pos.placeAbove ? `${pos.bottom ?? 12}px` : undefined,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              maxHeight: `${pos.maxHeight}px`,
            }}
            className="z-[70] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] p-3 text-left space-y-2 overflow-y-auto overscroll-contain animate-fade-in"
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
