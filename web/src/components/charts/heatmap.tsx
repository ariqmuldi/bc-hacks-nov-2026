"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { SEQUENTIAL_BLUE } from "./chart-utils";

type Props = {
  /** Row names, top to bottom (weekdays). */
  rows: string[];
  /** Column names, left to right (hours). */
  columns: string[];
  /** values[row][column] */
  values: number[][];
  /** What one unit is, e.g. "visits". */
  unit: string;
  ariaLabel: string;
};

/** Day-by-hour grid in one hue, darker where there is more (DASH-15). Each cell shows its value on hover or focus. */
export function Heatmap({ rows, columns, values, unit, ariaLabel }: Props) {
  const [active, setActive] = useState<{ row: number; column: number } | null>(null);
  const max = Math.max(1, ...values.flat());
  const colorFor = (value: number) => {
    if (value <= 0) return "var(--color-sunken)";
    const step = Math.min(SEQUENTIAL_BLUE.length - 1, Math.floor((value / max) * SEQUENTIAL_BLUE.length));
    return SEQUENTIAL_BLUE[step];
  };
  const activeValue = active ? (values[active.row]?.[active.column] ?? 0) : null;

  return (
    <div>
      <div role="img" aria-label={ariaLabel} className="overflow-x-auto">
        <div
          style={{ gridTemplateColumns: `2.5rem repeat(${columns.length}, minmax(1.25rem, 1fr))` }}
          className="grid min-w-[480px] gap-0.5"
        >
          <span />
          {columns.map((column, index) => (
            <span key={column} className="pb-1 text-center text-[11px] text-chart-ink">
              {index % 2 === 0 ? column : ""}
            </span>
          ))}
          {rows.map((row, rowIndex) => (
            <div key={row} className="contents">
              <span className="flex items-center text-[11px] text-chart-ink">{row}</span>
              {columns.map((column, columnIndex) => {
                const value = values[rowIndex]?.[columnIndex] ?? 0;
                const isActive = active?.row === rowIndex && active.column === columnIndex;
                return (
                  <button
                    key={column}
                    type="button"
                    aria-label={`${row} ${column}: ${value} ${unit}`}
                    style={{ background: colorFor(value) }}
                    className={cn(
                      "h-7 rounded-[4px] outline-offset-0",
                      isActive && "ring-2 ring-ink ring-offset-1 ring-offset-surface",
                    )}
                    onPointerEnter={() => setActive({ row: rowIndex, column: columnIndex })}
                    onPointerLeave={() => setActive(null)}
                    onFocus={() => setActive({ row: rowIndex, column: columnIndex })}
                    onBlur={() => setActive(null)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="min-h-5 text-[13px] text-muted">
          {active && activeValue !== null ? (
            <>
              <span className="font-semibold tabular-nums text-ink">{activeValue}</span> {unit} on {rows[active.row]} at{" "}
              {columns[active.column]}
            </>
          ) : (
            "Hover or tab through the grid to read exact numbers."
          )}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-chart-ink">
          Fewer
          {SEQUENTIAL_BLUE.map((color) => (
            <span key={color} aria-hidden="true" style={{ background: color }} className="h-2.5 w-4 rounded-[2px]" />
          ))}
          More
        </div>
      </div>
    </div>
  );
}
