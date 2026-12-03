import type { ReactNode } from "react";

export interface LedgerColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  widthClass?: string;
  renderCell: (row: T) => ReactNode;
  footerCell?: ReactNode;
}

export interface DataLedgerTableProps<T> {
  ariaLabel: string;
  rows: readonly T[];
  getRowKey: (row: T) => string;
  columns: readonly LedgerColumn<T>[];
  renderMobileRow: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  loading?: boolean;
  skeletonCount?: number;
  emptyState?: ReactNode;
  showFooter?: boolean;
}

export function DataLedgerTable<T>({
  ariaLabel,
  rows,
  getRowKey,
  columns,
  renderMobileRow,
  onRowClick,
  rowClassName,
  loading = false,
  skeletonCount = 6,
  emptyState,
  showFooter = false,
}: DataLedgerTableProps<T>) {
  if (loading) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="hidden md:block">
          <div className="h-9 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]" />
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="h-10 px-4 border-b border-[var(--border-hairline)] last:border-b-0 flex items-center gap-4 animate-pulse"
            >
              <div className="h-3 w-20 bg-[var(--bg-surface-subtle)] rounded" />
              <div className="h-3 flex-1 bg-[var(--bg-surface-subtle)] rounded" />
              <div className="h-3 w-24 bg-[var(--bg-surface-subtle)] rounded" />
              <div className="h-3 w-20 bg-[var(--bg-surface-subtle)] rounded" />
            </div>
          ))}
        </div>
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="p-3.5 animate-pulse space-y-2">
              <div className="flex justify-between gap-4">
                <div className="h-3.5 w-40 bg-[var(--bg-surface-subtle)] rounded" />
                <div className="h-3.5 w-20 bg-[var(--bg-surface-subtle)] rounded" />
              </div>
              <div className="h-3 w-32 bg-[var(--bg-surface-subtle)] rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (rows.length === 0 && emptyState) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        {emptyState}
      </div>
    );
  }

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
      {/* Desktop & Tablet Table */}
      <div className="hidden md:block overflow-x-auto">
        <table aria-label={ariaLabel} className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`py-2 px-3 first:pl-4 last:pr-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] whitespace-nowrap ${
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                      ? "text-center"
                      : "text-left"
                  } ${col.widthClass ?? ""}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {rows.map((row) => {
              const key = getRowKey(row);
              const extraClass = rowClassName ? rowClassName(row) : "";
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`min-h-[40px] transition-colors duration-100 hover:bg-[var(--bg-surface-subtle)]/70 ${
                    onRowClick ? "cursor-pointer" : ""
                  } ${extraClass}`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-2 px-3 first:pl-4 last:pr-4 text-[13px] leading-[18px] align-middle ${
                        col.align === "right"
                          ? "text-right tabular-nums"
                          : col.align === "center"
                          ? "text-center"
                          : "text-left"
                      }`}
                    >
                      {col.renderCell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {showFooter && (
            <tfoot>
              <tr className="bg-[var(--bg-surface-subtle)] border-t border-[var(--border-strong)] font-semibold">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 first:pl-4 last:pr-4 text-[13px] ${
                      col.align === "right"
                        ? "text-right tabular-nums"
                        : col.align === "center"
                        ? "text-center"
                        : "text-left"
                    }`}
                  >
                    {col.footerCell ?? null}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Mobile Non-Truncating 2-Line Tabular Rows */}
      <div className="md:hidden divide-y divide-[var(--border-hairline)]">
        {rows.map((row) => {
          const key = getRowKey(row);
          const extraClass = rowClassName ? rowClassName(row) : "";
          return (
            <div
              key={key}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`px-3.5 py-3 ${
                onRowClick ? "cursor-pointer active:bg-[var(--bg-surface-subtle)]" : ""
              } ${extraClass}`}
            >
              {renderMobileRow(row)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
