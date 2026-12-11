import { type ClipboardEvent, useEffect, useRef, useState } from "react";
import { CurrencyRegistry } from "@finance/money";
import type { HelpTopicId } from "@/shared/help/helpCatalog.ts";
import {
  formatMinorForInput,
  getCurrencySymbol,
  parseUserMoneyToMinor,
} from "@/shared/money/moneyFormatters.ts";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";

export interface CurrencyInputProps {
  id?: string;
  label?: string;
  currencyCode: string;
  valueMinor: number | null;
  onChangeMinor: (nextMinor: number | null) => void;
  allowZero?: boolean;
  allowNegative?: boolean;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  size?: "md" | "lg";
  autoFocus?: boolean;
  helpId?: HelpTopicId;
}

export function CurrencyInput({
  id,
  label,
  currencyCode,
  valueMinor,
  onChangeMinor,
  allowZero = false,
  allowNegative = false,
  placeholder,
  required,
  disabled,
  error,
  hint,
  size = "md",
  autoFocus,
  helpId,
}: CurrencyInputProps) {
  const [textValue, setTextValue] = useState<string>(() =>
    valueMinor !== null ? formatMinorForInput(valueMinor, currencyCode) : ""
  );
  const [isFocused, setIsFocused] = useState(false);
  const isFocusedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (
      isFocused ||
      isFocusedRef.current ||
      (inputRef.current && document.activeElement === inputRef.current)
    ) {
      return;
    }
    setTextValue(
      valueMinor !== null
        ? formatMinorForInput(valueMinor, currencyCode)
        : "",
    );
  }, [valueMinor, currencyCode, isFocused]);

  const symbol = getCurrencySymbol(currencyCode);
  let minorUnits = 2;
  try {
    minorUnits = CurrencyRegistry.getMinorUnits(currencyCode);
  } catch {
    minorUnits = 2;
  }
  const defaultPlaceholder = minorUnits === 0
    ? "0"
    : `0,${"0".repeat(minorUnits)}`;

  function handleChange(nextRaw: string) {
    // Permite apenas dígitos, vírgula, ponto e sinal opcional se allowNegative
    const pattern = allowNegative ? /[^\d.,-]/g : /[^\d.,]/g;
    const sanitized = nextRaw.replace(pattern, "");
    setTextValue(sanitized);

    if (!sanitized.trim()) {
      onChangeMinor(null);
      return;
    }

    const parsed = parseUserMoneyToMinor(sanitized, currencyCode, {
      allowZero,
      allowNegative,
    });
    if (parsed !== null) {
      onChangeMinor(parsed);
    } else if (sanitized === "-" && allowNegative) {
      onChangeMinor(null);
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    const parsed = parseUserMoneyToMinor(pasted, currencyCode, {
      allowZero,
      allowNegative,
    });
    if (parsed !== null) {
      e.preventDefault();
      onChangeMinor(parsed);
      setTextValue(formatMinorForInput(parsed, currencyCode));
    }
  }

  function handleBlur() {
    isFocusedRef.current = false;
    setIsFocused(false);
    if (!textValue.trim()) {
      onChangeMinor(null);
      setTextValue("");
      return;
    }
    const parsed = parseUserMoneyToMinor(textValue, currencyCode, {
      allowZero,
      allowNegative,
    });
    if (parsed !== null) {
      onChangeMinor(parsed);
      setTextValue(formatMinorForInput(parsed, currencyCode));
    } else {
      onChangeMinor(null);
      setTextValue("");
    }
  }

  const heightClass = size === "lg" ? "h-11 text-[18px] font-semibold" : "h-9 text-[14px]";

  return (
    <div className="w-full">
      {label && (
        <div className="flex items-center gap-1.5 mb-1">
          <label
            htmlFor={id}
            className="text-[13px] font-medium text-[var(--text-primary)]"
          >
            {label}
            {required && (
              <span className="text-[var(--semantic-expense)] ml-0.5">*</span>
            )}
          </label>
          {helpId && <HelpTip topicId={helpId} />}
        </div>
      )}
      <div
        className={`flex items-center rounded-[var(--radius-sm)] border bg-[var(--bg-surface)] transition-colors duration-150 ${
          error
            ? "border-[var(--semantic-expense)]"
            : "border-[var(--border-input)] hover:border-[var(--text-secondary)] focus-within:border-[var(--accent-link)]"
        } ${disabled ? "bg-[var(--bg-surface-subtle)] opacity-75" : ""}`}
      >
        <span
          className="px-2.5 text-[12px] font-mono-ledger text-[var(--text-secondary)] border-r border-[var(--border-hairline)] select-none shrink-0"
          aria-hidden="true"
        >
          {symbol}
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          autoFocus={autoFocus}
          disabled={disabled}
          value={textValue}
          onChange={(e) => handleChange(e.target.value)}
          onPaste={handlePaste}
          onFocus={() => {
            isFocusedRef.current = true;
            setIsFocused(true);
          }}
          onBlur={handleBlur}
          placeholder={placeholder ?? defaultPlaceholder}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error ? `${id}-error` : hint ? `${id}-hint` : undefined
          }
          className={`w-full px-3 bg-transparent text-right tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${heightClass}`}
        />
        <span className="pr-2.5 text-[11px] font-mono-ledger text-[var(--text-muted)] select-none shrink-0">
          {currencyCode}
        </span>
      </div>
      {error && (
        <p
          id={id ? `${id}-error` : undefined}
          className="mt-1 text-[12px] text-[var(--semantic-expense)]"
          role="alert"
        >
          {error}
        </p>
      )}
      {!error && hint && (
        <p
          id={id ? `${id}-hint` : undefined}
          className="mt-1 text-[12px] text-[var(--text-muted)]"
        >
          {hint}
        </p>
      )}
    </div>
  );
}
