import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "lime" | "coral" | "sky" | "dark" | "outline";

const TONES: Record<Tone, string> = {
  neutral: "bg-wash text-ink-soft",
  lime: "bg-lime text-ink",
  coral: "bg-coral-wash text-coral-deep",
  sky: "bg-sky-wash text-sky",
  dark: "bg-ink text-paper",
  outline: "border border-line-strong text-ink-soft",
};

type Props = ComponentProps<"span"> & { tone?: Tone };

export function Badge({ tone = "neutral", className, ...props }: Props) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}
