import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OnboardingStep } from "@/types/domain";

const STEPS: Array<{ key: Exclude<OnboardingStep, "done">; label: string }> = [
  { key: "connect", label: "Connect" },
  { key: "import", label: "Import" },
  { key: "questions", label: "About you" },
  { key: "competitors", label: "Accounts" },
  { key: "profile", label: "Profile" },
];

type Props = { current: OnboardingStep };

/** Where the creator is in the five setup steps. */
export function StepIndicator({ current }: Props) {
  const index = Math.max(
    0,
    STEPS.findIndex((step) => step.key === current),
  );
  return (
    <nav aria-label="Setup progress" className="flex flex-col gap-2.5">
      <p className="font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
        Step {index + 1} of {STEPS.length}
        <span className="sm:hidden"> · {STEPS[index].label}</span>
      </p>
      <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {STEPS.map((step, position) => {
          const done = position < index;
          const active = position === index;
          return (
            <li key={step.key} aria-current={active ? "step" : undefined} className="flex min-w-0 flex-col gap-2">
              <span
                className={cn("h-1.5 rounded-full", done ? "bg-ink" : active ? "bg-lime-deep" : "bg-line-strong/60")}
                aria-hidden
              />
              <span
                className={cn(
                  "hidden items-center gap-1.5 text-[13px] sm:flex",
                  active ? "font-medium text-ink" : done ? "text-ink-soft" : "text-muted",
                )}
              >
                {done ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                <span className="truncate">{step.label}</span>
                {done ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
