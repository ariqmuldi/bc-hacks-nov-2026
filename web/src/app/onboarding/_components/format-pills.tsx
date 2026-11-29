"use client";

import { FORMAT_LABELS, REEL_FORMATS, type ReelFormat } from "@/types/domain";

type Props = {
  legend: string;
  hint?: string;
  /** Field name the chosen formats are submitted under. */
  name: string;
  value: ReelFormat[];
  onChange: (next: ReelFormat[]) => void;
};

/** A multi-select of reel formats, drawn as pills. Real checkboxes underneath. */
export function FormatPills({ legend, hint, name, value, onChange }: Props) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {REEL_FORMATS.map((format) => (
          <label key={format} className="cursor-pointer">
            <input
              type="checkbox"
              name={name}
              value={format}
              checked={value.includes(format)}
              onChange={(event) =>
                onChange(event.target.checked ? [...value, format] : value.filter((entry) => entry !== format))
              }
              className="peer sr-only"
            />
            <span className="inline-flex h-10 items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink-soft transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
              {FORMAT_LABELS[format]}
            </span>
          </label>
        ))}
      </div>
      {hint ? <p className="mt-2 text-[13px] leading-snug text-muted">{hint}</p> : null}
    </fieldset>
  );
}
