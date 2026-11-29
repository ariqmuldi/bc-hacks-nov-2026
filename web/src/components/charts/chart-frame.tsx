"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SERIES_FILL } from "./chart-utils";
import type { SeriesColor } from "./chart-utils";

export type ChartTable = { columns: string[]; rows: Array<Array<string | number>> };
export type LegendItem = { label: string; color: SeriesColor; shape?: "line" | "box" };

type Props = {
  title: string;
  subtitle?: ReactNode;
  /** Needed whenever the chart shows two or more series. */
  legend?: LegendItem[];
  /** The same data as a table, so no value depends on hovering or on color. */
  table: ChartTable;
  children: ReactNode;
  className?: string;
};

/** Card around a chart: title, legend, and a switch to the table view of the same data. */
export function ChartFrame({ title, subtitle, legend, table, children, className }: Props) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className={cn("min-w-0 rounded-2xl border border-line bg-surface shadow-card app:border-white/80 app:bg-surface/75", className)}>
      <div className="flex items-start justify-between gap-4 px-5 pt-5">
        <figcaption className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">{title}</p>
          {subtitle ? <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p> : null}
        </figcaption>
        <button
          type="button"
          onClick={() => setShowTable((value) => !value)}
          aria-pressed={showTable}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-sunken hover:text-ink"
        >
          {showTable ? <ChartColumn className="size-4" aria-hidden="true" /> : <Table2 className="size-4" aria-hidden="true" />}
          {showTable ? "Chart" : "Table"}
        </button>
      </div>
      {legend && legend.length > 0 && !showTable ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-3">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5 text-[13px] text-chart-ink">
              <span
                aria-hidden="true"
                style={{ background: SERIES_FILL[item.color] }}
                className={item.shape === "line" ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]"}
              />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="px-5 pt-4 pb-5">
        {showTable ? (
          <div className="max-h-80 overflow-auto rounded-xl border border-line">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-sunken text-muted">
                <tr>
                  {table.columns.map((column, index) => (
                    <th key={column} scope="col" className={cn("px-3 py-2 font-medium", index > 0 && "text-right")}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-t border-line">
                    {row.map((cell, index) => (
                      <td key={index} className={cn("px-3 py-1.5", index > 0 && "text-right tabular-nums")}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </figure>
  );
}
