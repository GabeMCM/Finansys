import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent-primary)] text-[var(--accent-on-primary)] border border-transparent hover:bg-[var(--accent-primary-hover)] active:scale-[0.99]",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-input)] hover:bg-[var(--bg-surface-subtle)] active:scale-[0.99]",
  subtle:
    "bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-surface-active)] active:scale-[0.99]",
  ghost:
    "bg-transparent text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]",
  danger:
    "bg-[var(--semantic-expense)] text-white border border-transparent hover:opacity-90 active:scale-[0.99]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-2.5 text-[13px] gap-1.5",
  md: "h-9 px-3.5 text-[13px] gap-2",
  lg: "h-10 px-4 text-[14px] gap-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  iconLeft,
  iconRight,
  children,
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center font-medium rounded-[var(--radius-sm)] transition-colors duration-150 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading
        ? <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        : iconLeft
        ? <span className="shrink-0 inline-flex">{iconLeft}</span>
        : null}
      {children}
      {!loading && iconRight
        ? <span className="shrink-0 inline-flex">{iconRight}</span>
        : null}
    </button>
  );
}
