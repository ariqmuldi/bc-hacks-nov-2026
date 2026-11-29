type Props = {
  id: string;
  name: string;
  label: string;
  hint: string;
  defaultChecked: boolean;
};

/** A labelled on/off switch. It is a plain checkbox underneath, so it submits with its form. */
export function Toggle({ id, name, label, hint, defaultChecked }: Props) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <p id={`${id}-hint`} className="mt-0.5 text-[13px] leading-snug text-muted">
          {hint}
        </p>
      </div>
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
        <input
          id={id}
          name={name}
          type="checkbox"
          role="switch"
          defaultChecked={defaultChecked}
          aria-describedby={`${id}-hint`}
          className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
        />
        <span
          className="pointer-events-none absolute inset-0 rounded-full bg-line-strong transition-colors peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
          aria-hidden
        />
        <span
          className="pointer-events-none absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform peer-checked:translate-x-5"
          aria-hidden
        />
      </span>
    </div>
  );
}
